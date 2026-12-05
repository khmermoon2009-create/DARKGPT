import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  GitBranch,
  Globe,
  Loader2,
  Pencil,
  QrCode,
  RefreshCw,
  Search,
  Server,
  Share2,
  Terminal,
  Trash2,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import { ConfirmDeleteModal, RenameResourceModal } from './WorkspaceProjectModals';
import type {
  ComputePlan,
  Deployment,
  ManagedRuntimeSummary,
  Project,
  ProjectGroup,
} from '../types';

interface ServiceDetailViewProps {
  service: Project;
  deployments: Deployment[];
  projectGroups: ProjectGroup[];
  runtime: ManagedRuntimeSummary | null;
  appBaseUrl: string;
  onBack: () => void;
  onSelectDeployment: (dep: Deployment) => void;
  onDeploymentCreated: (dep: Deployment) => void;
  onRedeploy: () => void;
  onRefresh: () => void;
}

const SERVICE_TYPE_LABELS: Record<Project['serviceType'], string> = {
  web_service: 'WEB SERVICE',
  static_site: 'STATIC SITE',
  private_service: 'PRIVATE SERVICE',
  background_worker: 'BACKGROUND WORKER',
};

/**
 * Detailed Web Service view displaying Service ID, Runtime & Compute Plan,
 * connected Git/Upload source, public service URL, deploy search, and deploy history rows.
 */
