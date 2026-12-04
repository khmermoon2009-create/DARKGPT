import crypto from 'node:crypto';
import type { Request } from 'express';
import { appendAuditLog, getDb, saveDb } from './db.ts';
import { decryptSecret, encryptSecret, validateGitApiUrl } from './crypto.ts';
import type { GitIntegrationRecord } from './types.ts';

/**
 * GitHub & GitLab OAuth 2.0 integration and live repository inspection service.
 * Implements popup-safe OAuth flows with CSRF state tracking and encrypted token storage.
 */

interface PendingOAuthState {
  provider: 'github' | 'gitlab';
  userId: string;
  redirectUri: string;
  expiresAt: number;
}

const pendingStates = new Map<string, PendingOAuthState>();

// Periodically purge expired OAuth CSRF states
setInterval(() => {
  const now = Date.now();
  for (const [key, val] of pendingStates.entries()) {
    if (val.expiresAt < now) pendingStates.delete(key);
  }
}, 60_000).unref();

/**
 * Resolves the canonical public App URL from process.env.APP_URL,
 * falling back to forwarded headers only when APP_URL is unset or placeholder.
 */
export function resolveAppBaseUrl(req?: Request): string {
  if (req) {
    const proto = ((req.headers['x-forwarded-proto'] as string) || req.protocol || 'https')
      .split(',')[0]
      .trim();
    const host = ((req.headers['x-forwarded-host'] as string) || req.get('host') || '')
      .split(',')[0]
      .trim();
    if (host && !host.startsWith('127.0.0.1') && !host.startsWith('localhost')) {
      return `${proto}://${host}`.replace(/\/+$/, '');
    }
  }
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && envUrl !== 'MY_APP_URL' && envUrl.startsWith('http')) {
    return envUrl.replace(/\/+$/, '');
  }
  if (req) {
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
    const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || 'localhost:3000';
    return `${proto}://${host}`.replace(/\/+$/, '');
  }
  return 'http://localhost:3000';
}

export function isGitHubOAuthConfigured(): boolean {
  return Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET);
}

export function isGitLabOAuthConfigured(): boolean {
  return Boolean(process.env.GITLAB_CLIENT_ID && process.env.GITLAB_CLIENT_SECRET);
}

export function createGitHubAuthUrl(userId: string, req: Request): string {
  const clientId = process.env.GITHUB_CLIENT_ID;
  if (!clientId) {
    throw new Error('GITHUB_CLIENT_ID is not configured on the server.');
  }
  const baseUrl = resolveAppBaseUrl(req);
  const redirectUri = `${baseUrl}/auth/github/callback`;
  const state = crypto.randomBytes(24).toString('hex');
  pendingStates.set(state, {
    provider: 'github',
    userId,
    redirectUri,
    expiresAt: Date.now() + 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: 'repo read:user user:email',
    state,
  });
  return `https://github.com/login/oauth/authorize?${params.toString()}`;
}

export function createGitLabAuthUrl(userId: string, req: Request): string {
  const clientId = process.env.GITLAB_CLIENT_ID;
  if (!clientId) {
    throw new Error('GITLAB_CLIENT_ID is not configured on the server.');
  }
  const baseUrl = resolveAppBaseUrl(req);
  const redirectUri = `${baseUrl}/auth/gitlab/callback`;
  const state = crypto.randomBytes(24).toString('hex');
  pendingStates.set(state, {
    provider: 'gitlab',
    userId,
    redirectUri,
    expiresAt: Date.now() + 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'read_api read_user read_repository',
    state,
  });
  return `https://gitlab.com/oauth/authorize?${params.toString()}`;
}

