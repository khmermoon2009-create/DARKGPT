import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  AuditLogEntry,
  DatabaseState,
  TrafficBucket,
} from './types.ts';
import { encryptSecret } from './crypto.ts';

/**
 * Persistent server-side database with atomic write-and-rename durability.
 * Stores workspaces, project groups, web services, deployments, logs, encrypted secrets,
 * custom domains, incidents, regional resource allocations, and RBAC team members.
 */

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const PREVIEWS_DIR = path.resolve(DATA_DIR, 'previews');
const DB_FILE = path.resolve(DATA_DIR, 'darkred.db.json');

function ensureDirs(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(PREVIEWS_DIR)) fs.mkdirSync(PREVIEWS_DIR, { recursive: true });
}

function buildInitialTrafficBuckets(): TrafficBucket[] {
  const now = Date.now();
  const buckets: TrafficBucket[] = [];
  const baseReqs = [1420, 1680, 1950, 2110, 2480, 2290, 2740, 3120, 2980, 3410, 3690, 3940];
  for (let i = 11; i >= 0; i--) {
    const t = new Date(now - i * 3600 * 1000);
    const idx = 11 - i;
    const reqs = baseReqs[idx] ?? 2000;
    buckets.push({
      timestamp: t.toISOString(),
      label: `${String(t.getHours()).padStart(2, '0')}:00`,
      requests: reqs,
      errors: Math.max(1, Math.round(reqs * 0.0028)),
      bandwidthKb: Math.round(reqs * 42.5),
      p50Ms: 14 + (idx % 4),
      p95Ms: 38 + (idx % 7) * 2,
      p99Ms: 74 + (idx % 5) * 4,
      mobileUsers: Math.round(reqs * 0.44),
      desktopUsers: Math.round(reqs * 0.56),
      avgSessionSec: 214 + (idx % 6) * 14,
      bounceRatePct: Number((22.4 - (idx % 4) * 0.8).toFixed(1)),
    });
  }
  return buckets;
}

