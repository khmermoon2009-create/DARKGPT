import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { decryptSecret, resolveConfinedPath } from './crypto.ts';
import { DATA_DIR, PREVIEWS_DIR } from './db.ts';
import type { LogLevel, ProjectRecord } from './types.ts';

/**
 * Isolated Real Build Runner & Live Web Service Runtime Host.
 * - Executes npm install & build safely without shell interpolation (shell: false)
 * - Launches Node/TypeScript web services on dedicated local ports with scoped env vars
 * - Proxies public Chrome HTTP traffic (/site/:slug/*) and injects safe sub-path asset/API shims
 */

export interface ManagedServiceRuntime {
  slug: string;
  deployId: string;
  projectId: string;
  port: number;
  pid: number | null;
  entryFile: string | null;
  distDir: string | null;
  buildRoot: string;
  status: 'starting' | 'running' | 'static_only' | 'stopped' | 'error';
  startedAt: string;
  process: ChildProcess | null;
  lastError: string | null;
}

const runningBySlug = new Map<string, ManagedServiceRuntime>();
const runningByDeployId = new Map<string, ManagedServiceRuntime>();

const PORT_RANGE_START = 4210;
const PORT_RANGE_END = 4899;

const CONTROL_PLANE_ENV_KEYS = new Set([
  'DARKRED_SESSION_SECRET',
  'GITHUB_CLIENT_SECRET',
  'GITLAB_CLIENT_SECRET',
  'ADMIN_PASSCODE',
  'GEMINI_API_KEY',
  'PORT',
]);

function createSanitizedChildEnv(
  port: number,
  serviceDataDir: string,
  serviceUploadsDir: string,
  project?: ProjectRecord
): NodeJS.ProcessEnv {
  const cleanEnv: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (!CONTROL_PLANE_ENV_KEYS.has(k) && v !== undefined) {
      cleanEnv[k] = v;
    }
  }

  cleanEnv.PORT = String(port);
  cleanEnv.HOST = '127.0.0.1';
  cleanEnv.NODE_ENV = 'production';
  cleanEnv.DISABLE_HMR = 'true';
  cleanEnv.DATA_DIR = serviceDataDir;
  cleanEnv.UPLOADS_DIR = serviceUploadsDir;

  if (project) {
    for (const envVar of project.envVars) {
      try {
        const decrypted = decryptSecret(envVar.valueEncrypted);
        if (decrypted && /^[A-Z0-9_]+$/.test(envVar.key)) {
          // Confine any user-supplied UPLOADS_DIR or DATA_DIR safely inside the service sandbox
          if (envVar.key === 'UPLOADS_DIR' || envVar.key === 'DATA_DIR') {
            continue;
          }
          cleanEnv[envVar.key] = decrypted;
        }
      } catch {
        // Skip unreadable secret entry
      }
    }
  }

  return cleanEnv;
}

async function isPortFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once('error', () => resolve(false));
    tester.once('listening', () => {
      tester.close(() => resolve(true));
    });
    tester.listen(port, '127.0.0.1');
  });
}

async function allocateLocalPort(): Promise<number> {
  const usedPorts = new Set<number>();
  for (const rt of runningBySlug.values()) {
    if (rt.port > 0) usedPorts.add(rt.port);
  }
  for (let p = PORT_RANGE_START; p <= PORT_RANGE_END; p++) {
    if (usedPorts.has(p)) continue;
    if (await isPortFree(p)) return p;
  }
  throw new Error('No available local service ports in runtime pool.');
}

export function resolveBuildRoot(deployDir: string, rootDirectory?: string): string {
  const cleanSub = (rootDirectory || '').trim().replace(/^\/+|\/+$/g, '');
  if (cleanSub) {
    const confined = resolveConfinedPath(deployDir, cleanSub);
    if (confined && fs.existsSync(confined) && fs.statSync(confined).isDirectory()) {
      return confined;
    }
  }
  return deployDir;
}