export const ServiceDetailView: React.FC<ServiceDetailViewProps> = ({
  service,
  deployments,
  projectGroups,
  runtime,
  appBaseUrl,
  onBack,
  onSelectDeployment,
  onDeploymentCreated,
  onRedeploy,
  onRefresh,
}) => {
  const [search, setSearch] = useState('');
  const [copiedId, setCopiedId] = useState(false);
  const [copiedChromeUrl, setCopiedChromeUrl] = useState(false);
  const [copiedShareUrl, setCopiedShareUrl] = useState(false);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [rebuilding, setRebuilding] = useState(false);
  const [rebuildError, setRebuildError] = useState<string | null>(null);
  const [upgrading, setUpgrading] = useState(false);
  const [showUpgradePanel, setShowUpgradePanel] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const serviceDeployments = deployments.filter((d) => d.projectId === service.id);
  const latestDeploy = serviceDeployments[0];
  const virtualLabel = `${service.slug}.darkred.com`;
  const liveSiteHref = `/site/${encodeURIComponent(service.slug)}/`;
  const originBase =
    typeof window !== 'undefined' ? window.location.origin : appBaseUrl.replace(/\/+$/, '');
  const chromePublicUrl = `${originBase}${liveSiteHref}`;
  const publicShareChromeUrl = originBase.includes('://ais-dev-')
    ? `${originBase.replace('://ais-dev-', '://ais-pre-')}${liveSiteHref}`
    : null;
  const postTargetUrl = publicShareChromeUrl || chromePublicUrl;

  const filtered = serviceDeployments.filter((d) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      d.commitMessage.toLowerCase().includes(q) ||
      d.commitSha.toLowerCase().includes(q) ||
      d.triggerType.toLowerCase().includes(q)
    );
  });

  const handleCopy = async (text: string, which: 'id' | 'chrome' | 'share') => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'id') {
        setCopiedId(true);
        setTimeout(() => setCopiedId(false), 1600);
      } else if (which === 'share') {
        setCopiedShareUrl(true);
        setTimeout(() => setCopiedShareUrl(false), 1600);
      } else {
        setCopiedChromeUrl(true);
        setTimeout(() => setCopiedChromeUrl(false), 1600);
      }
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleShareChromeLink = async () => {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({
          title: `${service.name} — Live Web Service`,
          text: `Live web service hosted via DarkRed Terminal`,
          url: postTargetUrl,
        });
        setShareStatus('Posted');
      } else {
        await navigator.clipboard.writeText(postTargetUrl);
        setShareStatus('Share Link Copied');
      }
    } catch {
      await navigator.clipboard.writeText(postTargetUrl).catch(() => {});
      setShareStatus('Share Link Copied');
    }
    setTimeout(() => setShareStatus(null), 2200);
  };

  const handleToggleQr = async () => {
    if (qrDataUrl) {
      setQrDataUrl(null);
      return;
    }
    try {
      const res = await api.getQrCode(chromePublicUrl);
      setQrDataUrl(res.qrDataUrl);
    } catch {
      // Ignore QR error
    }
  };

  const handleRebuildHostLive = async () => {
    setRebuildError(null);
    setRebuilding(true);
    try {
      const res = await api.redeployProject(service.id);
      onDeploymentCreated(res.deployment);
    } catch (err) {
      setRebuildError(err instanceof Error ? err.message : 'Rebuild & host failed');
    } finally {
      setRebuilding(false);
    }
  };

  const handleChangePlan = async (plan: ComputePlan) => {
    setUpgrading(true);
    try {
      await api.updateProjectService(service.id, { plan });
      setShowUpgradePanel(false);
      onRefresh();
    } finally {
      setUpgrading(false);
    }
  };

  const handleAssignProjectGroup = async (groupId: string) => {
    await api.updateProjectService(service.id, {
      projectGroupId: groupId || null,
    });
    onRefresh();
  };

  const formatAge = (iso: string) => {
    const diffMs = Date.now() - new Date(iso).getTime();
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.floor(hrs / 24)}d ago`;
  };

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Back to Workspace Services</span>
      </button>

      {/* Service Header Card */}
      <section className="border border-zinc-800 bg-[#111114] rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-mono text-zinc-400 tracking-wider">
              <Globe className="w-3.5 h-3.5 text-[#EF4444]" />
              <span>{SERVICE_TYPE_LABELS[service.serviceType]}</span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-[Outfit] text-2xl font-semibold text-white tracking-tight">
                {service.name}
              </h2>
              <button
                type="button"
                onClick={() => setRenameOpen(true)}
                className="px-2.5 py-1 rounded-lg border border-zinc-800 hover:border-zinc-600 text-xs text-zinc-300 hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Pencil className="w-3 h-3" />
                <span>Rename</span>
              </button>
            </div>

            {/* Runtime · Plan · Upgrade link */}
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="px-2.5 py-1 rounded-md border border-zinc-700 bg-[#09090B] font-mono text-zinc-200">
                {service.runtime}
              </span>
              <span className="px-2.5 py-1 rounded-md border border-[#991B1B]/60 bg-[#991B1B]/20 font-mono text-red-200">
                {service.plan}
              </span>
              <button
                type="button"
                onClick={() => setShowUpgradePanel((v) => !v)}
                className="inline-flex items-center gap-1 text-[#EF4444] hover:text-red-300 font-medium cursor-pointer"
              >
                <span>
                  {service.plan === 'Unlimited'
                    ? 'Unlimited · No Expired Active (Manage plan)'
                    : 'Upgrade to Unlimited (No Expired)'}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Service ID */}
            <div className="flex items-center gap-2 text-xs font-mono text-zinc-400 pt-1">
              <span>Service ID: {service.serviceId}</span>
              <button
                type="button"
                onClick={() => handleCopy(service.serviceId, 'id')}
                aria-label="Copy Service ID"
                className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-white cursor-pointer"
              >
                {copiedId ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            {/* Source Repo / Upload + Branch */}
            <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-zinc-300">
              {service.repoFullName ? (
                <span className="inline-flex items-center gap-1.5">
                  <GitBranch className="w-3.5 h-3.5 text-zinc-400" />
                  <span>{service.repoFullName}</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5">
                  <UploadCloud className="w-3.5 h-3.5 text-zinc-400" />
                  <span>Direct Upload Bundle</span>
                </span>
              )}
              <span className="text-zinc-600">·</span>
              <span>{service.defaultBranch}</span>
              {latestDeploy && (
                <>
                  <span className="text-zinc-600">·</span>
                  <span className="text-zinc-400">{latestDeploy.commitSha}</span>
                </>
              )}
            </div>

            {/* Internal Route Identifier */}
            <div className="text-xs font-mono text-zinc-500">
              Internal Route ID: <span className="text-zinc-300">{virtualLabel}</span> (use Live Chrome URL below)
            </div>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-3 shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              {latestDeploy && (
                <a
                  href={liveSiteHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 rounded-lg border border-zinc-700 hover:border-zinc-500 text-zinc-100 text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-[#EF4444]" />
                  <span>Open in Chrome</span>
                </a>
              )}
              <button
                type="button"
                disabled={rebuilding}
                onClick={() => void handleRebuildHostLive()}
                className="px-4 py-2 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                {rebuilding ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>{rebuilding ? 'Building Live...' : 'Rebuild & Host Live'}</span>
              </button>
              <button
                type="button"
                onClick={onRedeploy}
                className="px-3.5 py-2 rounded-lg border border-zinc-700 hover:border-zinc-500 text-zinc-200 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                Upload / Edit Source
              </button>
              <button
                type="button"
                onClick={() => setDeleteOpen(true)}
                className="px-3 py-2 rounded-lg border border-zinc-800 hover:border-red-500/60 text-red-400 hover:text-red-300 text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Service</span>
              </button>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-zinc-500">Project:</span>
              <select
                value={service.projectGroupId || ''}
                onChange={(e) => void handleAssignProjectGroup(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-[#09090B] border border-zinc-800 text-zinc-200 text-xs"
              >
                <option value="">Unassigned</option>
                {projectGroups.map((pg) => (
                  <option key={pg.id} value={pg.id}>
                    {pg.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Public Chrome Website Host & Share / Post Bar */}
        <div className="p-4 rounded-xl bg-[#09090B] border border-zinc-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-zinc-400">
              <Server className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>
                {runtime?.status === 'running'
                  ? `Live Node Runtime · Port :${runtime.port} · Never Expires`
                  : runtime?.hasDistBundle
                  ? 'Live Built Production Bundle (dist/) · Never Expires'
                  : 'Live Hosted Chrome URL · Never Expires'}
              </span>
            </div>
            <a
              href={liveSiteHref}
              target="_blank"
              rel="noopener noreferrer"
              className="block font-mono text-xs text-emerald-400 hover:underline break-all"
            >
              {chromePublicUrl}
            </a>
            {publicShareChromeUrl && (
              <p className="text-[11px] text-zinc-400">
                Use the URL above in your signed-in Chrome browser, or copy the Public Share URL to post externally once the app is shared.
              </p>
            )}
            {rebuildError && (
              <div className="text-xs text-red-400 pt-1">{rebuildError}</div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopy(chromePublicUrl, 'chrome')}
              className="px-3 py-1.5 rounded-lg border border-zinc-700 hover:border-zinc-500 text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              {copiedChromeUrl ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedChromeUrl ? 'Copied Chrome URL' : 'Copy Chrome URL'}</span>
            </button>

            {publicShareChromeUrl && (
              <button
                type="button"
                onClick={() => void handleCopy(publicShareChromeUrl, 'share')}
                className="px-3 py-1.5 rounded-lg border border-zinc-700 hover:border-zinc-500 text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                {copiedShareUrl ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[#EF4444]" />
                )}
                <span>{copiedShareUrl ? 'Copied Public Link' : 'Copy Public Share URL'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleShareChromeLink()}
              className="px-3 py-1.5 rounded-lg border border-zinc-700 hover:border-zinc-500 text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5 text-[#EF4444]" />
              <span>{shareStatus || 'Post / Share Link'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleToggleQr()}
              className="px-3 py-1.5 rounded-lg border border-zinc-700 hover:border-zinc-500 text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>{qrDataUrl ? 'Hide QR' : 'Phone Chrome QR'}</span>
            </button>
          </div>
        </div>

        {qrDataUrl && (
          <div className="p-4 rounded-xl bg-[#09090B] border border-zinc-800 flex flex-wrap items-center gap-4">
            <img
              src={qrDataUrl}
              alt="Open hosted site in mobile Chrome"
              className="w-28 h-28 rounded-lg border border-zinc-800"
            />
            <div className="space-y-1 text-xs">
              <div className="font-semibold text-white">Scan to Open on Chrome Mobile</div>
              <div className="text-zinc-400 font-mono break-all max-w-md">{chromePublicUrl}</div>
            </div>
          </div>
        )}

        {/* Compute Plan Upgrade Selector */}
        {showUpgradePanel && (
          <div className="pt-4 border-t border-zinc-800 grid grid-cols-1 sm:grid-cols-5 gap-3">
            {(['Unlimited', 'Pro', 'Standard', 'Starter', 'Free'] as const).map((plan) => (
              <button
                key={plan}
                type="button"
                disabled={upgrading}
                onClick={() => void handleChangePlan(plan)}
                className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                  service.plan === plan
                    ? 'border-[#DC2626] bg-[#991B1B]/15'
                    : 'border-zinc-800 bg-[#09090B] hover:border-zinc-600'
                }`}
              >
                <div className="text-xs font-semibold text-white">{plan}</div>
                <div className="text-[11px] text-zinc-400 mt-1">
                  {plan === 'Unlimited'
                    ? 'No Limits · Zero Sleep · Never Expires'
                    : plan === 'Free'
                    ? '512 MB RAM · Shared CPU'
                    : plan === 'Starter'
                    ? 'Zero Downtime · SSH · 1 GB RAM'
                    : plan === 'Standard'
                    ? 'Auto-Scaling · 2 GB RAM · One-off jobs'
                    : 'Dedicated 4 vCPU · 8 GB RAM · Multi-Region'}
                </div>
              </button>
            ))}
          </div>
        )}

        {/* Build & Start Command Summary */}
        <div className="pt-4 border-t border-zinc-800 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs font-mono">
          <div className="p-3 rounded-lg bg-[#09090B] border border-zinc-800/80">
            <div className="text-zinc-500 mb-1">Build Command</div>
            <div className="text-zinc-200 truncate">$ {service.buildCommand}</div>
          </div>
          <div className="p-3 rounded-lg bg-[#09090B] border border-zinc-800/80">
            <div className="text-zinc-500 mb-1">Start Command</div>
            <div className="text-zinc-200 truncate">$ {service.startCommand}</div>
          </div>
          <div className="p-3 rounded-lg bg-[#09090B] border border-zinc-800/80">
            <div className="text-zinc-500 mb-1">Root Directory & Regions</div>
            <div className="text-zinc-200 truncate">
              {service.rootDirectory || '/'} · {service.regions.join(', ')}
            </div>
          </div>
        </div>
      </section>

      {/* Search Deploys & Deploy History */}
      <section className="space-y-4">
        <div className="relative">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search deploys and commits"
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-[#111114] border border-zinc-800 rounded-lg text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-[#DC2626]"
          />
        </div>

        <div className="border border-zinc-800 bg-[#111114] rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-zinc-800 flex items-center gap-2 text-xs font-mono text-zinc-400">
            <span>DEPLOY</span>
            <span className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-200 tabular-nums">
              {filtered.length}
            </span>
          </div>

          <div className="divide-y divide-zinc-800/80">
            {filtered.length === 0 ? (
              <div className="p-8 text-center text-xs text-zinc-500">
                No deployments match your search.
              </div>
            ) : (
              filtered.map((dep) => (
                <div
                  key={dep.id}
                  onClick={() => onSelectDeployment(dep)}
                  className="p-5 hover:bg-zinc-900/40 transition-colors cursor-pointer space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex items-start gap-3">
                      {dep.status === 'ready' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" />
                      ) : dep.status === 'failed' || dep.status === 'cancelled' ? (
                        <XCircle className="w-4 h-4 text-red-500 mt-0.5 shrink-0" />
                      ) : (
                        <Clock className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
                      )}
                      <div>
                        <div className="text-sm font-medium text-white">
                          {dep.commitMessage}
                        </div>
                        <div className="text-xs font-mono text-zinc-400 mt-1">
                          <span className="text-[#EF4444]">{dep.commitSha}</span>
                          <span className="text-zinc-600"> · </span>
                          <span>Deployed {formatAge(dep.createdAt)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-zinc-800 text-xs text-zinc-300">
                        <Terminal className="w-3 h-3 text-[#EF4444]" />
                        <span>Logs</span>
                      </span>
                      {dep.status === 'ready' && (
                        <a
                          href={dep.previewPath}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#991B1B] hover:bg-[#B91C1C] text-white text-xs"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Open</span>
                        </a>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pl-7 text-xs">
                    <div className="text-zinc-500 font-mono">TRIGGER</div>
                    <div className="text-zinc-200">{dep.triggerType}</div>
                    <div className="hidden sm:block" />
                    <div className="text-zinc-500 font-mono">DURATION</div>
                    <div className="font-mono text-zinc-200 tabular-nums">
                      {dep.buildDurationMs > 0
                        ? `${(dep.buildDurationMs / 1000).toFixed(1)}s`
                        : 'Running'}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      <RenameResourceModal
        open={renameOpen}
        title="Rename Web Service"
        label="Web Service Name"
        initialValue={service.name}
        placeholder="e.g. store-web-app"
        helperText="Updates the service name and its live /site/<slug>/ Chrome hosting route."
        onClose={() => setRenameOpen(false)}
        onConfirm={async (newName) => {
          await api.updateProjectService(service.id, { name: newName });
          onRefresh();
        }}
      />

      <ConfirmDeleteModal
        open={deleteOpen}
        title="Delete Web Service"
        itemName={service.name}
        description="Deleting this web service stops its live Node runtime, purges sandbox files, and deletes all deployment logs and custom domain bindings."
        confirmLabel="Delete Web Service"
        onClose={() => setDeleteOpen(false)}
        onConfirm={async () => {
          await api.deleteProject(service.id);
          onBack();
          onRefresh();
        }}
      />
    </div>
  );
};
