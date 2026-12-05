import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Cpu,
  ExternalLink,
  Eye,
  EyeOff,
  FolderKanban,
  Globe,
  Infinity as InfinityIcon,
  Key,
  Layers,
  Lock,
  Pencil,
  Plus,
  Search,
  Terminal,
  Trash2,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import type {
  AuthUser,
  CustomDomain,
  DeployEnvironment,
  Deployment,
  Incident,
  ManagedRuntimeSummary,
  Project,
  ProjectGroup,
  ServiceType,
  Workspace,
} from '../types';
import { ServiceDetailView } from './ServiceDetailView';
import { ConfirmDeleteModal, RenameResourceModal } from './WorkspaceProjectModals';

interface OverviewDeployViewProps {
  user: AuthUser;
  workspaces: Workspace[];
  activeWorkspace: Workspace | null;
  projectGroups: ProjectGroup[];
  projects: Project[];
  deployments: Deployment[];
  domains: CustomDomain[];
  incidents: Incident[];
  runtimes: ManagedRuntimeSummary[];
  appBaseUrl: string;
  onSelectWorkspace: (workspaceId: string) => void;
  onOpenCreateWorkspace: () => void;
  onRequestRenameWorkspace: (ws: Workspace) => void;
  onRequestDeleteWorkspace: (ws: Workspace) => void;
  onOpenDeployModal: (
    tab: 'mobile_upload' | 'github' | 'gitlab',
    serviceType?: ServiceType,
    serviceName?: string
  ) => void;
  onOpenCreateProjectGroup: () => void;
  onSelectDeployment: (dep: Deployment) => void;
  onDeploymentCreated: (dep: Deployment) => void;
  onRefresh: () => void;
}

/**
 * Primary Workspace Dashboard:
 * - Service Type Launcher cards (Static Sites, Web Services, Private Services, Background Workers)
 * - Workspace Projects grid with dashed "+ Create new project" card
 * - Services & Deployments feed (clicking a service opens Web Service Detail View)
 * - Encrypted Environment Variables manager
 */
