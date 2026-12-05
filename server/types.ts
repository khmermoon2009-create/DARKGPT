/**
 * Core domain types for DarkRed Terminal deployment platform.
 * Shared across server modules for strict type safety.
 */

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

export type LogLevel = 'info' | 'step' | 'warn' | 'error' | 'success';

export interface WorkspaceRecord {
  id: string;
  name: string;
  slug: string;
  plan: 'Free' | 'Team' | 'Enterprise' | 'Unlimited';
  createdAt: string;
  createdBy: string;
}

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatarUrl: string;
  passwordHash: string;
  totpEnabled: boolean;
  /** AES-256-GCM encrypted Base32 TOTP secret */
  totpSecretEncrypted: string | null;
  /** Pending secret awaiting verification before enabling 2FA */
  totpPendingSecretEncrypted: string | null;
  backupCodeHashes: string[];
  createdAt: string;
  lastActiveAt: string;
}

export interface GitIntegrationRecord {
  id: string;
  provider: 'github' | 'gitlab';
  accountLogin: string;
  accountName: string;
  avatarUrl: string;
  /** AES-256-GCM encrypted OAuth or Personal Access Token */
  accessTokenEncrypted: string;
  scopes: string[];
  connectedByUserId: string;
  connectedAt: string;
}

export interface ProjectEnvVar {
  id: string;
  key: string;
  /** AES-256-GCM encrypted secret value */
  valueEncrypted: string;
  environment: DeployEnvironment | 'all';
  updatedAt: string;
  updatedBy: string;
}

export interface ProjectGroupRecord {
  id: string;
  workspaceId: string;
  name: string;
  slug: string;
  description: string;
  environments: string[];
  createdAt: string;
  createdBy: string;
}

export interface ProjectRecord {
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
  envVars: ProjectEnvVar[];
  createdAt: string;
  updatedAt: string;
}

export interface DeploymentLogEntry {
  id: string;
  timestamp: string;
  stage: string;
  level: LogLevel;
  message: string;
}

export interface AutomatedTestSuiteResult {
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

export interface DeploymentRecord {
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
  testSuites: AutomatedTestSuiteResult[];
  createdAt: string;
  completedAt: string | null;
}

export interface CustomDomainRecord {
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

export interface IncidentRecord {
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

export interface RegionConfigRecord {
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

export interface AuditLogEntry {
  id: string;
  actorEmail: string;
  actorRole: UserRole;
  action: string;
  target: string;
  ip: string;
  timestamp: string;
}

export interface DatabaseState {
  unlimitedUpgraded?: boolean;
  workspaces: WorkspaceRecord[];
  projectGroups: ProjectGroupRecord[];
  users: UserRecord[];
  gitIntegrations: GitIntegrationRecord[];
  projects: ProjectRecord[];
  deployments: DeploymentRecord[];
  domains: CustomDomainRecord[];
  incidents: IncidentRecord[];
  regions: RegionConfigRecord[];
  trafficBuckets: TrafficBucket[];
  auditLogs: AuditLogEntry[];
}