export function resolveStaticDistDir(buildRoot: string): string | null {
  const distCandidate = path.join(buildRoot, 'dist');
  if (fs.existsSync(path.join(distCandidate, 'index.html'))) {
    return distCandidate;
  }
  const buildCandidate = path.join(buildRoot, 'build');
  if (fs.existsSync(path.join(buildCandidate, 'index.html'))) {
    return buildCandidate;
  }
  const outCandidate = path.join(buildRoot, 'out');
  if (fs.existsSync(path.join(outCandidate, 'index.html'))) {
    return outCandidate;
  }
  const publicCandidate = path.join(buildRoot, 'public');
  if (
    fs.existsSync(path.join(publicCandidate, 'index.html')) &&
    !fs.existsSync(path.join(buildRoot, 'src'))
  ) {
    return publicCandidate;
  }
  if (fs.existsSync(path.join(buildRoot, 'index.html'))) {
    // Only treat root as static output if there is no unbuilt Vite/React source entrypoint
    const rootHtml = fs.readFileSync(path.join(buildRoot, 'index.html'), 'utf8');
    if (!rootHtml.includes('/src/main.tsx') && !rootHtml.includes('/src/main.ts') && !rootHtml.includes('/src/main.jsx')) {
      return buildRoot;
    }
  }
  return null;
}

function runCommandSafe(
  bin: string,
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
  timeoutMs: number,
  onLine: (line: string, level: LogLevel) => void
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(bin, args, {
      cwd,
      env,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill('SIGTERM');
        onLine(`Process timed out after ${Math.round(timeoutMs / 1000)}s`, 'warn');
        resolve({ code: 124, stdout, stderr });
      }
    }, timeoutMs);

    const handleChunk = (chunk: Buffer, level: LogLevel) => {
      const text = chunk.toString('utf8');
      if (level === 'warn') stderr += text;
      else stdout += text;
      for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trimEnd();
        if (line) onLine(line, level);
      }
    };

    child.stdout.on('data', (c: Buffer) => handleChunk(c, 'info'));
    child.stderr.on('data', (c: Buffer) => handleChunk(c, 'info'));

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: 1, stdout, stderr: err.message });
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

function detectNodeServerEntry(buildRoot: string): string | null {
  const candidates = [
    'server.ts',
    'server.js',
    'server.mjs',
    'dist/server.js',
    'src/server.ts',
    'app.js',
    'app.ts',
    'index.js',
  ];
  for (const rel of candidates) {
    const resolved = resolveConfinedPath(buildRoot, rel);
    if (resolved && fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
      return resolved;
    }
  }
  return null;
}

/**
 * Runs real npm dependency installation and frontend/backend build inside the deployment folder.
 * Returns the resolved static output directory (dist/ or build/) if generated.
 */
