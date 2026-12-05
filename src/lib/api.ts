import type {
  AnalyticsResponse,
  AuditLogEntry,
  AuthUser,
  ComputePlan,
  CustomDomain,
  Deployment,
  DeploymentLogEntry,
  Incident,
  LiveMonitoringResponse,
  ManagedRuntimeSummary,
  OAuthConfigResponse,
  Project,
  ProjectGroup,
  RegionConfig,
  RemoteRepo,
  ServiceConfigPayload,
  ServiceRuntime,
  UserRole,
  Workspace,
} from '../types';

/**
 * In-memory Bearer token store (never persisted to localStorage/sessionStorage).
 */
let memoryBearerToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryBearerToken = token;
}

export function getAuthToken(): string | null {
  return memoryBearerToken;
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (memoryBearerToken) {
    headers.set('Authorization', `Bearer ${memoryBearerToken}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...options, headers });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  getBootstrapStatus: () =>
    request<{ initialized: boolean; requiresFirstRunSetup: boolean }>('/api/auth/bootstrap-status'),

  bootstrapOwner: (body: { name: string; email: string; password: string }) =>
    request<{ token: string; user: AuthUser }>('/api/auth/bootstrap', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  login: (body: { email: string; password: string }) =>
    request<{
      requiresTwoFactor: boolean;
      challengeToken?: string;
      token?: string;
      user?: AuthUser;
    }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  verifyLogin2FA: (body: { challengeToken: string; code: string }) =>
    request<{ token: string; user: AuthUser }>('/api/auth/login/2fa', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getMe: () => request<{ user: AuthUser }>('/api/auth/me'),

  enroll2FA: () =>
    request<{ secret: string; otpauthUri: string; qrDataUrl: string }>('/api/auth/2fa/enroll', {
      method: 'POST',
    }),

  verifyEnable2FA: (code: string) =>
    request<{ user: AuthUser; backupCodes: string[] }>('/api/auth/2fa/verify-enable', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),

  disable2FA: (password: string, code: string) =>
    request<{ user: AuthUser }>('/api/auth/2fa/disable', {
      method: 'POST',
      body: JSON.stringify({ password, code }),
    }),

  // Workspaces & Project Groups
  getWorkspaces: () => request<{ workspaces: Workspace[] }>('/api/workspaces'),
  createWorkspace: (body: { name: string; plan?: Workspace['plan'] }) =>
    request<{ workspace: Workspace }>('/api/workspaces', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateWorkspace: (id: string, body: { name?: string; plan?: Workspace['plan'] }) =>
    request<{ workspace: Workspace }>(`/api/workspaces/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteWorkspace: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/api/workspaces/${id}`, {
      method: 'DELETE',
    }),
  upgradeAllUnlimited: () =>
    request<{
      workspacesUpgraded: number;
      servicesUpgraded: number;
      domainsUpgraded: number;
      status: string;
    }>('/api/system/upgrade-unlimited', {
      method: 'POST',
    }),

  getProjectGroups: (workspaceId?: string) =>
    request<{ projectGroups: ProjectGroup[] }>(
      workspaceId ? `/api/project-groups?workspaceId=${encodeURIComponent(workspaceId)}` : '/api/project-groups'
    ),
  createProjectGroup: (body: {
    workspaceId: string;
    name: string;
    description?: string;
    environments?: string[];
  }) =>
    request<{ projectGroup: ProjectGroup }>('/api/project-groups', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  renameProjectGroup: (id: string, body: { name: string; description?: string }) =>
    request<{ projectGroup: ProjectGroup }>(`/api/project-groups/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteProjectGroup: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/api/project-groups/${id}`, { method: 'DELETE' }),

  // OAuth & Git Providers
  getOAuthConfig: () => request<OAuthConfigResponse>('/api/oauth/config'),
  getGitHubAuthUrl: () => request<{ url: string }>('/api/oauth/github/url'),
  getGitLabAuthUrl: () => request<{ url: string }>('/api/oauth/gitlab/url'),
  connectPAT: (provider: 'github' | 'gitlab', token: string) =>
    request<{ integration: OAuthConfigResponse['integrations'][number] }>('/api/integrations/pat', {
      method: 'POST',
      body: JSON.stringify({ provider, token }),
    }),
  deleteIntegration: (id: string) =>
    request<{ deleted: boolean }>(`/api/integrations/${id}`, { method: 'DELETE' }),
  getRepos: () => request<{ repos: RemoteRepo[] }>('/api/integrations/repos'),
  inspectRepo: (provider: 'github' | 'gitlab', repo: string) =>
    request<{
      repo: {
        fullName: string;
        defaultBranch: string;
        htmlUrl: string;
        description: string;
        latestCommitSha: string;
        latestCommitMessage: string;
        framework: string;
      };
    }>('/api/integrations/inspect-repo', {
      method: 'POST',
      body: JSON.stringify({ provider, repo }),
    }),

  // Services / Projects & Env Vars
  getProjects: () => request<{ projects: Project[] }>('/api/projects'),
  updateProjectService: (
    id: string,
    patch: {
      name?: string;
      projectGroupId?: string | null;
      plan?: ComputePlan;
      buildCommand?: string;
      startCommand?: string;
      rootDirectory?: string;
      healthCheckPath?: string;
      autoDeploy?: boolean;
      runtime?: ServiceRuntime;
    }
  ) =>
    request<{ project: Project }>(`/api/projects/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  deleteProject: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/api/projects/${id}`, {
      method: 'DELETE',
    }),
  redeployProject: (projectId: string) =>
    request<{ deployment: Deployment }>(`/api/projects/${projectId}/redeploy`, {
      method: 'POST',
    }),
  getRuntimes: () =>
    request<{ runtimes: ManagedRuntimeSummary[]; appBaseUrl: string }>('/api/runtimes'),
  upsertEnvVar: (
    projectId: string,
    body: { key: string; value: string; environment: 'production' | 'staging' | 'preview' | 'all' }
  ) =>
    request<{ ok: boolean }>(`/api/projects/${projectId}/env`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  revealEnvVar: (projectId: string, envId: string) =>
    request<{ value: string }>(`/api/projects/${projectId}/env/${envId}/reveal`, {
      method: 'POST',
    }),
  deleteEnvVar: (projectId: string, envId: string) =>
    request<{ deleted: boolean }>(`/api/projects/${projectId}/env/${envId}`, {
      method: 'DELETE',
    }),

  // Deployments
  getDeployments: () => request<{ deployments: Deployment[] }>('/api/deployments'),
  uploadDeploy: (formData: FormData) =>
    request<{ deployment: Deployment }>('/api/deployments/upload', {
      method: 'POST',
      body: formData,
    }),
  gitDeploy: (body: {
    projectName: string;
    provider: 'github' | 'gitlab';
    repoFullName: string;
    repoUrl: string;
    branch: string;
    commitSha: string;
    commitMessage: string;
    framework: string;
    environment: 'production' | 'staging' | 'preview';
    regions: string[];
    serviceConfig?: ServiceConfigPayload;
  }) =>
    request<{ deployment: Deployment }>('/api/deployments/git', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  runDeploymentTests: (deployId: string) =>
    request<{ deployment: Deployment }>(`/api/deployments/${deployId}/test`, { method: 'POST' }),
  cancelDeployment: (deployId: string) =>
    request<{ deployment: Deployment }>(`/api/deployments/${deployId}/cancel`, { method: 'POST' }),
  rollbackDeployment: (deployId: string) =>
    request<{ deployment: Deployment }>(`/api/deployments/${deployId}/rollback`, {
      method: 'POST',
    }),

  // Domains & SSL
  getDomains: () => request<{ domains: CustomDomain[] }>('/api/domains'),
  addDomain: (body: {
    domain: string;
    projectId: string;
    environment: 'production' | 'staging' | 'preview';
  }) =>
    request<{ domain: CustomDomain }>('/api/domains', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  verifyDomain: (id: string, issueEdgeCert = false) =>
    request<{
      domain: CustomDomain;
      dnsLookup: { cnameMatch: boolean; txtMatch: boolean; resolvedRecords: string[] };
    }>(`/api/domains/${id}/verify`, {
      method: 'POST',
      body: JSON.stringify({ issueEdgeCert }),
    }),
  renewDomainSsl: (id: string) =>
    request<{ domain: CustomDomain }>(`/api/domains/${id}/ssl/renew`, { method: 'POST' }),
  toggleDomainHsts: (id: string, hstsEnabled: boolean) =>
    request<{ domain: CustomDomain }>(`/api/domains/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ hstsEnabled }),
    }),
  deleteDomain: (id: string) =>
    request<{ deleted: boolean }>(`/api/domains/${id}`, { method: 'DELETE' }),

  // Analytics, Monitoring, Regions, Incidents
  getAnalytics: () => request<AnalyticsResponse>('/api/analytics'),
  getLiveMonitoring: () => request<LiveMonitoringResponse>('/api/monitoring/live'),
  getRegions: () => request<{ regions: RegionConfig[] }>('/api/regions'),
  updateRegion: (id: string, patch: Partial<RegionConfig>) =>
    request<{ region: RegionConfig }>(`/api/regions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  getIncidents: () => request<{ incidents: Incident[] }>('/api/incidents'),
  createIncident: (body: {
    title: string;
    severity: Incident['severity'];
    projectId?: string;
    region: string;
    errorCode: string;
    stackTrace?: string;
  }) =>
    request<{ incident: Incident }>('/api/incidents', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateIncident: (id: string, patch: { status?: Incident['status']; assignedTo?: string }) =>
    request<{ incident: Incident }>(`/api/incidents/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  // Team & RBAC
  getTeam: () => request<{ members: AuthUser[]; auditLogs: AuditLogEntry[] }>('/api/team'),
  inviteMember: (body: { name: string; email: string; role: UserRole; tempPassword: string }) =>
    request<{ member: AuthUser }>('/api/team/invite', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateMemberRole: (id: string, role: UserRole) =>
    request<{ member: AuthUser }>(`/api/team/${id}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),

  // QR Handoff
  getQrCode: (text: string) =>
    request<{ qrDataUrl: string }>(`/api/utils/qr?text=${encodeURIComponent(text)}`),
};

/**
 * Streams real-time deployment logs over SSE using fetch() + ReadableStream
 * so the Authorization: Bearer header remains strictly in memory.
 */
export function streamDeploymentLogs(
  deployId: string,
  callbacks: {
    onInit?: (dep: Deployment) => void;
    onLog?: (entry: DeploymentLogEntry, status: Deployment['status']) => void;
    onStatus?: (dep: Deployment) => void;
    onError?: (err: Error) => void;
  }
): () => void {
  const controller = new AbortController();

  (async () => {
    try {
      const headers: Record<string, string> = {};
      if (memoryBearerToken) headers.Authorization = `Bearer ${memoryBearerToken}`;

      const res = await fetch(`/api/deployments/${deployId}/logs/stream`, {
        headers,
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        throw new Error(`Stream unavailable (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const chunks = buffer.split('\n\n');
        buffer = chunks.pop() || '';
        for (const chunk of chunks) {
          const line = chunk.trim();
          if (!line.startsWith('data:')) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;
          const msg = JSON.parse(jsonStr) as {
            type: string;
            deployment?: Deployment;
            entry?: DeploymentLogEntry;
            status?: Deployment['status'];
          };
          if (msg.type === 'init' && msg.deployment) {
            callbacks.onInit?.(msg.deployment);
          } else if (msg.type === 'log' && msg.entry && msg.status) {
            callbacks.onLog?.(msg.entry, msg.status);
          } else if (msg.type === 'status' && msg.deployment) {
            callbacks.onStatus?.(msg.deployment);
          }
        }
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        callbacks.onError?.(err instanceof Error ? err : new Error('Log stream interrupted'));
      }
    }
  })();

  return () => controller.abort();
}