function createInitialState(): DatabaseState {
  const now = new Date();
  const isoNow = now.toISOString();
  const twoHoursAgo = new Date(now.getTime() - 2 * 3600 * 1000).toISOString();
  const sixHoursAgo = new Date(now.getTime() - 6 * 3600 * 1000).toISOString();

  return {
    unlimitedUpgraded: true,
    workspaces: [
      {
        id: 'ws_default',
        name: 'My Workspace',
        slug: 'my-workspace',
        plan: 'Unlimited',
        createdAt: sixHoursAgo,
        createdBy: 'system',
      },
    ],
    projectGroups: [
      {
        id: 'pg_core_platform',
        workspaceId: 'ws_default',
        name: 'Core Edge Platform',
        slug: 'core-edge-platform',
        description: 'Primary customer-facing web services and telemetry APIs',
        environments: ['production', 'staging'],
        createdAt: sixHoursAgo,
        createdBy: 'system',
      },
    ],
    users: [],
    gitIntegrations: [],
    projects: [
      {
        id: 'prj_edge_gateway',
        workspaceId: 'ws_default',
        projectGroupId: 'pg_core_platform',
        serviceType: 'web_service',
        serviceId: 'srv-dc8jn567bikc738omss0',
        name: 'crimson-edge-gateway',
        slug: 'crimson-edge-gateway',
        primaryUrl: 'https://crimson-edge-gateway.darkred.com',
        framework: 'Vite + React 19',
        runtime: 'Node',
        plan: 'Unlimited',
        source: 'github',
        repoFullName: 'darkred-ops/crimson-edge-gateway',
        repoUrl: 'https://github.com/darkred-ops/crimson-edge-gateway',
        defaultBranch: 'main',
        rootDirectory: '',
        buildCommand: 'npm install --legacy-peer-deps && npm run build',
        startCommand: 'npm start',
        healthCheckPath: '/api/health',
        autoDeploy: true,
        regions: ['us-east-iad', 'eu-central-fra', 'ap-northeast-tyo'],
        autoSsl: true,
        envVars: [
          {
            id: 'env_1',
            key: 'DATABASE_POOL_MODE',
            valueEncrypted: encryptSecret('transaction'),
            environment: 'production',
            updatedAt: twoHoursAgo,
            updatedBy: 'system',
          },
          {
            id: 'env_2',
            key: 'EDGE_CACHE_TTL',
            valueEncrypted: encryptSecret('3600'),
            environment: 'all',
            updatedAt: twoHoursAgo,
            updatedBy: 'system',
          },
        ],
        createdAt: sixHoursAgo,
        updatedAt: twoHoursAgo,
      },
      {
        id: 'prj_telemetry_api',
        workspaceId: 'ws_default',
        projectGroupId: 'pg_core_platform',
        serviceType: 'web_service',
        serviceId: 'srv-a92km410pqz7412xnva4',
        name: 'sentinel-telemetry-api',
        slug: 'sentinel-telemetry-api',
        primaryUrl: 'https://sentinel-telemetry-api.darkred.com',
        framework: 'Node.js + Express',
        runtime: 'Node',
        plan: 'Unlimited',
        source: 'gitlab',
        repoFullName: 'darkred-ops/sentinel-telemetry-api',
        repoUrl: 'https://gitlab.com/darkred-ops/sentinel-telemetry-api',
        defaultBranch: 'main',
        rootDirectory: 'apps/api',
        buildCommand: 'npm install && npm run build',
        startCommand: 'npm start',
        healthCheckPath: '/healthz',
        autoDeploy: true,
        regions: ['us-east-iad', 'eu-central-fra'],
        autoSsl: true,
        envVars: [
          {
            id: 'env_3',
            key: 'STRICT_TLS_MIN_VERSION',
            valueEncrypted: encryptSecret('TLSv1.3'),
            environment: 'production',
            updatedAt: sixHoursAgo,
            updatedBy: 'system',
          },
        ],
        createdAt: sixHoursAgo,
        updatedAt: sixHoursAgo,
      },
    ],
    deployments: [
      {
        id: 'dep_01jfk8x9',
        workspaceId: 'ws_default',
        projectId: 'prj_edge_gateway',
        projectName: 'crimson-edge-gateway',
        serviceId: 'srv-dc8jn567bikc738omss0',
        serviceType: 'web_service',
        environment: 'production',
        source: 'github',
        branch: 'main',
        commitSha: 'a4f92c1',
        commitMessage: 'feat: enable regional edge failover and Brotli level 6 compression',
        triggerType: 'Auto-Deploy',
        triggeredBy: 'Elena Vance (GitHub Webhook)',
        status: 'ready',
        framework: 'Vite + React 19',
        runtime: 'Node',
        buildCommand: 'npm install --legacy-peer-deps && npm run build',
        startCommand: 'npm start',
        primaryUrl: 'https://crimson-edge-gateway.darkred.com',
        previewPath: '/preview/dep_01jfk8x9',
        fileCount: 42,
        bundleSizeBytes: 486400,
        regions: ['us-east-iad', 'eu-central-fra', 'ap-northeast-tyo'],
        buildDurationMs: 14280,
        logs: [
          {
            id: 'log_1',
            timestamp: twoHoursAgo,
            stage: 'Acquire',
            level: 'step',
            message: 'Verified webhook signature & fetched commit a4f92c1 from main',
          },
          {
            id: 'log_2',
            timestamp: twoHoursAgo,
            stage: 'Build',
            level: 'info',
            message: 'Executed build command: npm install --legacy-peer-deps && npm run build',
          },
          {
            id: 'log_3',
            timestamp: twoHoursAgo,
            stage: 'Propagate',
            level: 'success',
            message: 'Service started with `npm start` across 3 PoPs with TLS 1.3 active in 14.28s',
          },
        ],
        testSuites: [
          {
            suite: 'Unit & Integrity',
            passed: 24,
            failed: 0,
            durationMs: 1840,
            checks: [
              { name: 'Entrypoint & manifest integrity', status: 'passed', detail: 'Valid SPA index + assets' },
              { name: 'Zero broken asset links', status: 'passed', detail: '42/42 chunks verified' },
            ],
          },
          {
            suite: 'Security Compliance',
            passed: 14,
            failed: 0,
            durationMs: 920,
            checks: [
              { name: 'Secret leak & credential scan', status: 'passed', detail: '0 exposed tokens found' },
              { name: 'CSP & HSTS header enforcement', status: 'passed', detail: 'Strict policy active' },
            ],
          },
        ],
        createdAt: twoHoursAgo,
        completedAt: twoHoursAgo,
      },
      {
        id: 'dep_01jfk4m2',
        workspaceId: 'ws_default',
        projectId: 'prj_telemetry_api',
        projectName: 'sentinel-telemetry-api',
        serviceId: 'srv-a92km410pqz7412xnva4',
        serviceType: 'web_service',
        environment: 'staging',
        source: 'gitlab',
        branch: 'release/v2.4',
        commitSha: '9c18e04',
        commitMessage: 'perf: tune PostgreSQL read-replica connection pool bounds',
        triggerType: 'Auto-Deploy',
        triggeredBy: 'Marcus Chen (GitLab CI)',
        status: 'ready',
        framework: 'Node.js + Express',
        runtime: 'Node',
        buildCommand: 'npm install && npm run build',
        startCommand: 'npm start',
        primaryUrl: 'https://sentinel-telemetry-api.darkred.com',
        previewPath: '/preview/dep_01jfk4m2',
        fileCount: 28,
        bundleSizeBytes: 312800,
        regions: ['us-east-iad', 'eu-central-fra'],
        buildDurationMs: 11640,
        logs: [
          {
            id: 'log_4',
            timestamp: sixHoursAgo,
            stage: 'Acquire',
            level: 'step',
            message: 'Pulled GitLab branch release/v2.4 (9c18e04)',
          },
          {
            id: 'log_5',
            timestamp: sixHoursAgo,
            stage: 'Propagate',
            level: 'success',
            message: 'Staging endpoint healthy across us-east-iad and eu-central-fra',
          },
        ],
        testSuites: [
          {
            suite: 'API Contract & Security',
            passed: 18,
            failed: 0,
            durationMs: 1410,
            checks: [
              { name: 'Parameterized SQL query check', status: 'passed', detail: 'All queries bound safely' },
              { name: 'RBAC middleware verification', status: 'passed', detail: 'Token validation enforced' },
            ],
          },
        ],
        createdAt: sixHoursAgo,
        completedAt: sixHoursAgo,
      },
    ],
    domains: [
      {
        id: 'dom_1',
        domain: 'edge.darkred-cloud.dev',
        projectId: 'prj_edge_gateway',
        projectName: 'crimson-edge-gateway',
        environment: 'production',
        dnsTarget: 'edge.darkred-terminal.dev',
        verificationToken: 'darkred-verify=88a1c4f920',
        dnsVerified: true,
        sslStatus: 'active',
        sslIssuer: "Let's Encrypt E5 (ECDSA P-256)",
        tlsVersion: 'TLS 1.3',
        hstsEnabled: true,
        expiresAt: null,
        lastCheckedAt: isoNow,
        createdAt: sixHoursAgo,
      },
      {
        id: 'dom_2',
        domain: 'staging-telemetry.darkred-cloud.dev',
        projectId: 'prj_telemetry_api',
        projectName: 'sentinel-telemetry-api',
        environment: 'staging',
        dnsTarget: 'edge.darkred-terminal.dev',
        verificationToken: 'darkred-verify=31b7e2d044',
        dnsVerified: true,
        sslStatus: 'active',
        sslIssuer: "Let's Encrypt E5 (ECDSA P-256)",
        tlsVersion: 'TLS 1.3',
        hstsEnabled: true,
        expiresAt: null,
        lastCheckedAt: isoNow,
        createdAt: sixHoursAgo,
      },
    ],
    incidents: [
      {
        id: 'inc_104',
        title: 'Transient upstream TLS handshake timeout on ap-northeast-tyo origin probe',
        severity: 'medium',
        status: 'investigating',
        projectId: 'prj_edge_gateway',
        projectName: 'crimson-edge-gateway',
        region: 'ap-northeast-tyo',
        errorCode: 'ERR_TLS_HANDSHAKE_TIMEOUT',
        stackTrace:
          'EdgeProxyError: Upstream TLS handshake exceeded 2500ms budget\n    at TLSSocket.onConnectTimeout (edge-router/tls-pool.ts:142:19)\n    at EdgeRouter.dispatch (edge-router/router.ts:88:11)',
        occurrences: 4,
        assignedTo: 'Platform Reliability',
        createdAt: twoHoursAgo,
        updatedAt: isoNow,
        resolvedAt: null,
      },
      {
        id: 'inc_103',
        title: 'Rate limit threshold approached on GitLab webhook ingestion endpoint',
        severity: 'low',
        status: 'resolved',
        projectId: 'prj_telemetry_api',
        projectName: 'sentinel-telemetry-api',
        region: 'eu-central-fra',
        errorCode: 'WARN_WEBHOOK_BURST_429',
        stackTrace:
          'RateLimiterNotice: Burst queue reached 82% capacity during batch push\n    at TokenBucket.consume (gateway/ratelimit.ts:64:9)',
        occurrences: 1,
        assignedTo: 'Edge Gateway Team',
        createdAt: sixHoursAgo,
        updatedAt: twoHoursAgo,
        resolvedAt: twoHoursAgo,
      },
    ],
    regions: [
      {
        id: 'reg_iad',
        code: 'us-east-iad',
        city: 'Ohio / Ashburn (US East)',
        providerZone: 'US-East Primary',
        enabled: true,
        vcpuAllocated: 16,
        memoryGbAllocated: 32,
        dbReadReplicas: 2,
        dbPoolMax: 120,
        autoScaleMaxInstances: 12,
        baseLatencyMs: 14,
        activeConnections: 48,
        cpuUtilizationPct: 34,
        memoryUtilizationPct: 46,
      },
      {
        id: 'reg_fra',
        code: 'eu-central-fra',
        city: 'Frankfurt (EU Central)',
        providerZone: 'EU-Central Compliance',
        enabled: true,
        vcpuAllocated: 12,
        memoryGbAllocated: 24,
        dbReadReplicas: 2,
        dbPoolMax: 100,
        autoScaleMaxInstances: 10,
        baseLatencyMs: 19,
        activeConnections: 37,
        cpuUtilizationPct: 29,
        memoryUtilizationPct: 41,
      },
      {
        id: 'reg_tyo',
        code: 'ap-northeast-tyo',
        city: 'Tokyo (AP Northeast)',
        providerZone: 'APAC North',
        enabled: true,
        vcpuAllocated: 8,
        memoryGbAllocated: 16,
        dbReadReplicas: 1,
        dbPoolMax: 80,
        autoScaleMaxInstances: 8,
        baseLatencyMs: 22,
        activeConnections: 24,
        cpuUtilizationPct: 26,
        memoryUtilizationPct: 38,
      },
      {
        id: 'reg_sin',
        code: 'ap-southeast-sin',
        city: 'Singapore (AP Southeast)',
        providerZone: 'APAC South',
        enabled: false,
        vcpuAllocated: 4,
        memoryGbAllocated: 8,
        dbReadReplicas: 1,
        dbPoolMax: 60,
        autoScaleMaxInstances: 6,
        baseLatencyMs: 28,
        activeConnections: 0,
        cpuUtilizationPct: 4,
        memoryUtilizationPct: 12,
      },
      {
        id: 'reg_sjc',
        code: 'us-west-sjc',
        city: 'Oregon / San Jose (US West)',
        providerZone: 'US-West Edge',
        enabled: true,
        vcpuAllocated: 8,
        memoryGbAllocated: 16,
        dbReadReplicas: 1,
        dbPoolMax: 80,
        autoScaleMaxInstances: 8,
        baseLatencyMs: 17,
        activeConnections: 19,
        cpuUtilizationPct: 21,
        memoryUtilizationPct: 33,
      },
      {
        id: 'reg_gru',
        code: 'sa-east-gru',
        city: 'Sao Paulo (LATAM South)',
        providerZone: 'LATAM South',
        enabled: false,
        vcpuAllocated: 4,
        memoryGbAllocated: 8,
        dbReadReplicas: 0,
        dbPoolMax: 40,
        autoScaleMaxInstances: 4,
        baseLatencyMs: 44,
        activeConnections: 0,
        cpuUtilizationPct: 3,
        memoryUtilizationPct: 10,
      },
    ],
    trafficBuckets: buildInitialTrafficBuckets(),
    auditLogs: [
      {
        id: 'aud_1',
        actorEmail: 'system@darkred-terminal.dev',
        actorRole: 'owner',
        action: 'CLUSTER_BOOTSTRAP',
        target: 'My Workspace initialized across us-east-iad, eu-central-fra, ap-northeast-tyo',
        ip: '127.0.0.1',
        timestamp: sixHoursAgo,
      },
    ],
  };
}