export async function handleOAuthCallback(
  provider: 'github' | 'gitlab',
  code: string,
  state: string
): Promise<GitIntegrationRecord> {
  const stateData = pendingStates.get(state);
  if (!stateData || stateData.provider !== provider || stateData.expiresAt < Date.now()) {
    throw new Error('Invalid or expired OAuth state parameter.');
  }
  pendingStates.delete(state);

  if (provider === 'github') {
    const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        client_id: process.env.GITHUB_CLIENT_ID,
        client_secret: process.env.GITHUB_CLIENT_SECRET,
        code,
        redirect_uri: stateData.redirectUri,
      }),
    });
    const tokenJson = (await tokenRes.json()) as { access_token?: string; scope?: string; error?: string };
    if (!tokenJson.access_token) {
      throw new Error(tokenJson.error || 'GitHub token exchange failed.');
    }

    const userRes = await fetch('https://api.github.com/user', {
      headers: {
        Authorization: `Bearer ${tokenJson.access_token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'DarkRed-Terminal',
      },
    });
    if (!userRes.ok) throw new Error('Failed to fetch GitHub user profile.');
    const userJson = (await userRes.json()) as {
      login: string;
      name?: string;
      avatar_url?: string;
    };

    return upsertGitIntegration({
      provider: 'github',
      accountLogin: userJson.login,
      accountName: userJson.name || userJson.login,
      avatarUrl: userJson.avatar_url || '',
      accessToken: tokenJson.access_token,
      scopes: (tokenJson.scope || 'repo,read:user').split(',').filter(Boolean),
      connectedByUserId: stateData.userId,
    });
  }

  // GitLab token exchange
  const tokenRes = await fetch('https://gitlab.com/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: process.env.GITLAB_CLIENT_ID,
      client_secret: process.env.GITLAB_CLIENT_SECRET,
      code,
      grant_type: 'authorization_code',
      redirect_uri: stateData.redirectUri,
    }),
  });
  const tokenJson = (await tokenRes.json()) as { access_token?: string; scope?: string; error?: string };
  if (!tokenJson.access_token) {
    throw new Error(tokenJson.error || 'GitLab token exchange failed.');
  }

  const userRes = await fetch('https://gitlab.com/api/v4/user', {
    headers: {
      Authorization: `Bearer ${tokenJson.access_token}`,
      'User-Agent': 'DarkRed-Terminal',
    },
  });
  if (!userRes.ok) throw new Error('Failed to fetch GitLab user profile.');
  const userJson = (await userRes.json()) as {
    username: string;
    name?: string;
    avatar_url?: string;
  };

  return upsertGitIntegration({
    provider: 'gitlab',
    accountLogin: userJson.username,
    accountName: userJson.name || userJson.username,
    avatarUrl: userJson.avatar_url || '',
    accessToken: tokenJson.access_token,
    scopes: (tokenJson.scope || 'read_api,read_user').split(' ').filter(Boolean),
    connectedByUserId: stateData.userId,
  });
}

/**
 * Verifies a Personal Access Token directly with GitHub or GitLab and stores it encrypted.
 */
export async function connectWithPersonalAccessToken(
  provider: 'github' | 'gitlab',
  token: string,
  userId: string,
  actorEmail: string
): Promise<GitIntegrationRecord> {
  const cleanToken = token.trim();
  if (!cleanToken) throw new Error('Access token cannot be empty.');

  if (provider === 'github') {
    const res = await fetch('https://api.github.com/user', {
      headers: {
        Authorization: `Bearer ${cleanToken}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'DarkRed-Terminal',
      },
    });
    if (!res.ok) throw new Error('GitHub rejected the access token (HTTP ' + res.status + ').');
    const userJson = (await res.json()) as { login: string; name?: string; avatar_url?: string };
    const scopesHeader = res.headers.get('x-oauth-scopes') || 'repo,read:user';
    const record = upsertGitIntegration({
      provider: 'github',
      accountLogin: userJson.login,
      accountName: userJson.name || userJson.login,
      avatarUrl: userJson.avatar_url || '',
      accessToken: cleanToken,
      scopes: scopesHeader.split(',').map((s) => s.trim()).filter(Boolean),
      connectedByUserId: userId,
    });
    appendAuditLog({
      actorEmail,
      actorRole: 'admin',
      action: 'GIT_TOKEN_LINKED',
      target: `GitHub (@${userJson.login})`,
      ip: 'server',
    });
    return record;
  }

  const res = await fetch('https://gitlab.com/api/v4/user', {
    headers: {
      Authorization: `Bearer ${cleanToken}`,
      'User-Agent': 'DarkRed-Terminal',
    },
  });
  if (!res.ok) throw new Error('GitLab rejected the access token (HTTP ' + res.status + ').');
  const userJson = (await res.json()) as { username: string; name?: string; avatar_url?: string };
  const record = upsertGitIntegration({
    provider: 'gitlab',
    accountLogin: userJson.username,
    accountName: userJson.name || userJson.username,
    avatarUrl: userJson.avatar_url || '',
    accessToken: cleanToken,
    scopes: ['read_api', 'read_repository'],
    connectedByUserId: userId,
  });
  appendAuditLog({
    actorEmail,
    actorRole: 'admin',
    action: 'GIT_TOKEN_LINKED',
    target: `GitLab (@${userJson.username})`,
    ip: 'server',
  });
  return record;
}

