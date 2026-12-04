import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BookOpen,
  Check,
  ChevronsUpDown,
  Globe,
  LogOut,
  Menu,
  Pencil,
  Plus,
  Rocket,
  Shield,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { api, setAuthToken } from './lib/api';
import type {
  AuditLogEntry,
  AuthUser,
  CustomDomain,
  Deployment,
  Incident,
  ManagedRuntimeSummary,
  OAuthConfigResponse,
  Project,
  ProjectGroup,
  RegionConfig,
  ServiceType,
  Workspace,
} from './types';
import { AuthGate } from './components/AuthGate';
import { DeployModal } from './components/DeployModal';
import { LiveLogDrawer } from './components/LiveLogDrawer';
import { OverviewDeployView } from './components/OverviewDeployView';
import { DomainsSslView } from './components/DomainsSslView';
import { AnalyticsMonitoringView } from './components/AnalyticsMonitoringView';
import { TeamSecurityView } from './components/TeamSecurityView';
import { DocsArchitectureView } from './components/DocsArchitectureView';
import {
  ConfirmDeleteModal,
  CreateProjectGroupModal,
  CreateWorkspaceModal,
  RenameResourceModal,
} from './components/WorkspaceProjectModals';

type NavSection =
  | 'deployments'
  | 'domains'
  | 'analytics'
  | 'infrastructure'
  | 'incidents'
  | 'security'
  | 'docs';

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'deployments', label: 'Workspace & Services', icon: Rocket },
  { id: 'domains', label: 'Domains & SSL', icon: Globe },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'infrastructure', label: 'Infrastructure', icon: Activity },
  { id: 'incidents', label: 'Incidents', icon: AlertTriangle },
  { id: 'security', label: 'Team & Security', icon: Shield },
  { id: 'docs', label: 'Documentation', icon: BookOpen },
];