export async function runRealProjectBuild(params: {
  deployDir: string;
  rootDirectory?: string;
  project?: ProjectRecord;
  onLog: (stage: string, level: LogLevel, message: string) => void;
  isCancelled: () => boolean;
}): Promise<{ buildRoot: string; distDir: string | null; builtRealBundle: boolean }> {
  const buildRoot = resolveBuildRoot(params.deployDir, params.rootDirectory);
  const pkgPath = path.join(buildRoot, 'package.json');

  if (!fs.existsSync(pkgPath)) {
    const existingDist = resolveStaticDistDir(buildRoot);
    return { buildRoot, distDir: existingDist, builtRealBundle: Boolean(existingDist) };
  }

  let pkg: {
    name?: string;
    scripts?: Record<string, string>;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  } = {};
  try {
    pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  } catch {
    return { buildRoot, distDir: resolveStaticDistDir(buildRoot), builtRealBundle: false };
  }

  const sandboxDir = path.join(DATA_DIR, 'runtime-sandboxes', params.project?.slug || 'app');
  fs.mkdirSync(sandboxDir, { recursive: true });
  const buildEnv = createSanitizedChildEnv(
    0,
    path.join(sandboxDir, 'data'),
    path.join(sandboxDir, 'uploads'),
    params.project
  );

  // 1. Install dependencies if node_modules does not exist
  const hasDeps =
    Object.keys(pkg.dependencies || {}).length > 0 ||
    Object.keys(pkg.devDependencies || {}).length > 0;
  const nodeModulesDir = path.join(buildRoot, 'node_modules');

  if (hasDeps && !fs.existsSync(nodeModulesDir)) {
    params.onLog('Build', 'step', '==> Installing dependencies via npm (--legacy-peer-deps)...');
    const installRes = await runCommandSafe(
      'npm',
      ['install', '--legacy-peer-deps', '--no-audit', '--no-fund', '--prefer-offline'],
      buildRoot,
      buildEnv,
      600_000,
      (line, level) => params.onLog('Build', level, line)
    );
    if (params.isCancelled()) {
      return { buildRoot, distDir: null, builtRealBundle: false };
    }
    if (installRes.code !== 0) {
      params.onLog(
        'Build',
        'warn',
        `npm install exited with code ${installRes.code}; attempting bundle build with available modules`
      );
    }
  }

  if (params.isCancelled()) {
    return { buildRoot, distDir: null, builtRealBundle: false };
  }

  // 2. Run build script if present
  if (pkg.scripts?.build) {
    params.onLog('Build', 'step', `==> Executing package script: build (${pkg.scripts.build})`);
    const isViteBuild = pkg.scripts.build.includes('vite');
    const buildArgs = isViteBuild ? ['run', 'build', '--', '--base=./'] : ['run', 'build'];
    const buildRes = await runCommandSafe(
      'npm',
      buildArgs,
      buildRoot,
      buildEnv,
      300_000,
      (line, level) => params.onLog('Build', level, line)
    );
    if (buildRes.code !== 0) {
      params.onLog('Build', 'warn', `Build script returned exit code ${buildRes.code}`);
    }
  }

  const distDir = resolveStaticDistDir(buildRoot);
  return { buildRoot, distDir, builtRealBundle: Boolean(distDir) };
}

async function waitForHttpReady(port: number, timeoutMs = 12_000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const ok = await new Promise<boolean>((resolve) => {
      const req = http.get(
        { hostname: '127.0.0.1', port, path: '/', timeout: 1000 },
        (res) => {
          res.resume();
          resolve(res.statusCode !== undefined && res.statusCode < 500);
        }
      );
      req.on('error', () => resolve(false));
      req.on('timeout', () => {
        req.destroy();
        resolve(false);
      });
    });
    if (ok) return true;
    await new Promise((r) => setTimeout(r, 350));
  }
  return false;
}

export function stopManagedService(slug: string): void {
  const normalized = slug.toLowerCase();
  const existing = runningBySlug.get(normalized);
  if (existing?.process && !existing.process.killed) {
    try {
      existing.process.kill('SIGTERM');
    } catch {
      // Ignore already exited
    }
    existing.status = 'stopped';
  }
  runningBySlug.delete(normalized);
}

export function renameManagedServiceSlug(oldSlug: string, newSlug: string): void {
  const from = oldSlug.toLowerCase();
  const to = newSlug.toLowerCase();
  if (from === to) return;
  const existing = runningBySlug.get(from);
  if (existing) {
    existing.slug = to;
    runningBySlug.delete(from);
    runningBySlug.set(to, existing);
  }
  const oldSandbox = resolveConfinedPath(path.join(DATA_DIR, 'runtime-sandboxes'), from);
  const newSandbox = resolveConfinedPath(path.join(DATA_DIR, 'runtime-sandboxes'), to);
  if (oldSandbox && newSandbox && fs.existsSync(oldSandbox) && !fs.existsSync(newSandbox)) {
    try {
      fs.renameSync(oldSandbox, newSandbox);
    } catch {
      // Ignore sandbox rename error if busy
    }
  }
}