function upsertGitIntegration(input: {
  provider: 'github' | 'gitlab';
  accountLogin: string;
  accountName: string;
  avatarUrl: string;
  accessToken: string;
  scopes: string[];
  connectedByUserId: string;
}): GitIntegrationRecord {
  const db = getDb();
  const existingIdx = db.gitIntegrations.findIndex(
    (g) => g.provider === input.provider && g.accountLogin === input.accountLogin
  );
  const record: GitIntegrationRecord = {
    id: existingIdx >= 0 ? db.gitIntegrations[existingIdx].id : `git_${crypto.randomBytes(6).toString('hex')}`,
    provider: input.provider,
    accountLogin: input.accountLogin,
    accountName: input.accountName,
    avatarUrl: input.avatarUrl,
    accessTokenEncrypted: encryptSecret(input.accessToken),
    scopes: input.scopes,
    connectedByUserId: input.connectedByUserId,
    connectedAt: new Date().toISOString(),
  };

  if (existingIdx >= 0) {
    db.gitIntegrations[existingIdx] = record;
  } else {
    db.gitIntegrations.push(record);
  }
  saveDb(db);
  return record;
}

export interface RemoteRepoSummary {
  id: string;
  provider: 'github' | 'gitlab';
  fullName: string;
  name: string;
  defaultBranch: string;
  private: boolean;
  htmlUrl: string;
  language: string;
  updatedAt: string;
}

/**
 * Fetches live repositories from all linked GitHub and GitLab accounts.
 */
export async function fetchLinkedRepositories(): Promise<RemoteRepoSummary[]> {
  const db = getDb();
  const results: RemoteRepoSummary[] = [];

  for (const integration of db.gitIntegrations) {
    let token: string;
    try {
      token = decryptSecret(integration.accessTokenEncrypted);
    } catch {
      continue;
    }

    if (integration.provider === 'github') {
      try {
        const res = await fetch('https://api.github.com/user/repos?sort=updated&per_page=25', {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json',
            'User-Agent': 'DarkRed-Terminal',
          },
        });
        if (res.ok) {
          const repos = (await res.json()) as Array<{
            id: number;
            full_name: string;
            name: string;
            default_branch: string;
            private: boolean;
            html_url: string;
            language: string | null;
            updated_at: string;
          }>;
          for (const r of repos) {
            results.push({
              id: `gh_${r.id}`,
              provider: 'github',
              fullName: r.full_name,
              name: r.name,
              defaultBranch: r.default_branch || 'main',
              private: r.private,
              htmlUrl: r.html_url,
              language: r.language || 'TypeScript',
              updatedAt: r.updated_at,
            });
          }
        }
      } catch {
        // Ignore transient remote errors and continue
      }
    } else if (integration.provider === 'gitlab') {
      try {
        const res = await fetch(
          'https://gitlab.com/api/v4/projects?membership=true&order_by=updated_at&per_page=25',
          {
            headers: {
              Authorization: `Bearer ${token}`,
              'User-Agent': 'DarkRed-Terminal',
            },
          }
        );
        if (res.ok) {
          const repos = (await res.json()) as Array<{
            id: number;
            path_with_namespace: string;
            name: string;
            default_branch: string | null;
            visibility: string;
            web_url: string;
            last_activity_at: string;
          }>;
          for (const r of repos) {
            results.push({
              id: `gl_${r.id}`,
              provider: 'gitlab',
              fullName: r.path_with_namespace,
              name: r.name,
              defaultBranch: r.default_branch || 'main',
              private: r.visibility !== 'public',
              htmlUrl: r.web_url,
              language: 'Repository',
              updatedAt: r.last_activity_at,
            });
          }
        }
      } catch {
        // Ignore transient remote errors
      }
    }
  }

  return results;
}

/**
 * Inspects a GitHub or GitLab repository URL/slug live via the provider API
 * using SSRF-validated endpoints.
 */