export default function App() {
  const [checkingBootstrap, setCheckingBootstrap] = useState(true);
  const [requiresFirstRunSetup, setRequiresFirstRunSetup] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);

  const [activeSection, setActiveSection] = useState<NavSection>('deployments');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Workspaces & Project Groups
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>('ws_default');
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);
  const [createWorkspaceOpen, setCreateWorkspaceOpen] = useState(false);
  const [renameWorkspaceTarget, setRenameWorkspaceTarget] = useState<Workspace | null>(null);
  const [deleteWorkspaceTarget, setDeleteWorkspaceTarget] = useState<Workspace | null>(null);
  const [projectGroups, setProjectGroups] = useState<ProjectGroup[]>([]);
  const [createProjectGroupOpen, setCreateProjectGroupOpen] = useState(false);

  // Core workspace state
  const [projects, setProjects] = useState<Project[]>([]);
  const [deployments, setDeployments] = useState<Deployment[]>([]);
  const [domains, setDomains] = useState<CustomDomain[]>([]);
  const [regions, setRegions] = useState<RegionConfig[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [teamMembers, setTeamMembers] = useState<AuthUser[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [oauthConfig, setOauthConfig] = useState<OAuthConfigResponse | null>(null);
  const [runtimes, setRuntimes] = useState<ManagedRuntimeSummary[]>([]);
  const [appBaseUrl, setAppBaseUrl] = useState<string>('');

  // Modal & drawer state
  const [deployModalOpen, setDeployModalOpen] = useState(false);
  const [deployModalTab, setDeployModalTab] = useState<'mobile_upload' | 'github' | 'gitlab'>(
    'mobile_upload'
  );
  const [deployServiceType, setDeployServiceType] = useState<ServiceType>('web_service');
  const [deployServiceName, setDeployServiceName] = useState<string>('');
  const [inspectedDeployment, setInspectedDeployment] = useState<Deployment | null>(null);

  useEffect(() => {
    api
      .getBootstrapStatus()
      .then((res) => {
        setRequiresFirstRunSetup(res.requiresFirstRunSetup);
      })
      .catch(() => {
        setRequiresFirstRunSetup(false);
      })
      .finally(() => setCheckingBootstrap(false));
  }, []);

  const refreshWorkspace = useCallback(async () => {
    if (!user) return;
    try {
      const [wsRes, pgRes, pRes, dRes, domRes, regRes, incRes, teamRes, oaRes, rtRes] =
        await Promise.all([
          api.getWorkspaces(),
          api.getProjectGroups(),
          api.getProjects(),
          api.getDeployments(),
          api.getDomains(),
          api.getRegions(),
          api.getIncidents(),
          api.getTeam(),
          api.getOAuthConfig(),
          api.getRuntimes(),
        ]);
      setWorkspaces(wsRes.workspaces);
      if (wsRes.workspaces.length > 0) {
        setActiveWorkspaceId((cur) =>
          wsRes.workspaces.some((w) => w.id === cur) ? cur : wsRes.workspaces[0].id
        );
      }
      setProjectGroups(pgRes.projectGroups);
      setProjects(pRes.projects);
      setDeployments(dRes.deployments);
      setDomains(domRes.domains);
      setRegions(regRes.regions);
      setIncidents(incRes.incidents);
      setTeamMembers(teamRes.members);
      setAuditLogs(teamRes.auditLogs);
      setOauthConfig(oaRes);
      setRuntimes(rtRes.runtimes);
      setAppBaseUrl(rtRes.appBaseUrl);
    } catch {
      // Handled gracefully
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    void refreshWorkspace();

    const params = new URLSearchParams(window.location.search);
    if (params.get('view') === 'upload') {
      setDeployModalTab('mobile_upload');
      setDeployServiceType('web_service');
      setDeployModalOpen(true);
    }
  }, [user, refreshWorkspace]);

  useEffect(() => {
    if (!user) return;
    const hasActive = deployments.some((d) =>
      ['queued', 'building', 'testing', 'propagating'].includes(d.status)
    );
    if (!hasActive) return;
    const timer = setInterval(() => void refreshWorkspace(), 2000);
    return () => clearInterval(timer);
  }, [user, deployments, refreshWorkspace]);

  const handleSignOut = () => {
    setAuthToken(null);
    setUser(null);
    setInspectedDeployment(null);
    setDeployModalOpen(false);
  };

  if (checkingBootstrap) {
    return (
      <div className="min-h-screen bg-[#09090B] text-zinc-400 flex items-center justify-center text-sm font-mono">
        Initializing DarkRed Terminal control plane...
      </div>
    );
  }

  if (!user) {
    return (
      <AuthGate
        requiresFirstRunSetup={requiresFirstRunSetup}
        onAuthenticated={(authUser) => {
          setUser(authUser);
          setRequiresFirstRunSetup(false);
        }}
      />
    );
  }

  const activeWorkspace =
    workspaces.find((w) => w.id === activeWorkspaceId) || workspaces[0] || null;
  const activeNavLabel =
    NAV_ITEMS.find((n) => n.id === activeSection)?.label || 'Workspace & Services';

  const openDeployWithOptions = (
    tab: 'mobile_upload' | 'github' | 'gitlab',
    serviceType: ServiceType = 'web_service',
    serviceName = ''
  ) => {
    setDeployModalTab(tab);
    setDeployServiceType(serviceType);
    setDeployServiceName(serviceName);
    setDeployModalOpen(true);
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col border-r border-zinc-800/90 bg-[#0C0C0E] shrink-0">
        <div className="h-16 px-5 border-b border-zinc-800/90 flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-[#991B1B]/20 border border-[#991B1B]/60 flex items-center justify-center text-[#EF4444] shrink-0">
            <Terminal className="w-4 h-4" />
          </div>
          <span className="font-[Outfit] text-base font-semibold tracking-tight text-white whitespace-nowrap">
            DarkRed Terminal
          </span>
        </div>

        {/* Workspace Switcher ("My Workspace" + "+ Add My Workspace") */}
        <div className="p-3 border-b border-zinc-800/90 relative">
          <button
            type="button"
            onClick={() => setWorkspaceMenuOpen((v) => !v)}
            className="w-full px-3 py-2 rounded-lg bg-[#111114] border border-zinc-800 hover:border-zinc-700 flex items-center justify-between gap-2 text-xs cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-6 h-6 rounded-full bg-[#991B1B] text-white font-semibold flex items-center justify-center text-[11px] shrink-0">
                {(activeWorkspace?.name || 'M').charAt(0).toUpperCase()}
              </span>
              <div className="text-left min-w-0">
                <div className="font-medium text-white truncate">
                  {activeWorkspace?.name || 'My Workspace'}
                </div>
                <div className="text-[10px] font-mono text-zinc-500">
                  {activeWorkspace?.plan || 'Team'} Plan
                </div>
              </div>
            </div>
            <ChevronsUpDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
          </button>

          {workspaceMenuOpen && (
            <div className="absolute left-3 right-3 top-full mt-1 z-40 rounded-xl border border-zinc-800 bg-[#111114] shadow-xl overflow-hidden">
              <div className="max-h-48 overflow-y-auto divide-y divide-zinc-800/60">
                {workspaces.map((ws) => (
                  <div
                    key={ws.id}
                    className="w-full px-3 py-2 text-xs flex items-center justify-between gap-2 hover:bg-zinc-900"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveWorkspaceId(ws.id);
                        setWorkspaceMenuOpen(false);
                      }}
                      className="flex-1 text-left flex items-center gap-2 min-w-0 cursor-pointer"
                    >
                      <span className="text-zinc-100 truncate">{ws.name}</span>
                      {ws.id === activeWorkspace?.id && (
                        <Check className="w-3.5 h-3.5 text-[#EF4444] shrink-0" />
                      )}
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={`Rename ${ws.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setWorkspaceMenuOpen(false);
                          setRenameWorkspaceTarget(ws);
                        }}
                        className="p-1 rounded text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      {workspaces.length > 1 && (
                        <button
                          type="button"
                          aria-label={`Delete ${ws.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setWorkspaceMenuOpen(false);
                            setDeleteWorkspaceTarget(ws);
                          }}
                          className="p-1 rounded text-zinc-400 hover:text-red-400 hover:bg-zinc-800 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  setWorkspaceMenuOpen(false);
                  setCreateWorkspaceOpen(true);
                }}
                className="w-full px-3 py-2.5 border-t border-zinc-800 text-left text-xs font-medium text-[#EF4444] hover:bg-zinc-900 flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add My Workspace</span>
              </button>
            </div>
          )}
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#991B1B]/20 text-white border border-[#991B1B]/50'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900/60 border border-transparent'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#EF4444]' : 'text-zinc-500'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Operator Profile Footer */}
        <div className="p-4 border-t border-zinc-800/90 space-y-3">
          <div className="flex items-center gap-3">
            <img
              src={user.avatarUrl}
              alt={user.name}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-full object-cover border border-zinc-800 shrink-0"
            />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">{user.name}</div>
              <div className="text-[11px] font-mono text-zinc-400 truncate capitalize">
                {user.role} · {user.totpEnabled ? '2FA On' : '2FA Off'}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg border border-zinc-800 hover:bg-zinc-900 text-xs font-medium text-zinc-300 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Slide-Over Navigation */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden bg-black/75 flex">
          <div className="w-72 bg-[#0C0C0E] border-r border-zinc-800 flex flex-col h-full">
            <div className="h-16 px-5 border-b border-zinc-800 flex items-center justify-between">
              <span className="font-[Outfit] text-base font-semibold text-white">
                DarkRed Terminal
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 rounded-lg text-zinc-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3 border-b border-zinc-800 space-y-2">
              <select
                value={activeWorkspace?.id || ''}
                onChange={(e) => setActiveWorkspaceId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#111114] border border-zinc-800 text-xs text-white"
              >
                {workspaces.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name} ({ws.plan})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setCreateWorkspaceOpen(true);
                }}
                className="w-full py-2 px-3 rounded-lg border border-dashed border-zinc-700 text-xs text-[#EF4444] flex items-center justify-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add My Workspace</span>
              </button>
              {activeWorkspace && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setRenameWorkspaceTarget(activeWorkspace);
                    }}
                    className="py-1.5 px-2.5 rounded-lg border border-zinc-800 text-[11px] text-zinc-300 hover:text-white flex items-center justify-center gap-1.5"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>Rename</span>
                  </button>
                  <button
                    type="button"
                    disabled={workspaces.length <= 1}
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setDeleteWorkspaceTarget(activeWorkspace);
                    }}
                    className="py-1.5 px-2.5 rounded-lg border border-zinc-800 text-[11px] text-red-400 hover:text-red-300 disabled:opacity-40 flex items-center justify-center gap-1.5"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Delete</span>
                  </button>
                </div>
              )}
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveSection(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      active
                        ? 'bg-[#991B1B]/20 text-white border border-[#991B1B]/50'
                        : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-zinc-800">
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-lg border border-zinc-800 text-xs font-medium text-zinc-300"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on Left, Single Primary Action on Right */}
        <header className="h-16 px-6 border-b border-zinc-800/90 bg-[#0C0C0E] flex items-center justify-between gap-8 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="md:hidden p-2 -ml-2 rounded-lg text-zinc-400 hover:text-white cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-zinc-500 hidden sm:inline whitespace-nowrap">
                {activeWorkspace?.name || 'My Workspace'}
              </span>
              <span className="text-zinc-600 hidden sm:inline">/</span>
              <h1 className="font-[Outfit] font-semibold text-white truncate">
                {activeNavLabel}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => openDeployWithOptions('mobile_upload', 'web_service')}
              className="px-4 py-2 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-white text-xs font-medium flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Web Service</span>
            </button>
          </div>
        </header>

        {/* Scrollable Workspace Canvas */}
        <main className="flex-1 p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {activeSection === 'deployments' && (
            <OverviewDeployView
              user={user}
              workspaces={workspaces}
              activeWorkspace={activeWorkspace}
              projectGroups={projectGroups}
              projects={projects}
              deployments={deployments}
              domains={domains}
              incidents={incidents}
              runtimes={runtimes}
              appBaseUrl={appBaseUrl}
              onSelectWorkspace={(wsId) => setActiveWorkspaceId(wsId)}
              onOpenCreateWorkspace={() => setCreateWorkspaceOpen(true)}
              onRequestRenameWorkspace={(ws) => setRenameWorkspaceTarget(ws)}
              onRequestDeleteWorkspace={(ws) => setDeleteWorkspaceTarget(ws)}
              onOpenDeployModal={openDeployWithOptions}
              onOpenCreateProjectGroup={() => setCreateProjectGroupOpen(true)}
              onSelectDeployment={(dep) => setInspectedDeployment(dep)}
              onDeploymentCreated={(dep) => {
                setDeployments((prev) => [dep, ...prev]);
                setInspectedDeployment(dep);
                void refreshWorkspace();
              }}
              onRefresh={() => void refreshWorkspace()}
            />
          )}

          {activeSection === 'domains' && (
            <DomainsSslView
              projects={projects}
              domains={domains}
              onRefresh={() => void refreshWorkspace()}
            />
          )}

          {activeSection === 'analytics' && (
            <AnalyticsMonitoringView
              mode="analytics"
              projects={projects}
              regions={regions}
              incidents={incidents}
              onRefresh={() => void refreshWorkspace()}
            />
          )}

          {activeSection === 'infrastructure' && (
            <AnalyticsMonitoringView
              mode="infrastructure"
              projects={projects}
              regions={regions}
              incidents={incidents}
              onRefresh={() => void refreshWorkspace()}
            />
          )}

          {activeSection === 'incidents' && (
            <AnalyticsMonitoringView
              mode="incidents"
              projects={projects}
              regions={regions}
              incidents={incidents}
              onRefresh={() => void refreshWorkspace()}
            />
          )}

          {activeSection === 'security' && (
            <TeamSecurityView
              currentUser={user}
              members={teamMembers}
              auditLogs={auditLogs}
              oauthConfig={oauthConfig}
              onUserUpdated={(updated) => setUser(updated)}
              onRefresh={() => void refreshWorkspace()}
            />
          )}

          {activeSection === 'docs' && <DocsArchitectureView />}
        </main>
      </div>

      {/* Add Workspace Modal */}
      <CreateWorkspaceModal
        open={createWorkspaceOpen}
        onClose={() => setCreateWorkspaceOpen(false)}
        onCreated={(ws) => {
          setWorkspaces((prev) => [...prev, ws]);
          setActiveWorkspaceId(ws.id);
          void refreshWorkspace();
        }}
      />

      {/* Rename Workspace Modal */}
      <RenameResourceModal
        open={Boolean(renameWorkspaceTarget)}
        title="Rename Workspace"
        label="Workspace Name"
        initialValue={renameWorkspaceTarget?.name || ''}
        placeholder="Production Engineering"
        onClose={() => setRenameWorkspaceTarget(null)}
        onConfirm={async (newName) => {
          if (!renameWorkspaceTarget) return;
          await api.updateWorkspace(renameWorkspaceTarget.id, { name: newName });
          await refreshWorkspace();
        }}
      />

      {/* Delete Workspace Confirmation Modal */}
      <ConfirmDeleteModal
        open={Boolean(deleteWorkspaceTarget)}
        title="Delete Workspace"
        itemName={deleteWorkspaceTarget?.name || ''}
        description="Deleting this workspace permanently removes all projects, web services, deployments, and isolated runtime sandboxes inside it."
        confirmLabel="Delete Workspace"
        onClose={() => setDeleteWorkspaceTarget(null)}
        onConfirm={async () => {
          if (!deleteWorkspaceTarget) return;
          const deletedId = deleteWorkspaceTarget.id;
          await api.deleteWorkspace(deletedId);
          if (activeWorkspaceId === deletedId) {
            const fallback = workspaces.find((w) => w.id !== deletedId);
            if (fallback) setActiveWorkspaceId(fallback.id);
          }
          await refreshWorkspace();
        }}
      />

      {/* Create New Project Group Modal */}
      <CreateProjectGroupModal
        open={createProjectGroupOpen}
        workspaceId={activeWorkspace?.id || 'ws_default'}
        workspaceName={activeWorkspace?.name || 'My Workspace'}
        onClose={() => setCreateProjectGroupOpen(false)}
        onCreated={(pg) => {
          setProjectGroups((prev) => [pg, ...prev]);
          void refreshWorkspace();
        }}
      />

      {/* New Web Service / Deployment Launcher Modal */}
      <DeployModal
        open={deployModalOpen}
        initialTab={deployModalTab}
        initialServiceType={deployServiceType}
        initialServiceName={deployServiceName}
        activeWorkspace={activeWorkspace}
        projectGroups={projectGroups.filter(
          (pg) => !activeWorkspace || pg.workspaceId === activeWorkspace.id
        )}
        regions={regions}
        oauthConfig={oauthConfig}
        onClose={() => setDeployModalOpen(false)}
        onDeploymentCreated={(dep) => {
          setDeployments((prev) => [dep, ...prev]);
          setInspectedDeployment(dep);
          void refreshWorkspace();
        }}
        onProjectGroupCreated={(pg) => {
          setProjectGroups((prev) => [pg, ...prev]);
        }}
        onOAuthUpdated={() => void refreshWorkspace()}
      />

      {/* Real-Time SSE Log, Test Suite & Instant Build Preview Drawer */}
      <LiveLogDrawer
        deployment={inspectedDeployment}
        onClose={() => setInspectedDeployment(null)}
        onDeploymentUpdated={(updated) => {
          setDeployments((prev) =>
            prev.map((d) => (d.id === updated.id ? updated : d))
          );
          setInspectedDeployment(updated);
        }}
      />
    </div>
  );
}
