export type UserRole = 'owner' | 'admin' | 'developer' | 'viewer';

export type DeploySource = 'github' | 'gitlab' | 'mobile_upload';
export type DeployEnvironment = 'production' | 'staging' | 'preview';
export type ServiceType =
  | 'web_service'
  | 'static_site'
  | 'private_service'
  | 'background_worker';
export type ServiceRuntime = 'Node' | 'Python 3' | 'Go' | 'Rust' | 'Docker' | 'Static';
export type ComputePlan = 'Free' | 'Starter' | 'Standard' | 'Pro' | 'Unlimited';

export type DeploymentStatus =
  | 'queued'
  | 'building'
  | 'testing'
  | 'propagating'
  | 'ready'
  | 'failed'
  | 'cancelled';

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  plan: 'Free' | 'Team' | 'Enterprise' | 'Unlimited';
  createdAt: string;
  createdBy: string;
}

export interface ProjectGroup {
  id: string;
  workspaceId: string;
  name: string;
  slug: string;
  description: string;
  environments: string[];
  createdAt: string;
  createdBy: string;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatarUrl: string;
  totpEnabled: boolean;
  createdAt: string;
  lastActiveAt: string;
}

export interface GitIntegration {
  id: string;
  provider: 'github' | 'gitlab';
  accountLogin: string;
  accountName: string;
  avatarUrl: string;
  scopes: string[];
  connectedAt: string;
}

export interface OAuthConfigResponse {
  githubConfigured: boolean;
  gitlabConfigured: boolean;
  githubCallbackUrl: string;
  gitlabCallbackUrl: string;
  integrations: GitIntegration[];
}

export interface RemoteRepo {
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

export interface ProjectEnvVarSummary {
  id: string;
  key: string;
  maskedValue: string;
  environment: DeployEnvironment | 'all';
  updatedAt: string;
  updatedBy: string;
}

export interface Project {
  id: string;
  workspaceId: string;
  projectGroupId: string | null;
  serviceType: ServiceType;
  serviceId: string;
  name: string;
  slug: string;
  primaryUrl: string;
  framework: string;
  runtime: ServiceRuntime;
  plan: ComputePlan;
  source: DeploySource;
  repoFullName: string | null;
  repoUrl: string | null;
  defaultBranch: string;
  rootDirectory: string;
  buildCommand: string;
  startCommand: string;
  healthCheckPath: string;
  autoDeploy: boolean;
  regions: string[];
  autoSsl: boolean;
  envVars: ProjectEnvVarSummary[];
  createdAt: string;
  updatedAt: string;
}

export interface DeploymentLogEntry {
  id: string;
  timestamp: string;
  stage: string;
  level: 'info' | 'step' | 'warn' | 'error' | 'success';
  message: string;
}

export interface AutomatedTestSuite {
  suite: string;
  passed: number;
  failed: number;
  durationMs: number;
  checks: {
    name: string;
    status: 'passed' | 'failed';
    detail: string;
  }[];
}

export interface Deployment {
  id: string;
  workspaceId: string;
  projectId: string;
  projectName: string;
  serviceId: string;
  serviceType: ServiceType;
  environment: DeployEnvironment;
  source: DeploySource;
  branch: string;
  commitSha: string;
  commitMessage: string;
  triggerType: 'First Deploy' | 'Auto-Deploy' | 'Manual Deploy' | 'Upload Deploy' | 'Rollback';
  triggeredBy: string;
  status: DeploymentStatus;
  framework: string;
  runtime: ServiceRuntime;
  buildCommand: string;
  startCommand: string;
  primaryUrl: string;
  previewPath: string;
  fileCount: number;
  bundleSizeBytes: number;
  regions: string[];
  buildDurationMs: number;
  logs: DeploymentLogEntry[];
  testSuites: AutomatedTestSuite[];
  createdAt: string;
  completedAt: string | null;
}

export interface CustomDomain {
  id: string;
  domain: string;
  projectId: string;
  projectName: string;
  environment: DeployEnvironment;
  dnsTarget: string;
  verificationToken: string;
  dnsVerified: boolean;
  sslStatus: 'pending_dns' | 'issuing' | 'active' | 'renewal_scheduled' | 'error';
  sslIssuer: string;
  tlsVersion: string;
  hstsEnabled: boolean;
  expiresAt: string | null;
  lastCheckedAt: string;
  createdAt: string;
}

export interface Incident {
  id: string;
  title: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  status: 'open' | 'investigating' | 'resolved';
  projectId: string | null;
  projectName: string;
  region: string;
  errorCode: string;
  stackTrace: string;
  occurrences: number;
  assignedTo: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
}

export interface RegionConfig {
  id: string;
  code: string;
  city: string;
  providerZone: string;
  enabled: boolean;
  vcpuAllocated: number;
  memoryGbAllocated: number;
  dbReadReplicas: number;
  dbPoolMax: number;
  autoScaleMaxInstances: number;
  baseLatencyMs: number;
  activeConnections: number;
  cpuUtilizationPct: number;
  memoryUtilizationPct: number;
}

export interface TrafficBucket {
  timestamp: string;
  label: string;
  requests: number;
  errors: number;
  bandwidthKb: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  mobileUsers: number;
  desktopUsers: number;
  avgSessionSec: number;
  bounceRatePct: number;
}

export interface AnalyticsResponse {
  summary: {
    totalRequests: number;
    errorRatePct: number;
    totalBandwidthGb: number;
    avgP95Ms: number;
    mobileSharePct: number;
    desktopSharePct: number;
    avgSessionSec: number;
    avgBounceRate: number;
  };
  buckets: TrafficBucket[];
  topRoutes: {
    path: string;
    hits: number;
    avgLatencyMs: number;
    bouncePct: number;
  }[];
}

export interface LiveMonitoringResponse {
  server: {
    hostname: string;
    platform: string;
    nodeVersion: string;
    uptimeSec: number;
    cpuCores: number;
    loadAvg1m: number;
    systemMemUsedPct: number;
    processRssMb: number;
    heapUsedMb: number;
    eventLoopP99Ms: number;
  };
  regions: RegionConfig[];
  activeDeployments: number;
  openIncidents: number;
}

export interface AuditLogEntry {
  id: string;
  actorEmail: string;
  actorRole: UserRole;
  action: string;
  target: string;
  ip: string;
  timestamp: string;
}

export interface ServiceConfigPayload {
  workspaceId?: string;
  projectGroupId?: string | null;
  serviceType?: ServiceType;
  runtime?: ServiceRuntime;
  plan?: ComputePlan;
  rootDirectory?: string;
  buildCommand?: string;
  startCommand?: string;
  healthCheckPath?: string;
  autoDeploy?: boolean;
  inlineEnvVars?: Array<{ key: string; value: string }>;
}

export interface ManagedRuntimeSummary {
  slug: string;
  deployId: string;
  projectId: string;
  port: number;
  pid: number | null;
  entryFile: string | null;
  hasDistBundle: boolean;
  status: 'starting' | 'running' | 'static_only' | 'stopped' | 'error';
  startedAt: string;
  lastError: string | null;
}