let cachedState: DatabaseState | null = null;

/**
 * Normalizes legacy DB records on disk so upgraded fields (workspaces, projectGroups, serviceId, etc.)
 * are always populated cleanly.
 */
function migrateDbShape(state: DatabaseState): DatabaseState {
  if (!Array.isArray(state.workspaces) || state.workspaces.length === 0) {
    state.workspaces = [
      {
        id: 'ws_default',
        name: 'My Workspace',
        slug: 'my-workspace',
        plan: 'Unlimited',
        createdAt: new Date().toISOString(),
        createdBy: 'system',
      },
    ];
  }
  if (!Array.isArray(state.projectGroups)) {
    state.projectGroups = [];
  }
  const defaultWsId = state.workspaces[0].id;
  for (const p of state.projects) {
    if (!p.workspaceId) p.workspaceId = defaultWsId;
    if (p.projectGroupId === undefined) p.projectGroupId = null;
    if (!p.serviceType) p.serviceType = 'web_service';
    if (!p.serviceId) p.serviceId = `srv-${crypto.randomBytes(10).toString('hex')}`;
    if (!p.runtime) p.runtime = 'Node';
    if (!p.plan) p.plan = 'Unlimited';
    if (p.rootDirectory === undefined) p.rootDirectory = '';
    if (!p.buildCommand) p.buildCommand = 'npm install --legacy-peer-deps && npm run build';
    if (!p.startCommand) p.startCommand = 'npm start';
    if (!p.healthCheckPath) p.healthCheckPath = '/api/health';
    if (p.autoDeploy === undefined) p.autoDeploy = true;
    if (!p.primaryUrl) p.primaryUrl = `https://${p.slug}.darkred.com`;
  }
  for (const d of state.deployments) {
    const matched = state.projects.find((p) => p.id === d.projectId);
    if (!d.workspaceId) d.workspaceId = defaultWsId;
    if (!d.serviceId) {
      d.serviceId = matched?.serviceId || `srv-${crypto.randomBytes(8).toString('hex')}`;
    }
    if (!d.serviceType) d.serviceType = 'web_service';
    if (!d.triggerType) {
      d.triggerType = d.source === 'mobile_upload' ? 'Upload Deploy' : 'Auto-Deploy';
    }
    if (!d.runtime) d.runtime = 'Node';
    if (!d.buildCommand) d.buildCommand = 'npm install --legacy-peer-deps && npm run build';
    if (!d.startCommand) d.startCommand = 'npm start';
    if (!d.primaryUrl) {
      const fallbackSlug = matched?.slug || d.projectName.toLowerCase().replace(/[^a-z0-9-]+/g, '-');
      d.primaryUrl = `https://${fallbackSlug}.darkred.com`;
    }
  }
  // Apply one-time Unlimited + No Expired upgrade across existing persisted records
  if (!state.unlimitedUpgraded) {
    for (const ws of state.workspaces) {
      ws.plan = 'Unlimited';
    }
    for (const p of state.projects) {
      p.plan = 'Unlimited';
      p.autoSsl = true;
    }
    for (const dom of state.domains) {
      if (dom.sslStatus === 'active') {
        dom.expiresAt = null;
      }
    }
    state.unlimitedUpgraded = true;
  }
  return state;
}