export const OverviewDeployView: React.FC<OverviewDeployViewProps> = ({
  user,
  workspaces,
  activeWorkspace,
  projectGroups,
  projects,
  deployments,
  domains,
  incidents,
  runtimes,
  appBaseUrl,
  onSelectWorkspace,
  onOpenCreateWorkspace,
  onRequestRenameWorkspace,
  onRequestDeleteWorkspace,
  onOpenDeployModal,
  onOpenCreateProjectGroup,
  onSelectDeployment,
  onDeploymentCreated,
  onRefresh,
}) => {
  const [selectedServiceId, setSelectedServiceId] = useState<string | null>(null);
  const [selectedGroupFilter, setSelectedGroupFilter] = useState<string>('all');
  const [envFilter, setEnvFilter] = useState<'all' | DeployEnvironment>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProjectId, setSelectedProjectId] = useState<string>(projects[0]?.id || '');

  // Rename & Delete modal targets
  const [renameProjectGroupTarget, setRenameProjectGroupTarget] = useState<ProjectGroup | null>(null);
  const [deleteProjectGroupTarget, setDeleteProjectGroupTarget] = useState<ProjectGroup | null>(null);
  const [renameServiceTarget, setRenameServiceTarget] = useState<Project | null>(null);
  const [deleteServiceTarget, setDeleteServiceTarget] = useState<Project | null>(null);

  // Env var form state
  const [envKey, setEnvKey] = useState('');
  const [envVal, setEnvVal] = useState('');
  const [envScope, setEnvScope] = useState<'production' | 'staging' | 'preview' | 'all'>(
    'production'
  );
  const [revealedValues, setRevealedValues] = useState<Record<string, string>>({});
  const [envError, setEnvError] = useState<string | null>(null);
  const [savingEnv, setSavingEnv] = useState(false);
  const [upgradingAll, setUpgradingAll] = useState(false);
  const [upgradeNotice, setUpgradeNotice] = useState<string | null>(null);

  const wsProjects = activeWorkspace
    ? projects.filter((p) => p.workspaceId === activeWorkspace.id)
    : projects;
  const wsProjectGroups = activeWorkspace
    ? projectGroups.filter((pg) => pg.workspaceId === activeWorkspace.id)
    : projectGroups;
  const wsDeployments = activeWorkspace
    ? deployments.filter((d) => d.workspaceId === activeWorkspace.id)
    : deployments;

  const selectedService = wsProjects.find((p) => p.id === selectedServiceId) || null;
  if (selectedService) {
    const activeRuntime =
      runtimes.find(
        (r) => r.projectId === selectedService.id || r.slug === selectedService.slug
      ) || null;
    return (
      <ServiceDetailView
        service={selectedService}
        deployments={wsDeployments}
        projectGroups={wsProjectGroups}
        runtime={activeRuntime}
        appBaseUrl={appBaseUrl}
        onBack={() => setSelectedServiceId(null)}
        onSelectDeployment={onSelectDeployment}
        onDeploymentCreated={onDeploymentCreated}
        onRedeploy={() =>
          onOpenDeployModal(
            selectedService.source,
            selectedService.serviceType,
            selectedService.name
          )
        }
        onRefresh={onRefresh}
      />
    );
  }

  const activeEnvProject = wsProjects.find((p) => p.id === selectedProjectId) || wsProjects[0];

  const visibleServices = wsProjects.filter((p) => {
    if (selectedGroupFilter !== 'all' && p.projectGroupId !== selectedGroupFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        p.serviceId.toLowerCase().includes(q) ||
        (p.repoFullName || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredDeployments = wsDeployments.filter((d) => {
    if (envFilter !== 'all' && d.environment !== envFilter) return false;
    if (
      selectedGroupFilter !== 'all' &&
      !wsProjects.some((p) => p.id === d.projectId && p.projectGroupId === selectedGroupFilter)
    ) {
      return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        d.projectName.toLowerCase().includes(q) ||
        d.commitMessage.toLowerCase().includes(q) ||
        d.branch.toLowerCase().includes(q) ||
        d.id.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const readyCount = wsDeployments.filter((d) => d.status === 'ready').length;
  const activeSslCount = domains.filter((d) => d.sslStatus === 'active').length;
  const openIncidentCount = incidents.filter((i) => i.status !== 'resolved').length;

  const handleSaveEnv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEnvProject) return;
    setEnvError(null);
    setSavingEnv(true);
    try {
      await api.upsertEnvVar(activeEnvProject.id, {
        key: envKey.trim().toUpperCase(),
        value: envVal,
        environment: envScope,
      });
      setEnvKey('');
      setEnvVal('');
      onRefresh();
    } catch (err) {
      setEnvError(err instanceof Error ? err.message : 'Failed to store secret');
    } finally {
      setSavingEnv(false);
    }
  };

  const handleRevealEnv = async (projectId: string, envId: string) => {
    if (revealedValues[envId]) {
      setRevealedValues((prev) => {
        const next = { ...prev };
        delete next[envId];
        return next;
      });
      return;
    }
    try {
      const res = await api.revealEnvVar(projectId, envId);
      setRevealedValues((prev) => ({ ...prev, [envId]: res.value }));
    } catch (err) {
      setEnvError(err instanceof Error ? err.message : 'Reveal requires Admin or Owner role');
    }
  };

  const handleDeleteEnv = async (projectId: string, envId: string) => {
    try {
      await api.deleteEnvVar(projectId, envId);
      onRefresh();
    } catch (err) {
      setEnvError(err instanceof Error ? err.message : 'Delete requires Admin or Owner role');
    }
  };

  const allUnlimited =
    workspaces.every((w) => w.plan === 'Unlimited') &&
    projects.every((p) => p.plan === 'Unlimited') &&
    domains.every((d) => d.sslStatus !== 'active' || d.expiresAt === null);

  const handleUpgradeAllUnlimited = async () => {
    setUpgradingAll(true);
    setUpgradeNotice(null);
    try {
      await api.upgradeAllUnlimited();
      setUpgradeNotice('All workspaces, services & TLS active on Unlimited · No Expired');
      onRefresh();
    } catch (err) {
      setUpgradeNotice(err instanceof Error ? err.message : 'Upgrade failed');
    } finally {
      setUpgradingAll(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Workspace Management Bar (Accessible on Mobile & Desktop) */}
      <section className="border border-zinc-800 bg-[#111114] rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <div className="flex items-center gap-2 text-xs font-mono text-zinc-400">
              <Layers className="w-4 h-4 text-[#EF4444] shrink-0" />
              <span className="uppercase tracking-wider">Workspace</span>
            </div>
            <select
              value={activeWorkspace?.id || ''}
              onChange={(e) => onSelectWorkspace(e.target.value)}
              aria-label="Active workspace"
              className="px-3 py-1.5 rounded-lg bg-[#09090B] border border-zinc-800 text-xs font-medium text-white focus:outline-none focus:border-[#DC2626]"
            >
              {workspaces.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {ws.name} ({ws.plan})
                </option>
              ))}
            </select>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-emerald-400">
              <InfinityIcon className="w-3.5 h-3.5" />
              <span>{allUnlimited ? 'Unlimited · No Expired Active' : 'Upgrade Available'}</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!allUnlimited && (
              <button
                type="button"
                disabled={upgradingAll}
                onClick={() => void handleUpgradeAllUnlimited()}
                className="px-3 py-1.5 rounded-lg border border-emerald-600/60 bg-emerald-950/30 hover:bg-emerald-900/40 text-emerald-300 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <InfinityIcon className="w-3.5 h-3.5" />
                <span>{upgradingAll ? 'Upgrading...' : 'Upgrade Unlimited · No Expired'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenCreateWorkspace}
              className="px-3 py-1.5 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Workspace</span>
            </button>
            {activeWorkspace && (
              <>
                <button
                  type="button"
                  onClick={() => onRequestRenameWorkspace(activeWorkspace)}
                  className="px-3 py-1.5 rounded-lg border border-zinc-700 hover:border-zinc-500 text-zinc-200 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Rename Workspace</span>
                </button>
                <button
                  type="button"
                  disabled={workspaces.length <= 1}
                  onClick={() => onRequestDeleteWorkspace(activeWorkspace)}
                  title={
                    workspaces.length <= 1
                      ? 'At least one workspace must remain active'
                      : 'Delete workspace'
                  }
                  className="px-3 py-1.5 rounded-lg border border-zinc-800 hover:border-red-500/60 text-red-400 hover:text-red-300 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </>
            )}
          </div>
        </div>
        {upgradeNotice && (
          <div className="text-xs text-emerald-400 font-mono">{upgradeNotice}</div>
        )}
      </section>

      {/* 4-Column Operational KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="border border-zinc-800 bg-[#111114] rounded-xl p-5">
          <div className="text-xs text-zinc-400">Workspace Services</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">
            {wsProjects.length}
            <span className="text-sm font-normal text-zinc-500"> · {readyCount} ready</span>
          </div>
          <div className="mt-1 text-xs text-zinc-500">
            {activeWorkspace?.name || 'My Workspace'} ({wsProjectGroups.length} projects)
          </div>
        </div>

        <div className="border border-zinc-800 bg-[#111114] rounded-xl p-5">
          <div className="text-xs text-zinc-400">Automated TLS / SSL</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">
            {activeSslCount}
            <span className="text-sm font-normal text-zinc-500"> / {domains.length}</span>
          </div>
          <div className="mt-1 text-xs text-emerald-400">TLS 1.3 + HSTS enforced</div>
        </div>

        <div className="border border-zinc-800 bg-[#111114] rounded-xl p-5">
          <div className="text-xs text-zinc-400">Account Security &amp; Session</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-white">
            {user.totpEnabled ? '2FA Active' : 'No Expired'}
          </div>
          <div className="mt-1 text-xs text-emerald-400">
            Role: <span className="capitalize">{user.role}</span> · Perpetual session
          </div>
        </div>

        <div className="border border-zinc-800 bg-[#111114] rounded-xl p-5">
          <div className="text-xs text-zinc-400">Open Incidents</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">
            {openIncidentCount}
          </div>
          <div className="mt-1 text-xs text-zinc-400">
            {openIncidentCount === 0 ? 'All edge PoPs nominal' : 'Active error tracking'}
          </div>
        </div>
      </div>

      {/* Create New Service Type Cards (Static Sites, Web Services, Private Services, Workers) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-[Outfit] text-base font-semibold text-white">
            Deploy New Service
          </h2>
          <span className="text-xs text-zinc-400">
            Connect GitHub, GitLab, or upload directly from your phone
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <button
            type="button"
            onClick={() => onOpenDeployModal('mobile_upload', 'static_site')}
            className="text-left border border-zinc-800 hover:border-[#DC2626] bg-[#111114] rounded-xl p-5 transition-colors cursor-pointer group flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center gap-2.5 text-white font-semibold text-sm">
                <Layers className="w-4 h-4 text-[#EF4444]" />
                <span>Static Sites</span>
              </div>
              <p className="mt-2 text-xs text-zinc-400 leading-relaxed">
                Static content served over a global CDN. Ideal for frontend SPAs and landing sites.
              </p>
            </div>
            <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-[#EF4444] group-hover:translate-x-0.5 transition-transform">
              <span>New Static Site</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => onOpenDeployModal('github', 'web_service')}
            className="text-left border border-zinc-800 hover:border-[#DC2626] bg-[#111114] rounded-xl p-5 transition-colors cursor-pointer group flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center gap-2.5 text-white font-semibold text-sm">
                <Globe className="w-4 h-4 text-[#EF4444]" />
                <span>Web Services</span>
              </div>
              <p className="mt-2 text-xs text-zinc-400 leading-relaxed">
                Dynamic web app. Ideal for full-stack apps, API servers, and mobile backends.
              </p>
            </div>
            <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-[#EF4444] group-hover:translate-x-0.5 transition-transform">
              <span>New Web Service</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => onOpenDeployModal('gitlab', 'private_service')}
            className="text-left border border-zinc-800 hover:border-[#DC2626] bg-[#111114] rounded-xl p-5 transition-colors cursor-pointer group flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center gap-2.5 text-white font-semibold text-sm">
                <Lock className="w-4 h-4 text-[#EF4444]" />
                <span>Private Services</span>
              </div>
              <p className="mt-2 text-xs text-zinc-400 leading-relaxed">
                Web app hosted on a private network, accessible only from your other services.
              </p>
            </div>
            <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-[#EF4444] group-hover:translate-x-0.5 transition-transform">
              <span>New Private Service</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => onOpenDeployModal('mobile_upload', 'background_worker')}
            className="text-left border border-zinc-800 hover:border-[#DC2626] bg-[#111114] rounded-xl p-5 transition-colors cursor-pointer group flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center gap-2.5 text-white font-semibold text-sm">
                <Cpu className="w-4 h-4 text-[#EF4444]" />
                <span>Background Workers</span>
              </div>
              <p className="mt-2 text-xs text-zinc-400 leading-relaxed">
                Long-lived services that process async tasks, usually from a job queue.
              </p>
            </div>
            <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-[#EF4444] group-hover:translate-x-0.5 transition-transform">
              <span>New Worker</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </div>
          </button>
        </div>
      </section>

      {/* Projects Section with Dashed "+ Create new project" */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-[Outfit] text-base font-semibold text-white">
            Projects in {activeWorkspace?.name || 'My Workspace'}
          </h2>
          {selectedGroupFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setSelectedGroupFilter('all')}
              className="text-xs text-[#EF4444] hover:underline cursor-pointer"
            >
              Show all services
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {wsProjectGroups.map((pg) => {
            const count = wsProjects.filter((p) => p.projectGroupId === pg.id).length;
            const active = selectedGroupFilter === pg.id;
            return (
              <div
                key={pg.id}
                role="button"
                tabIndex={0}
                onClick={() =>
                  setSelectedGroupFilter((cur) => (cur === pg.id ? 'all' : pg.id))
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedGroupFilter((cur) => (cur === pg.id ? 'all' : pg.id));
                  }
                }}
                className={`text-left border rounded-xl p-5 transition-colors cursor-pointer ${
                  active
                    ? 'border-[#DC2626] bg-[#991B1B]/10'
                    : 'border-zinc-800 bg-[#111114] hover:border-zinc-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-white truncate">
                    <FolderKanban className="w-4 h-4 text-[#EF4444] shrink-0" />
                    <span className="truncate">{pg.name}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-xs font-mono text-zinc-400 tabular-nums mr-1">
                      {count} service{count === 1 ? '' : 's'}
                    </span>
                    <button
                      type="button"
                      aria-label={`Rename project ${pg.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setRenameProjectGroupTarget(pg);
                      }}
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete project ${pg.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleteProjectGroupTarget(pg);
                      }}
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-zinc-800 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <p className="mt-1.5 text-xs text-zinc-400 truncate">
                  {pg.description || 'Grouped environment resources'}
                </p>
                <div className="mt-3 text-[11px] font-mono text-zinc-500">
                  Environments: {pg.environments.join(' · ')}
                </div>
              </div>
            );
          })}

          <button
            type="button"
            onClick={onOpenCreateProjectGroup}
            className="border border-dashed border-zinc-700 hover:border-[#DC2626] bg-[#09090B] hover:bg-[#111114] rounded-xl p-5 flex items-center justify-center gap-2 text-sm font-medium text-[#EF4444] transition-colors cursor-pointer min-h-[112px]"
          >
            <Plus className="w-4 h-4" />
            <span>Create new project</span>
          </button>
        </div>
      </section>

      {/* Active Web Services Directory */}
      <section className="border border-zinc-800 bg-[#111114] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-[Outfit] text-base font-semibold text-white">
              Services & Live Deployments
            </h2>
            <p className="text-xs text-zinc-400">
              Click any Web Service to view Service ID, instance plan, deploy history, or open live SSE logs
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search service or commit..."
                className="pl-8 pr-3 py-1.5 text-xs bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-[#DC2626]"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#09090B] border border-zinc-800 rounded-lg">
              {(['all', 'production', 'staging', 'preview'] as const).map((env) => (
                <button
                  key={env}
                  type="button"
                  onClick={() => setEnvFilter(env)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize whitespace-nowrap cursor-pointer ${
                    envFilter === env
                      ? 'bg-zinc-800 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {env}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Services Quick List */}
        {visibleServices.length > 0 && (
          <div className="border-b border-zinc-800 bg-[#0D0D10] divide-y divide-zinc-800/70">
            {visibleServices.map((srv) => {
              const rt = runtimes.find((r) => r.projectId === srv.id || r.slug === srv.slug);
              const runtimeBadge =
                rt?.status === 'running'
                  ? `Live Node :${rt.port}`
                  : rt?.hasDistBundle
                  ? 'Built Static Dist'
                  : 'Static Host';
              return (
                <div
                  key={srv.id}
                  onClick={() => setSelectedServiceId(srv.id)}
                  className="px-5 py-3 flex flex-wrap items-center justify-between gap-4 hover:bg-zinc-900/50 cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Globe className="w-4 h-4 text-[#EF4444] shrink-0" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-white truncate">{srv.name}</span>
                        <span className="text-[11px] font-mono text-emerald-400 truncate">
                          /site/{srv.slug}/
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-zinc-400 truncate">
                        {srv.serviceId} · {srv.runtime} · {runtimeBadge} · {srv.plan}
                        {srv.plan === 'Unlimited' ? ' (No Expired)' : ''}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <a
                      href={`/site/${encodeURIComponent(srv.slug)}/`}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="px-2.5 py-1 rounded-lg border border-zinc-700 hover:border-zinc-500 text-xs font-mono text-zinc-200 hover:text-white flex items-center gap-1 whitespace-nowrap"
                    >
                      <ExternalLink className="w-3 h-3 text-[#EF4444]" />
                      <span>Open Chrome</span>
                    </a>
                    <button
                      type="button"
                      aria-label={`Rename web service ${srv.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setRenameServiceTarget(srv);
                      }}
                      className="p-1.5 rounded-lg border border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-600 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete web service ${srv.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleteServiceTarget(srv);
                      }}
                      className="p-1.5 rounded-lg border border-zinc-800 text-zinc-400 hover:text-red-400 hover:border-red-500/60 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-xs font-medium text-[#EF4444] flex items-center gap-1 whitespace-nowrap">
                      <span>Details</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Recent Deployments */}
        <div className="divide-y divide-zinc-800/80">
          {filteredDeployments.length === 0 ? (
            <div className="p-10 text-center text-xs text-zinc-500">
              No deployments in this workspace/filter yet. Click New Deployment to launch one.
            </div>
          ) : (
            filteredDeployments.map((dep) => (
              <div
                key={dep.id}
                className="px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-zinc-900/40 transition-colors"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2.5">
                    {dep.status === 'ready' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    ) : dep.status === 'failed' || dep.status === 'cancelled' ? (
                      <XCircle className="w-4 h-4 text-red-500 shrink-0" />
                    ) : (
                      <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedServiceId(dep.projectId)}
                      className="text-sm font-semibold text-white hover:text-[#EF4444] truncate cursor-pointer text-left"
                    >
                      {dep.projectName}
                    </button>
                    <span className="text-xs font-mono text-zinc-400 shrink-0">
                      {dep.environment} · {dep.triggerType}
                    </span>
                  </div>

                  <div className="text-xs text-zinc-400 truncate pl-6">{dep.commitMessage}</div>

                  <div className="text-[11px] font-mono text-zinc-500 pl-6 tabular-nums">
                    {dep.branch} · {dep.commitSha} · {dep.runtime} · {dep.regions.join(', ')} ·{' '}
                    {dep.buildDurationMs > 0
                      ? `${(dep.buildDurationMs / 1000).toFixed(2)}s`
                      : dep.status === 'cancelled'
                      ? 'Cancelled'
                      : 'Building'}
                  </div>
                </div>

                <div className="flex items-center gap-2 pl-6 lg:pl-0 shrink-0">
                  <button
                    type="button"
                    onClick={() => onSelectDeployment(dep)}
                    className="px-3 py-1.5 rounded-lg border border-zinc-700 hover:border-zinc-500 text-xs font-medium text-zinc-200 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Terminal className="w-3.5 h-3.5 text-[#EF4444]" />
                    <span>Inspect Logs</span>
                  </button>
                  {dep.status === 'ready' && (
                    <a
                      href={dep.previewPath}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Preview</span>
                    </a>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Encrypted Environment Variables */}
      {wsProjects.length > 0 && (
        <section className="border border-zinc-800 bg-[#111114] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-[Outfit] text-base font-semibold text-white">
                Service Environment Variables & Encrypted Secrets
              </h2>
              <p className="text-xs text-zinc-400">
                Variables are encrypted at rest with AES-256-GCM and scoped per environment
              </p>
            </div>
            <select
              value={activeEnvProject?.id || ''}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="px-3 py-1.5 text-xs font-mono bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-[#DC2626]"
            >
              {wsProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="p-5 space-y-5">
            <form onSubmit={handleSaveEnv} className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <input
                type="text"
                required
                value={envKey}
                onChange={(e) => setEnvKey(e.target.value.toUpperCase())}
                placeholder="API_SECRET_KEY"
                className="md:col-span-4 px-3 py-2 text-xs font-mono bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-[#DC2626]"
              />
              <input
                type="password"
                required
                value={envVal}
                onChange={(e) => setEnvVal(e.target.value)}
                placeholder="Secret value"
                className="md:col-span-4 px-3 py-2 text-xs font-mono bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-[#DC2626]"
              />
              <select
                value={envScope}
                onChange={(e) =>
                  setEnvScope(e.target.value as 'production' | 'staging' | 'preview' | 'all')
                }
                className="md:col-span-2 px-3 py-2 text-xs bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-[#DC2626]"
              >
                <option value="production">Production</option>
                <option value="staging">Staging</option>
                <option value="preview">Preview</option>
                <option value="all">All Envs</option>
              </select>
              <button
                type="submit"
                disabled={savingEnv}
                className="md:col-span-2 px-3 py-2 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-white text-xs font-medium flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Encrypt & Save</span>
              </button>
            </form>

            {envError && (
              <div className="p-3 rounded-lg bg-[#991B1B]/15 border border-[#DC2626]/40 text-xs text-red-300">
                {envError}
              </div>
            )}

            <div className="border border-zinc-800 rounded-lg divide-y divide-zinc-800/80 bg-[#09090B]">
              {!activeEnvProject || activeEnvProject.envVars.length === 0 ? (
                <div className="p-6 text-center text-xs text-zinc-500">
                  No encrypted environment variables configured for this service.
                </div>
              ) : (
                activeEnvProject.envVars.map((env) => (
                  <div
                    key={env.id}
                    className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Key className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                      <span className="font-mono font-medium text-zinc-100">{env.key}</span>
                      <span className="font-mono text-zinc-500">· {env.environment}</span>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="font-mono text-zinc-300">
                        {revealedValues[env.id] || env.maskedValue}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRevealEnv(activeEnvProject.id, env.id)}
                        title="Reveal decrypted value (Admin/Owner)"
                        className="p-1.5 rounded text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
                      >
                        {revealedValues[env.id] ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteEnv(activeEnvProject.id, env.id)}
                        title="Delete secret"
                        className="p-1.5 rounded text-zinc-400 hover:text-red-400 hover:bg-zinc-800 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      )}

      {/* Rename Project Modal */}
      <RenameResourceModal
        open={Boolean(renameProjectGroupTarget)}
        title="Rename Project"
        label="Project Name"
        initialValue={renameProjectGroupTarget?.name || ''}
        placeholder="e.g. Commerce Backend"
        onClose={() => setRenameProjectGroupTarget(null)}
        onConfirm={async (newName) => {
          if (!renameProjectGroupTarget) return;
          await api.renameProjectGroup(renameProjectGroupTarget.id, { name: newName });
          onRefresh();
        }}
      />

      {/* Delete Project Confirmation Modal */}
      <ConfirmDeleteModal
        open={Boolean(deleteProjectGroupTarget)}
        title="Delete Project"
        itemName={deleteProjectGroupTarget?.name || ''}
        description="Deleting this project removes the project grouping. Web services inside it remain active as unassigned services unless deleted individually."
        confirmLabel="Delete Project"
        onClose={() => setDeleteProjectGroupTarget(null)}
        onConfirm={async () => {
          if (!deleteProjectGroupTarget) return;
          const deletedId = deleteProjectGroupTarget.id;
          await api.deleteProjectGroup(deletedId);
          if (selectedGroupFilter === deletedId) setSelectedGroupFilter('all');
          onRefresh();
        }}
      />

      {/* Rename Web Service Modal */}
      <RenameResourceModal
        open={Boolean(renameServiceTarget)}
        title="Rename Web Service"
        label="Web Service Name"
        initialValue={renameServiceTarget?.name || ''}
        placeholder="e.g. store-web-app"
        helperText="Renaming updates the live /site/<slug>/ Chrome hosting route and restarts the managed runtime if active."
        onClose={() => setRenameServiceTarget(null)}
        onConfirm={async (newName) => {
          if (!renameServiceTarget) return;
          await api.updateProjectService(renameServiceTarget.id, { name: newName });
          onRefresh();
        }}
      />

      {/* Delete Web Service Confirmation Modal */}
      <ConfirmDeleteModal
        open={Boolean(deleteServiceTarget)}
        title="Delete Web Service"
        itemName={deleteServiceTarget?.name || ''}
        description="Deleting this web service stops its running Node server, removes its sandbox files, and deletes all deployment history and custom domain bindings."
        confirmLabel="Delete Web Service"
        onClose={() => setDeleteServiceTarget(null)}
        onConfirm={async () => {
          if (!deleteServiceTarget) return;
          const deletedId = deleteServiceTarget.id;
          await api.deleteProject(deletedId);
          if (selectedServiceId === deletedId) setSelectedServiceId(null);
          onRefresh();
        }}
      />
    </div>
  );
};