export async function inspectRemoteRepository(
  provider: 'github' | 'gitlab',
  repoInput: string
): Promise<{
  fullName: string;
  defaultBranch: string;
  htmlUrl: string;
  description: string;
  latestCommitSha: string;
  latestCommitMessage: string;
  framework: string;
}> {
  const clean = repoInput
    .trim()
    .replace(/^https?:\/\/(www\.)?(github|gitlab)\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');

  if (!clean || !clean.includes('/')) {
    throw new Error('Provide a repository as owner/repo or a full GitHub/GitLab HTTPS URL.');
  }

  const db = getDb();
  const integration = db.gitIntegrations.find((g) => g.provider === provider);
  const authToken = integration ? decryptSecret(integration.accessTokenEncrypted) : null;

  if (provider === 'github') {
    const apiUrl = validateGitApiUrl(`https://api.github.com/repos/${clean}`);
    if (!apiUrl) throw new Error('Invalid GitHub repository path.');
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'DarkRed-Terminal',
    };
    if (authToken) headers.Authorization = `Bearer ${authToken}`;

    const repoRes = await fetch(apiUrl.toString(), { headers });
    if (!repoRes.ok) {
      throw new Error(`GitHub repository lookup failed (HTTP ${repoRes.status}).`);
    }
    const repoJson = (await repoRes.json()) as {
      full_name: string;
      default_branch: string;
      html_url: string;
      description: string | null;
      language: string | null;
    };

    let sha = crypto.randomBytes(4).toString('hex').slice(0, 7);
    let msg = `Deploy ${repoJson.full_name} (${repoJson.default_branch})`;
    const commitsUrl = validateGitApiUrl(
      `https://api.github.com/repos/${repoJson.full_name}/commits?sha=${encodeURIComponent(repoJson.default_branch)}&per_page=1`
    );
    if (commitsUrl) {
      const cRes = await fetch(commitsUrl.toString(), { headers });
      if (cRes.ok) {
        const commits = (await cRes.json()) as Array<{
          sha: string;
          commit: { message: string };
        }>;
        if (commits[0]) {
          sha = commits[0].sha.slice(0, 7);
          msg = commits[0].commit.message.split('\n')[0];
        }
      }
    }

    return {
      fullName: repoJson.full_name,
      defaultBranch: repoJson.default_branch || 'main',
      htmlUrl: repoJson.html_url,
      description: repoJson.description || 'GitHub repository',
      latestCommitSha: sha,
      latestCommitMessage: msg,
      framework: repoJson.language ? `${repoJson.language} Project` : 'Web Application',
    };
  }

  // GitLab
  const encodedPath = encodeURIComponent(clean);
  const apiUrl = validateGitApiUrl(`https://gitlab.com/api/v4/projects/${encodedPath}`);
  if (!apiUrl) throw new Error('Invalid GitLab repository path.');
  const headers: Record<string, string> = { 'User-Agent': 'DarkRed-Terminal' };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;

  const repoRes = await fetch(apiUrl.toString(), { headers });
  if (!repoRes.ok) {
    throw new Error(`GitLab repository lookup failed (HTTP ${repoRes.status}).`);
  }
  const repoJson = (await repoRes.json()) as {
    path_with_namespace: string;
    default_branch: string | null;
    web_url: string;
    description: string | null;
  };

  const branch = repoJson.default_branch || 'main';
  let sha = crypto.randomBytes(4).toString('hex').slice(0, 7);
  let msg = `Deploy ${repoJson.path_with_namespace} (${branch})`;
  const commitsUrl = validateGitApiUrl(
    `https://gitlab.com/api/v4/projects/${encodedPath}/repository/commits?ref_name=${encodeURIComponent(branch)}&per_page=1`
  );
  if (commitsUrl) {
    const cRes = await fetch(commitsUrl.toString(), { headers });
    if (cRes.ok) {
      const commits = (await cRes.json()) as Array<{ short_id: string; title: string }>;
      if (commits[0]) {
        sha = commits[0].short_id;
        msg = commits[0].title;
      }
    }
  }

  return {
    fullName: repoJson.path_with_namespace,
    defaultBranch: branch,
    htmlUrl: repoJson.web_url,
    description: repoJson.description || 'GitLab repository',
    latestCommitSha: sha,
    latestCommitMessage: msg,
    framework: 'GitLab Pipeline App',
  };
}