export function purgeServiceSandbox(slug: string): void {
  const normalized = slug.toLowerCase();
  stopManagedService(normalized);
  const sandboxRoot = path.join(DATA_DIR, 'runtime-sandboxes');
  const target = resolveConfinedPath(sandboxRoot, normalized);
  if (target && fs.existsSync(target)) {
    try {
      fs.rmSync(target, { recursive: true, force: true });
    } catch {
      // Ignore cleanup failure
    }
  }
}

/**
 * Starts the live Node/Express web service process for a deployment if a server entrypoint exists,
 * or registers the built static output directory for immediate public Chrome hosting.
 */
export async function startManagedServiceRuntime(params: {
  slug: string;
  deployId: string;
  project: ProjectRecord;
  deployDir: string;
  onLog?: (stage: string, level: LogLevel, message: string) => void;
}): Promise<ManagedServiceRuntime> {
  const slug = params.slug.toLowerCase();
  const buildRoot = resolveBuildRoot(params.deployDir, params.project.rootDirectory);
  const distDir = resolveStaticDistDir(buildRoot);
  const entryFile =
    params.project.serviceType === 'static_site' ? null : detectNodeServerEntry(buildRoot);

  // If static-only or no server entrypoint, register static dist hosting
  if (!entryFile) {
    stopManagedService(slug);
    const rt: ManagedServiceRuntime = {
      slug,
      deployId: params.deployId,
      projectId: params.project.id,
      port: 0,
      pid: null,
      entryFile: null,
      distDir,
      buildRoot,
      status: 'static_only',
      startedAt: new Date().toISOString(),
      process: null,
      lastError: null,
    };
    runningBySlug.set(slug, rt);
    runningByDeployId.set(params.deployId, rt);
    return rt;
  }

  const sandboxDir = path.join(DATA_DIR, 'runtime-sandboxes', slug);
  const serviceDataDir = path.join(sandboxDir, 'data');
  const serviceUploadsDir = path.join(sandboxDir, 'uploads');
  fs.mkdirSync(serviceDataDir, { recursive: true });
  fs.mkdirSync(serviceUploadsDir, { recursive: true });

  // Seed bundled ./data into writable sandbox if empty
  const bundledData = path.join(buildRoot, 'data');
  if (fs.existsSync(bundledData) && fs.readdirSync(serviceDataDir).length === 0) {
    try {
      fs.cpSync(bundledData, serviceDataDir, { recursive: true });
    } catch {
      // Ignore seed copy failure
    }
  }

  const port = await allocateLocalPort();
  const childEnv = createSanitizedChildEnv(port, serviceDataDir, serviceUploadsDir, params.project);

  const isTs = entryFile.endsWith('.ts');
  const localTsxBin = path.join(buildRoot, 'node_modules', '.bin', 'tsx');
  const globalTsxBin = '/usr/local/bin/tsx';
  const bin = isTs
    ? fs.existsSync(localTsxBin)
      ? localTsxBin
      : fs.existsSync(globalTsxBin)
      ? globalTsxBin
      : 'npx'
    : 'node';
  const args =
    isTs && bin === 'npx' ? ['tsx', entryFile] : [entryFile];

  const child = spawn(bin, args, {
    cwd: buildRoot,
    env: childEnv,
    shell: false,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const rt: ManagedServiceRuntime = {
    slug,
    deployId: params.deployId,
    projectId: params.project.id,
    port,
    pid: child.pid ?? null,
    entryFile: path.relative(buildRoot, entryFile),
    distDir,
    buildRoot,
    status: 'starting',
    startedAt: new Date().toISOString(),
    process: child,
    lastError: null,
  };

  const tag = `[${params.deployId.slice(-5)}]`;
  child.stdout.on('data', (chunk: Buffer) => {
    for (const raw of chunk.toString('utf8').split(/\r?\n/)) {
      const line = raw.trimEnd();
      if (line) params.onLog?.('Start', 'info', `${tag} ${line}`);
    }
  });
  child.stderr.on('data', (chunk: Buffer) => {
    for (const raw of chunk.toString('utf8').split(/\r?\n/)) {
      const line = raw.trimEnd();
      if (line) {
        rt.lastError = line;
        params.onLog?.('Start', 'warn', `${tag} ${line}`);
      }
    }
  });
  child.on('exit', (code) => {
    if (rt.status !== 'stopped') {
      rt.status = code === 0 ? 'stopped' : 'error';
    }
  });

  const ready = await waitForHttpReady(port, 10_000);
  if (ready) {
    rt.status = 'running';
    // Swap old runtime for this slug after new process is healthy
    const previous = runningBySlug.get(slug);
    if (previous && previous !== rt && previous.process && !previous.process.killed) {
      try {
        previous.process.kill('SIGTERM');
      } catch {
        // Ignore
      }
    }
    runningBySlug.set(slug, rt);
    runningByDeployId.set(params.deployId, rt);
  } else {
    // If child process failed to bind or serve HTTP, kill it and fall back cleanly to static dist
    try {
      child.kill('SIGTERM');
    } catch {
      // Ignore
    }
    rt.process = null;
    rt.port = 0;
    rt.status = distDir ? 'static_only' : 'error';
    runningBySlug.set(slug, rt);
    runningByDeployId.set(params.deployId, rt);
  }

  return rt;
}

export function getManagedServiceBySlug(slug: string): ManagedServiceRuntime | null {
  return runningBySlug.get(slug.toLowerCase()) || null;
}

export function getManagedServiceByDeployId(deployId: string): ManagedServiceRuntime | null {
  return runningByDeployId.get(deployId) || null;
}

export function getAllManagedRuntimes(): Array<{
  slug: string;
  deployId: string;
  projectId: string;
  port: number;
  pid: number | null;
  entryFile: string | null;
  hasDistBundle: boolean;
  status: ManagedServiceRuntime['status'];
  startedAt: string;
  lastError: string | null;
}> {
  return Array.from(runningBySlug.values()).map((rt) => ({
    slug: rt.slug,
    deployId: rt.deployId,
    projectId: rt.projectId,
    port: rt.port,
    pid: rt.pid,
    entryFile: rt.entryFile,
    hasDistBundle: Boolean(rt.distDir),
    status: rt.status,
    startedAt: rt.startedAt,
    lastError: rt.lastError,
  }));
}

/**
 * Rewrites root-relative asset attributes and injects a safe fetch/XHR sub-path prefixer
 * so full-stack apps hosted under /site/:slug/ or /preview/:id/ work seamlessly in Chrome.
 */
export function rewriteHtmlForMountPrefix(html: string, mountPrefix: string): string {
  const cleanPrefix = mountPrefix.replace(/\/+$/, '');
  const escapedPrefix = cleanPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const prefixAlreadyRegex = new RegExp(`^${escapedPrefix}(?:/|$)`);

  const rewriteAttrPath = (attr: string, quote: string, val: string): string => {
    if (!val.startsWith('/') || val.startsWith('//') || prefixAlreadyRegex.test(val)) {
      return `${attr}=${quote}${val}${quote}`;
    }
    if (val.startsWith('/site/') || val.startsWith('/preview/')) {
      return `${attr}=${quote}${val}${quote}`;
    }
    return `${attr}=${quote}${cleanPrefix}${val}${quote}`;
  };

  let out = html.replace(
    /\b(src|href|action)=(["'])(\/[^"']*)\2/gi,
    (_m, attr: string, quote: string, val: string) => rewriteAttrPath(attr, quote, val)
  );

  const shim = `<script>(function(){var P=${JSON.stringify(cleanPrefix)};function rw(u){if(typeof u!=='string'||!u)return u;if(u.charAt(0)==='/'&&u.charAt(1)!=='/'){if(u.indexOf(P+'/')===0||u===P||u.indexOf('/site/')===0||u.indexOf('/preview/')===0)return u;return P+u;}try{var parsed=new URL(u,window.location.origin);if(parsed.origin===window.location.origin){var p=parsed.pathname;if(p.charAt(0)==='/'&&p.indexOf(P+'/')!==0&&p!==P&&p.indexOf('/site/')!==0&&p.indexOf('/preview/')!==0){return P+p+parsed.search+parsed.hash;}}}catch(_){}return u;}if(window.fetch){var origF=window.fetch;window.fetch=function(input,init){if(typeof input==='string'){return origF.call(this,rw(input),init);}if(input&&typeof input.url==='string'){var nextUrl=rw(input.url);if(nextUrl!==input.url){return origF.call(this,new Request(nextUrl,input),init);}}return origF.call(this,input,init);};}if(window.XMLHttpRequest){var origO=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,url){var args=Array.prototype.slice.call(arguments);if(typeof url==='string')args[1]=rw(url);return origO.apply(this,args);};}if(navigator.sendBeacon){var origSB=navigator.sendBeacon.bind(navigator);navigator.sendBeacon=function(url,data){return origSB(rw(url),data);};}if(window.EventSource){var OrigES=window.EventSource;window.EventSource=function(url,cfg){return new OrigES(rw(url),cfg);};window.EventSource.prototype=OrigES.prototype;}if(window.open){var origOpen=window.open;window.open=function(url,target,features){return origOpen.call(window,typeof url==='string'?rw(url):url,target,features);};}if(window.HTMLAnchorElement){var origAnchorClick=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){var h=this.getAttribute('href');if(h&&h.charAt(0)!=='#'){var nh=rw(h);if(nh!==h)this.setAttribute('href',nh);}return origAnchorClick.apply(this,arguments);};}document.addEventListener('click',function(ev){var el=ev.target&&ev.target.closest?ev.target.closest('a[href]'):null;if(!el)return;var h=el.getAttribute('href');if(h&&h.charAt(0)!=='#'){var nh=rw(h);if(nh!==h)el.setAttribute('href',nh);}},true);function fixNode(node){if(!node||node.nodeType!==1)return;if(node.tagName==='A'||node.tagName==='AREA'||node.tagName==='LINK'){var h=node.getAttribute('href');if(h&&h.charAt(0)==='/'&&h.charAt(1)!=='/'){var nh=rw(h);if(nh!==h)node.setAttribute('href',nh);}}if(node.tagName==='IMG'||node.tagName==='SCRIPT'||node.tagName==='VIDEO'||node.tagName==='AUDIO'||node.tagName==='SOURCE'){var s=node.getAttribute('src');if(s&&s.charAt(0)==='/'&&s.charAt(1)!=='/'){var ns=rw(s);if(ns!==s)node.setAttribute('src',ns);}}if(node.querySelectorAll){var els=node.querySelectorAll('a[href^="/"],img[src^="/"],video[src^="/"],audio[src^="/"],source[src^="/"]');for(var i=0;i<els.length;i++)fixNode(els[i]);}}if(window.MutationObserver){var obs=new MutationObserver(function(muts){for(var i=0;i<muts.length;i++){var added=muts[i].addedNodes;for(var j=0;j<added.length;j++)fixNode(added[j]);}});obs.observe(document.documentElement,{childList:true,subtree:true});}})();</script>`;

  if (/<head[^>]*>/i.test(out)) {
    out = out.replace(/<head([^>]*)>/i, `<head$1>\n    ${shim}`);
  } else {
    out = `${shim}\n${out}`;
  }
  return out;
}

/**
 * Proxies an HTTP request safely to a managed local service port on 127.0.0.1.
 * Returns true if proxied, false if the caller should fall back to static file hosting.
 */
export function proxyToManagedRuntime(
  port: number,
  mountPrefix: string,
  subPath: string,
  req: http.IncomingMessage & { originalUrl?: string },
  res: http.ServerResponse,
  rawBody?: Buffer
): Promise<boolean> {
  return new Promise((resolve) => {
    const queryIdx = (req.originalUrl || '').indexOf('?');
    const query = queryIdx >= 0 ? (req.originalUrl || '').slice(queryIdx) : '';
    const targetPath = `${subPath.startsWith('/') ? subPath : `/${subPath}`}${query}`;

    const headers: Record<string, string | string[]> = {};
    for (const [k, v] of Object.entries(req.headers)) {
      const lower = k.toLowerCase();
      if (['host', 'connection', 'content-length', 'transfer-encoding', 'accept-encoding'].includes(lower)) {
        continue;
      }
      if (v !== undefined) headers[k] = v;
    }
    headers.host = `127.0.0.1:${port}`;
    if (rawBody && rawBody.length > 0) {
      headers['content-length'] = String(rawBody.length);
    }

    const proxyReq = http.request(
      {
        hostname: '127.0.0.1',
        port,
        method: req.method || 'GET',
        path: targetPath,
        headers,
        timeout: 120_000,
      },
      (proxyRes) => {
        const status = proxyRes.statusCode || 200;
        const ctype = String(proxyRes.headers['content-type'] || '');

        if (ctype.includes('text/html')) {
          const chunks: Buffer[] = [];
          proxyRes.on('data', (c: Buffer) => chunks.push(c));
          proxyRes.on('end', () => {
            const rawHtml = Buffer.concat(chunks).toString('utf8');
            const rewritten = rewriteHtmlForMountPrefix(rawHtml, mountPrefix);
            const outHeaders: Record<string, string | string[]> = {};
            for (const [hk, hv] of Object.entries(proxyRes.headers)) {
              const lowerHk = hk.toLowerCase();
              if (['content-length', 'content-encoding', 'x-frame-options', 'cache-control'].includes(lowerHk)) continue;
              if (hv !== undefined) {
                if (lowerHk === 'location' && typeof hv === 'string' && hv.startsWith('/') && !hv.startsWith('//')) {
                  outHeaders[hk] = `${mountPrefix.replace(/\/+$/, '')}${hv}`;
                } else {
                  outHeaders[hk] = hv;
                }
              }
            }
            outHeaders['content-type'] = 'text/html; charset=utf-8';
            outHeaders['cache-control'] = 'no-store';
            outHeaders['content-length'] = String(Buffer.byteLength(rewritten));
            res.writeHead(status, outHeaders);
            res.end(rewritten);
            resolve(true);
          });
          return;
        }

        const outHeaders: Record<string, string | string[]> = {};
        for (const [hk, hv] of Object.entries(proxyRes.headers)) {
          const lowerHk = hk.toLowerCase();
          if (lowerHk === 'x-frame-options') continue;
          if (hv !== undefined) {
            if (lowerHk === 'location' && typeof hv === 'string' && hv.startsWith('/') && !hv.startsWith('//')) {
              outHeaders[hk] = `${mountPrefix.replace(/\/+$/, '')}${hv}`;
            } else {
              outHeaders[hk] = hv;
            }
          }
        }
        res.writeHead(status, outHeaders);
        proxyRes.pipe(res);
        proxyRes.on('end', () => resolve(true));
      }
    );

    proxyReq.on('error', () => resolve(false));
    proxyReq.on('timeout', () => {
      proxyReq.destroy();
      resolve(false);
    });

    if (rawBody && rawBody.length > 0) {
      proxyReq.write(rawBody);
    }
    proxyReq.end();
  });
}

/**
 * Bootstraps already-ready deployments on server startup so hosted Chrome URLs remain live.
 */
export async function restoreReadyWebServices(
  projects: ProjectRecord[],
  deployments: Array<{ id: string; projectId: string; status: string }>
): Promise<void> {
  const seenProjects = new Set<string>();
  for (const dep of deployments) {
    if (dep.status !== 'ready') continue;
    if (seenProjects.has(dep.projectId)) continue;
    const project = projects.find((p) => p.id === dep.projectId);
    if (!project) continue;
    const deployDir = path.join(PREVIEWS_DIR, dep.id);
    if (!fs.existsSync(deployDir)) continue;
    seenProjects.add(dep.projectId);
    try {
      await startManagedServiceRuntime({
        slug: project.slug,
        deployId: dep.id,
        project,
        deployDir,
      });
    } catch {
      // Ignore startup errors on legacy bundles
    }
  }
}