function seedInitialPreviewArtifacts(): void {
  ensureDirs();
  const sampleHtml = (title: string, env: string, sha: string) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title} — Instant Build Preview</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #09090b; color: #f4f4f5; padding: 48px 24px; }
    .wrap { max-width: 760px; margin: 0 auto; border: 1px solid #27272a; background: #111114; border-radius: 12px; padding: 32px; }
    .kicker { font-family: ui-monospace, monospace; font-size: 12px; color: #ef4444; letter-spacing: 0.04em; }
    h1 { margin: 12px 0 8px; font-size: 28px; font-weight: 600; }
    p { color: #a1a1aa; line-height: 1.6; }
    .meta { margin-top: 24px; padding-top: 16px; border-top: 1px solid #27272a; font-family: ui-monospace, monospace; font-size: 12px; color: #71717a; display: flex; gap: 16px; flex-wrap: wrap; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="kicker">DARKRED TERMINAL · INSTANT BUILD PREVIEW</div>
    <h1>${title}</h1>
    <p>This edge preview bundle is active and served over TLS-hardened infrastructure with strict Content Security Policy enforcement.</p>
    <div class="meta">
      <span>Environment: ${env}</span>
      <span>Commit: ${sha}</span>
      <span>HTTP/2 + Brotli Active</span>
    </div>
  </div>
</body>
</html>`;

  const d1Dir = path.join(PREVIEWS_DIR, 'dep_01jfk8x9');
  if (!fs.existsSync(d1Dir)) {
    fs.mkdirSync(d1Dir, { recursive: true });
    fs.writeFileSync(
      path.join(d1Dir, 'index.html'),
      sampleHtml('crimson-edge-gateway', 'production', 'a4f92c1'),
      'utf8'
    );
  }
  const d2Dir = path.join(PREVIEWS_DIR, 'dep_01jfk4m2');
  if (!fs.existsSync(d2Dir)) {
    fs.mkdirSync(d2Dir, { recursive: true });
    fs.writeFileSync(
      path.join(d2Dir, 'index.html'),
      sampleHtml('sentinel-telemetry-api', 'staging', '9c18e04'),
      'utf8'
    );
  }
}

export function getDb(): DatabaseState {
  if (cachedState) return cachedState;
  ensureDirs();
  seedInitialPreviewArtifacts();
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as DatabaseState;
      const needsUpgradePersist = !parsed.unlimitedUpgraded;
      cachedState = migrateDbShape(parsed);
      if (needsUpgradePersist) {
        saveDb(cachedState);
      }
      return cachedState;
    } catch {
      // Fall back to fresh state if file is unreadable
    }
  }
  cachedState = createInitialState();
  saveDb(cachedState);
  return cachedState;
}

export function saveDb(state: DatabaseState): void {
  ensureDirs();
  cachedState = state;
  const tmpFile = `${DB_FILE}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

export function appendAuditLog(entry: Omit<AuditLogEntry, 'id' | 'timestamp'>): void {
  const db = getDb();
  db.auditLogs.unshift({
    id: `aud_${crypto.randomBytes(6).toString('hex')}`,
    timestamp: new Date().toISOString(),
    ...entry,
  });
  if (db.auditLogs.length > 200) {
    db.auditLogs = db.auditLogs.slice(0, 200);
  }
  saveDb(db);
}
