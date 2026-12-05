import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Cpu,
  FileText,
  FolderPlus,
  FolderUp,
  GitBranch,
  Globe,
  KeyRound,
  Layers,
  Link2,
  Lock,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Smartphone,
  Trash2,
  UploadCloud,
  Wand2,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import type {
  ComputePlan,
  DeployEnvironment,
  Deployment,
  OAuthConfigResponse,
  ProjectGroup,
  RegionConfig,
  RemoteRepo,
  ServiceRuntime,
  ServiceType,
  Workspace,
} from '../types';

interface DeployModalProps {
  open: boolean;
  initialTab?: 'mobile_upload' | 'github' | 'gitlab';
  initialServiceType?: ServiceType;
  initialServiceName?: string;
  activeWorkspace: Workspace | null;
  projectGroups: ProjectGroup[];
  regions: RegionConfig[];
  oauthConfig: OAuthConfigResponse | null;
  onClose: () => void;
  onDeploymentCreated: (deployment: Deployment) => void;
  onProjectGroupCreated: (group: ProjectGroup) => void;
  onOAuthUpdated: () => void;
}

const RUNTIME_DEFAULTS: Record<ServiceRuntime, { build: string; start: string }> = {
  Node: { build: 'npm install --legacy-peer-deps && npm run build', start: 'npm start' },
  'Python 3': { build: 'pip install -r requirements.txt', start: 'gunicorn app:app --bind 0.0.0.0:$PORT' },
  Go: { build: 'go build -o server .', start: './server' },
  Rust: { build: 'cargo build --release', start: './target/release/app' },
  Docker: { build: 'docker build -t service .', start: 'docker run -p 3000:3000 service' },
  Static: { build: 'npm install && npm run build', start: 'serve -s dist' },
};

const SERVICE_TYPE_CARDS: Array<{
  id: ServiceType;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'static_site',
    title: 'Static Sites',
    subtitle: 'Global CDN for SPAs & content',
    icon: Layers,
  },
  {
    id: 'web_service',
    title: 'Web Services',
    subtitle: 'Full-stack apps & API servers',
    icon: Globe,
  },
  {
    id: 'private_service',
    title: 'Private Services',
    subtitle: 'Internal private mesh apps',
    icon: Lock,
  },
  {
    id: 'background_worker',
    title: 'Background Workers',
    subtitle: 'Long-lived queue processors',
    icon: Cpu,
  },
];

function generateSecureSecret(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Full "New Web Service" & Service Deployment Launcher supporting:
 * - Service Type Selection (Static Site, Web Service, Private Service, Background Worker)
 * - Source Code: Phone/Desktop Drag-and-Drop ZIP/Folder upload + GitHub/GitLab OAuth & PAT
 * - Inline Project Group attachment or "+ Create a project"
 * - Runtime, Branch, Region, Root Directory, Build Command, Start Command, Compute Plan
 * - Inline Environment Variables with random secret generator & "Add from .env" parser
 */
export const DeployModal: React.FC<DeployModalProps> = ({
  open,
  initialTab = 'mobile_upload',
  initialServiceType = 'web_service',
  initialServiceName = '',
  activeWorkspace,
  projectGroups,
  regions,
  oauthConfig,
  onClose,
  onDeploymentCreated,
  onProjectGroupCreated,
  onOAuthUpdated,
}) => {
  const [serviceType, setServiceType] = useState<ServiceType>(initialServiceType);
  const [tab, setTab] = useState<'mobile_upload' | 'github' | 'gitlab'>(initialTab);
  const [projectName, setProjectName] = useState(initialServiceName || 'my-web-service');
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [environment, setEnvironment] = useState<DeployEnvironment>('production');
  const [runtime, setRuntime] = useState<ServiceRuntime>('Node');
  const [branch, setBranch] = useState('main');
  const [rootDirectory, setRootDirectory] = useState('');
  const [buildCommand, setBuildCommand] = useState(RUNTIME_DEFAULTS.Node.build);
  const [startCommand, setStartCommand] = useState(RUNTIME_DEFAULTS.Node.start);
  const [computePlan, setComputePlan] = useState<ComputePlan>('Unlimited');
  const [selectedRegions, setSelectedRegions] = useState<string[]>(['us-east-iad']);
  const [autoDetectedMsg, setAutoDetectedMsg] = useState<string | null>(null);

  // Inline "+ Create a project" form
  const [showInlineCreateProject, setShowInlineCreateProject] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [creatingGroup, setCreatingGroup] = useState(false);

  // Inline Environment Variables + "Add from .env"
  const [envRows, setEnvRows] = useState<Array<{ id: string; key: string; value: string }>>([]);
  const [showDotEnvImport, setShowDotEnvImport] = useState(false);
  const [dotEnvText, setDotEnvText] = useState('');

  // Advanced section
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [healthCheckPath, setHealthCheckPath] = useState('/api/health');
  const [autoDeploy, setAutoDeploy] = useState(true);

  // Upload state
  const [dragActive, setDragActive] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [relativePaths, setRelativePaths] = useState<string[]>([]);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [showQrPanel, setShowQrPanel] = useState(false);

  // Git state
  const [repos, setRepos] = useState<RemoteRepo[]>([]);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [repoInput, setRepoInput] = useState('');
  const [inspectedRepo, setInspectedRepo] = useState<{
    fullName: string;
    defaultBranch: string;
    htmlUrl: string;
    description: string;
    latestCommitSha: string;
    latestCommitMessage: string;
    framework: string;
  } | null>(null);
  const [selectedLinkedRepo, setSelectedLinkedRepo] = useState<RemoteRepo | null>(null);
  const [patInput, setPatInput] = useState('');
  const [showPatForm, setShowPatForm] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const dotEnvFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setServiceType(initialServiceType);
  }, [initialServiceType]);

  useEffect(() => {
    if (initialServiceName) setProjectName(initialServiceName);
  }, [initialServiceName]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const origin = event.origin;
      if (!origin.endsWith('.run.app') && !origin.includes('localhost')) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        onOAuthUpdated();
        void loadRepos();
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [onOAuthUpdated]);

  const loadRepos = useCallback(async () => {
    setLoadingRepos(true);
    try {
      const res = await api.getRepos();
      setRepos(res.repos);
    } catch {
      // Ignore if no linked tokens yet
    } finally {
      setLoadingRepos(false);
    }
  }, []);

  useEffect(() => {
    if (open && (tab === 'github' || tab === 'gitlab')) {
      void loadRepos();
    }
  }, [open, tab, loadRepos]);

  if (!open) return null;

  const handleRuntimeChange = (next: ServiceRuntime) => {
    setRuntime(next);
    setBuildCommand(RUNTIME_DEFAULTS[next].build);
    setStartCommand(RUNTIME_DEFAULTS[next].start);
  };

  const toggleRegion = (code: string) => {
    setSelectedRegions((prev) =>
      prev.includes(code)
        ? prev.length > 1
          ? prev.filter((r) => r !== code)
          : prev
        : [...prev, code]
    );
  };

  const handleFilesSelected = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const arr = Array.from(fileList);
    setSelectedFiles(arr);
    setRelativePaths(
      arr.map((f) => {
        const withRel = f as File & { webkitRelativePath?: string };
        return withRel.webkitRelativePath || f.name;
      })
    );
    if (arr.length === 1 && arr[0].name.endsWith('.zip')) {
      setProjectName(arr[0].name.replace(/\.zip$/i, '').replace(/[^a-zA-Z0-9-]/g, '-'));
    }
    const hasPkg = arr.some((f) => f.name === 'package.json');
    const hasPy = arr.some((f) => f.name === 'requirements.txt' || f.name.endsWith('.py'));
    if (hasPy) {
      handleRuntimeChange('Python 3');
      setAutoDetectedMsg(
        "It looks like you're using Python 3, so we've autofilled some fields accordingly."
      );
    } else if (hasPkg || arr.some((f) => f.name.endsWith('.zip'))) {
      handleRuntimeChange('Node');
      setAutoDetectedMsg(
        "It looks like you're using Node, so we've autofilled some fields accordingly."
      );
    }
    setError(null);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    handleFilesSelected(e.dataTransfer.files);
  };

  const handleOpenPhoneQr = async () => {
    setShowQrPanel((prev) => !prev);
    if (!qrUrl) {
      try {
        const mobileLink = `${window.location.origin}/?view=upload`;
        const res = await api.getQrCode(mobileLink);
        setQrUrl(res.qrDataUrl);
      } catch {
        // Fallback silently
      }
    }
  };

  const handleCreateInlineGroup = async () => {
    if (!newGroupName.trim() || !activeWorkspace) return;
    setCreatingGroup(true);
    setError(null);
    try {
      const res = await api.createProjectGroup({
        workspaceId: activeWorkspace.id,
        name: newGroupName.trim(),
      });
      onProjectGroupCreated(res.projectGroup);
      setSelectedGroupId(res.projectGroup.id);
      setNewGroupName('');
      setShowInlineCreateProject(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create project');
    } finally {
      setCreatingGroup(false);
    }
  };

  const parseDotEnvLines = (raw: string) => {
    const parsed: Array<{ id: string; key: string; value: string }> = [];
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = trimmed
        .slice(0, eqIdx)
        .trim()
        .replace(/^export\s+/, '')
        .toUpperCase();
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (key && /^[A-Z0-9_]+$/.test(key)) {
        parsed.push({ id: `${Date.now()}_${Math.random()}`, key, value: val });
      }
    }
    if (parsed.length > 0) {
      setEnvRows((prev) => [...prev, ...parsed]);
      setDotEnvText('');
      setShowDotEnvImport(false);
    }
  };

  const buildServiceConfigPayload = () => ({
    workspaceId: activeWorkspace?.id,
    projectGroupId: selectedGroupId || null,
    serviceType,
    runtime,
    plan: computePlan,
    rootDirectory: rootDirectory.trim(),
    buildCommand: buildCommand.trim(),
    startCommand: startCommand.trim(),
    healthCheckPath: healthCheckPath.trim() || '/api/health',
    autoDeploy,
    inlineEnvVars: envRows
      .filter((r) => r.key.trim() && r.value)
      .map((r) => ({ key: r.key.trim().toUpperCase(), value: r.value })),
  });

  const handleUploadDeploy = async () => {
    if (selectedFiles.length === 0) {
      setError('Select a ZIP archive or project files from your device first.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('projectName', projectName);
      fd.append('environment', environment);
      fd.append('regions', JSON.stringify(selectedRegions));
      fd.append('relativePaths', JSON.stringify(relativePaths));
      fd.append('serviceConfig', JSON.stringify(buildServiceConfigPayload()));
      for (const file of selectedFiles) {
        fd.append('files', file);
      }
      const res = await api.uploadDeploy(fd);
      onDeploymentCreated(res.deployment);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload deployment failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOAuthPopup = async (provider: 'github' | 'gitlab') => {
    setError(null);
    try {
      const res =
        provider === 'github' ? await api.getGitHubAuthUrl() : await api.getGitLabAuthUrl();
      const popup = window.open(res.url, 'darkred_oauth_popup', 'width=620,height=720');
      if (!popup) {
        setError('Popup was blocked by your browser. Allow popups or use a Personal Access Token.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OAuth connection failed');
      setShowPatForm(true);
    }
  };

  const handleConnectPat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (tab !== 'github' && tab !== 'gitlab') return;
    setError(null);
    setSubmitting(true);
    try {
      await api.connectPAT(tab, patInput);
      setPatInput('');
      setShowPatForm(false);
      onOAuthUpdated();
      await loadRepos();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Token verification failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleInspectRepo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (tab !== 'github' && tab !== 'gitlab') return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.inspectRepo(tab, repoInput);
      setInspectedRepo(res.repo);
      setSelectedLinkedRepo(null);
      const shortName = res.repo.fullName.split('/').pop() || 'git-app';
      setProjectName(shortName);
      setBranch(res.repo.defaultBranch || 'main');
      setAutoDetectedMsg(
        `It looks like you're using ${runtime}, so we've autofilled some fields accordingly.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Repository lookup failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGitDeploy = async () => {
    if (tab !== 'github' && tab !== 'gitlab') return;
    const repoSource = inspectedRepo
      ? {
          fullName: inspectedRepo.fullName,
          name: projectName,
          defaultBranch: branch || inspectedRepo.defaultBranch,
          htmlUrl: inspectedRepo.htmlUrl,
          commitSha: inspectedRepo.latestCommitSha,
          commitMessage: inspectedRepo.latestCommitMessage,
          framework: inspectedRepo.framework,
        }
      : selectedLinkedRepo
      ? {
          fullName: selectedLinkedRepo.fullName,
          name: projectName,
          defaultBranch: branch || selectedLinkedRepo.defaultBranch,
          htmlUrl: selectedLinkedRepo.htmlUrl,
          commitSha: 'HEAD',
          commitMessage: `Deploy ${selectedLinkedRepo.fullName}`,
          framework: selectedLinkedRepo.language || 'Web Application',
        }
      : null;

    if (!repoSource) {
      setError(`Select or inspect a ${tab === 'github' ? 'GitHub' : 'GitLab'} repository first.`);
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const res = await api.gitDeploy({
        projectName: projectName || repoSource.name,
        provider: tab,
        repoFullName: repoSource.fullName,
        repoUrl: repoSource.htmlUrl,
        branch: repoSource.defaultBranch,
        commitSha: repoSource.commitSha,
        commitMessage: repoSource.commitMessage,
        framework: repoSource.framework,
        environment,
        regions: selectedRegions,
        serviceConfig: buildServiceConfigPayload(),
      });
      onDeploymentCreated(res.deployment);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Git deployment failed');
    } finally {
      setSubmitting(false);
    }
  };

  const totalBytes = selectedFiles.reduce((s, f) => s + f.size, 0);
  const providerIntegrations =
    oauthConfig?.integrations.filter((i) => i.provider === tab) || [];
  const providerRepos = repos.filter((r) => r.provider === tab);

  const serviceButtonLabel =
    serviceType === 'static_site'
      ? 'Deploy static site'
      : serviceType === 'private_service'
      ? 'Deploy private service'
      : serviceType === 'background_worker'
      ? 'Deploy worker'
      : 'Deploy web service';

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-3xl border border-zinc-800 bg-[#111114] rounded-xl overflow-hidden my-auto">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800">
          <div>
            <h2 className="font-[Outfit] text-lg font-semibold text-white">
              New{' '}
              {SERVICE_TYPE_CARDS.find((s) => s.id === serviceType)?.title.replace(/s$/, '') ||
                'Web Service'}
            </h2>
            <p className="text-xs text-zinc-400">
              {activeWorkspace ? `Workspace: ${activeWorkspace.name} · ` : ''}
              Configure source code, runtime, build commands, and environment variables
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close deployment modal"
            className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[78vh] overflow-y-auto terminal-scroll">
          {/* 1. Service Type Selector */}
          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-2">
              Service Type
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {SERVICE_TYPE_CARDS.map((card) => {
                const Icon = card.icon;
                const active = serviceType === card.id;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => setServiceType(card.id)}
                    className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'border-[#DC2626] bg-[#991B1B]/15 text-white'
                        : 'border-zinc-800 bg-[#09090B] text-zinc-400 hover:border-zinc-700'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 mb-1.5 ${active ? 'text-[#EF4444]' : 'text-zinc-500'}`}
                    />
                    <div className="text-xs font-semibold text-zinc-100">{card.title}</div>
                    <div className="text-[11px] text-zinc-500 mt-0.5 leading-snug">
                      {card.subtitle}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Auto-Detected Banner */}
          {autoDetectedMsg && (
            <div className="px-4 py-2.5 rounded-lg border border-zinc-800 bg-[#09090B] text-xs text-zinc-300">
              {autoDetectedMsg}
            </div>
          )}

          {/* 2. Source Code Selector */}
          <div className="space-y-3">
            <label className="block text-xs font-medium text-zinc-300">Source Code</label>
            <div className="grid grid-cols-3 gap-2 p-1 bg-[#09090B] border border-zinc-800 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setTab('mobile_upload');
                  setError(null);
                }}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  tab === 'mobile_upload'
                    ? 'bg-[#991B1B] text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5 shrink-0" />
                <span>Phone / Drop Upload</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('github');
                  setError(null);
                }}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  tab === 'github'
                    ? 'bg-[#991B1B] text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <GitBranch className="w-3.5 h-3.5 shrink-0" />
                <span>GitHub</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('gitlab');
                  setError(null);
                }}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  tab === 'gitlab'
                    ? 'bg-[#991B1B] text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <GitBranch className="w-3.5 h-3.5 shrink-0" />
                <span>GitLab</span>
              </button>
            </div>

            {/* PHONE / DRAG-AND-DROP SOURCE */}
            {tab === 'mobile_upload' && (
              <div className="space-y-3">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={handleDrop}
                  className={`border-2 border-dashed rounded-xl p-5 text-center transition-colors ${
                    dragActive
                      ? 'border-[#EF4444] bg-[#991B1B]/15'
                      : 'border-zinc-700 bg-[#09090B] hover:border-zinc-600'
                  }`}
                >
                  <UploadCloud className="w-7 h-7 text-[#EF4444] mx-auto mb-2" />
                  <p className="text-sm font-medium text-zinc-100">
                    Drag and drop a ZIP archive or project files here
                  </p>
                  <p className="text-xs text-zinc-400 mt-1">
                    Supports iOS Files, Android File Manager, or desktop folders up to 512 MB · 5,000 files · Never expires
                  </p>

                  <div className="flex flex-wrap items-center justify-center gap-2.5 mt-4">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="min-h-[44px] px-4 py-2 rounded-lg bg-zinc-900 border border-zinc-700 hover:border-zinc-500 text-xs font-medium text-zinc-100 flex items-center gap-2 cursor-pointer"
                    >
                      <UploadCloud className="w-4 h-4 text-[#EF4444]" />
                      <span>Choose ZIP or Files</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => folderInputRef.current?.click()}
                      className="min-h-[44px] px-4 py-2 rounded-lg bg-zinc-900 border border-zinc-700 hover:border-zinc-500 text-xs font-medium text-zinc-100 flex items-center gap-2 cursor-pointer"
                    >
                      <FolderUp className="w-4 h-4 text-zinc-300" />
                      <span>Select Folder</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleOpenPhoneQr}
                      className="min-h-[44px] px-4 py-2 rounded-lg bg-zinc-900 border border-zinc-700 hover:border-zinc-500 text-xs font-medium text-zinc-100 flex items-center gap-2 cursor-pointer"
                    >
                      <QrCode className="w-4 h-4 text-zinc-300" />
                      <span>Phone QR Handoff</span>
                    </button>
                  </div>

                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    className="hidden"
                    onChange={(e) => handleFilesSelected(e.target.files)}
                  />
                  <input
                    ref={folderInputRef}
                    type="file"
                    webkitdirectory=""
                    multiple
                    className="hidden"
                    onChange={(e) => handleFilesSelected(e.target.files)}
                  />
                </div>

                {showQrPanel && (
                  <div className="border border-zinc-800 bg-[#09090B] rounded-xl p-4 flex flex-col sm:flex-row items-center gap-4">
                    {qrUrl ? (
                      <img
                        src={qrUrl}
                        alt="Scan QR code to open uploader on mobile phone"
                        referrerPolicy="no-referrer"
                        className="w-24 h-24 rounded-lg border border-zinc-800 shrink-0"
                      />
                    ) : (
                      <div className="w-24 h-24 rounded-lg border border-zinc-800 flex items-center justify-center text-xs text-zinc-500">
                        Loading...
                      </div>
                    )}
                    <div className="text-xs space-y-1">
                      <div className="font-medium text-zinc-100">
                        Scan From Phone to Upload Directly
                      </div>
                      <p className="text-zinc-400">
                        Opens the mobile touch-optimized uploader directly on your phone.
                      </p>
                      <div className="font-mono text-[11px] text-zinc-500 break-all">
                        {window.location.origin}/?view=upload
                      </div>
                    </div>
                  </div>
                )}

                {selectedFiles.length > 0 && (
                  <div className="border border-zinc-800 bg-[#09090B] rounded-lg px-3.5 py-2.5 flex items-center justify-between text-xs font-mono">
                    <span className="text-zinc-200">
                      Staged {selectedFiles.length} file(s)
                    </span>
                    <span className="text-zinc-400 tabular-nums">
                      {(totalBytes / 1024).toFixed(1)} KB
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* GITHUB / GITLAB SOURCE */}
            {(tab === 'github' || tab === 'gitlab') && (
              <div className="space-y-3">
                <div className="border border-zinc-800 bg-[#09090B] rounded-lg p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs text-zinc-300">
                      {providerIntegrations.length > 0
                        ? `Linked ${tab}: @${providerIntegrations.map((i) => i.accountLogin).join(', @')}`
                        : `Connect ${tab === 'github' ? 'GitHub' : 'GitLab'} via OAuth or Personal Access Token`}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleOAuthPopup(tab)}
                        className="px-3 py-1.5 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        <span>OAuth Connect</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowPatForm((v) => !v)}
                        className="px-3 py-1.5 rounded-lg border border-zinc-700 hover:border-zinc-500 text-zinc-200 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>Link Token</span>
                      </button>
                    </div>
                  </div>

                  {showPatForm && (
                    <form onSubmit={handleConnectPat} className="pt-2 border-t border-zinc-800 flex gap-2">
                      <input
                        type="password"
                        required
                        value={patInput}
                        onChange={(e) => setPatInput(e.target.value)}
                        placeholder={tab === 'github' ? 'ghp_...' : 'glpat-...'}
                        className="flex-1 px-3 py-1.5 text-xs font-mono bg-[#111114] border border-zinc-800 rounded-lg text-zinc-100"
                      />
                      <button
                        type="submit"
                        disabled={submitting}
                        className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs text-white cursor-pointer"
                      >
                        Verify
                      </button>
                    </form>
                  )}
                </div>

                {providerRepos.length > 0 && (
                  <div className="border border-zinc-800 bg-[#09090B] rounded-lg divide-y divide-zinc-800/80 max-h-36 overflow-y-auto terminal-scroll">
                    {providerRepos.map((r) => {
                      const active = selectedLinkedRepo?.id === r.id;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => {
                            setSelectedLinkedRepo(r);
                            setInspectedRepo(null);
                            setProjectName(r.name);
                            setBranch(r.defaultBranch || 'main');
                            setAutoDetectedMsg(
                              `Selected ${r.fullName}. Runtime fields autofilled.`
                            );
                          }}
                          className={`w-full text-left px-3.5 py-2 flex items-center justify-between text-xs cursor-pointer ${
                            active ? 'bg-[#991B1B]/20 text-white' : 'hover:bg-zinc-900/50 text-zinc-300'
                          }`}
                        >
                          <span className="font-mono truncate">{r.fullName}</span>
                          <span className="text-[11px] text-zinc-500 shrink-0">
                            {r.defaultBranch} · {r.language}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <form onSubmit={handleInspectRepo} className="flex gap-2">
                  <input
                    type="text"
                    value={repoInput}
                    onChange={(e) => setRepoInput(e.target.value)}
                    placeholder={
                      tab === 'github'
                        ? 'owner/repo or https://github.com/owner/repo'
                        : 'group/project or https://gitlab.com/group/project'
                    }
                    className="flex-1 px-3.5 py-2 text-xs font-mono bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-[#DC2626]"
                  />
                  <button
                    type="submit"
                    disabled={submitting || !repoInput.trim()}
                    className="px-3.5 py-2 rounded-lg border border-zinc-700 hover:border-zinc-500 text-xs font-medium text-zinc-100 flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    {loadingRepos || submitting ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Search className="w-3.5 h-3.5" />
                    )}
                    <span>Connect Repo</span>
                  </button>
                </form>

                {inspectedRepo && (
                  <div className="px-3.5 py-2.5 rounded-lg border border-emerald-800/50 bg-emerald-950/15 text-xs font-mono text-emerald-300">
                    Connected: {inspectedRepo.fullName} ({inspectedRepo.latestCommitSha} ·{' '}
                    {inspectedRepo.defaultBranch})
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 3. Name & Project Grouping (with "+ Create a project") */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">Name</label>
              <p className="text-[11px] text-zinc-500 mb-1.5">
                A unique name for your web service.
              </p>
              <input
                type="text"
                required
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                placeholder="my-web-service"
                className="w-full px-3.5 py-2.5 text-sm font-mono bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-[#DC2626]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Target Environment
              </label>
              <p className="text-[11px] text-zinc-500 mb-1.5">
                Auto-SSL and edge routing profile.
              </p>
              <select
                value={environment}
                onChange={(e) => setEnvironment(e.target.value as DeployEnvironment)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-[#DC2626]"
              >
                <option value="production">Production</option>
                <option value="staging">Staging</option>
                <option value="preview">Preview</option>
              </select>
            </div>
          </div>

          {/* Project (Optional) + Create a project card */}
          <div className="border border-zinc-800 bg-[#09090B] rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-medium text-zinc-200">
                  Project <span className="text-zinc-500 font-normal">Optional</span>
                </div>
                <div className="text-[11px] text-zinc-400">
                  Group resources into environments so you can manage related services together.
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowInlineCreateProject((v) => !v)}
                className="px-3 py-1.5 rounded-lg border border-zinc-700 hover:border-[#DC2626] text-xs font-medium text-zinc-200 flex items-center gap-1.5 cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5 text-[#EF4444]" />
                <span>+ Create a project</span>
              </button>
            </div>

            <select
              value={selectedGroupId}
              onChange={(e) => setSelectedGroupId(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[#111114] border border-zinc-800 rounded-lg text-zinc-200"
            >
              <option value="">No project (Standalone service in {activeWorkspace?.name})</option>
              {projectGroups.map((pg) => (
                <option key={pg.id} value={pg.id}>
                  {pg.name} ({pg.environments.join(', ')})
                </option>
              ))}
            </select>

            {showInlineCreateProject && (
              <div className="pt-2 border-t border-zinc-800 flex gap-2">
                <input
                  type="text"
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="New project name..."
                  className="flex-1 px-3 py-2 text-xs bg-[#111114] border border-zinc-800 rounded-lg text-zinc-100"
                />
                <button
                  type="button"
                  disabled={creatingGroup || !newGroupName.trim()}
                  onClick={() => void handleCreateInlineGroup()}
                  className="px-3.5 py-2 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-white text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  {creatingGroup ? 'Saving...' : 'Create & Select'}
                </button>
              </div>
            )}
          </div>

          {/* 4. Language / Runtime, Branch, Root Directory */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Language</label>
              <select
                value={runtime}
                onChange={(e) => handleRuntimeChange(e.target.value as ServiceRuntime)}
                className="w-full px-3 py-2.5 text-xs bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100"
              >
                {(['Node', 'Python 3', 'Go', 'Rust', 'Docker', 'Static'] as const).map((rt) => (
                  <option key={rt} value={rt}>
                    {rt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Branch</label>
              <input
                type="text"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                placeholder="main"
                className="w-full px-3 py-2.5 text-xs font-mono bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Root Directory <span className="text-zinc-500 font-normal">Optional</span>
              </label>
              <input
                type="text"
                value={rootDirectory}
                onChange={(e) => setRootDirectory(e.target.value)}
                placeholder="e.g. src"
                className="w-full px-3 py-2.5 text-xs font-mono bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100 placeholder:text-zinc-600"
              />
            </div>
          </div>

          {/* 5. Region */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-zinc-300">
                Region (Private Network & Edge Routing)
              </label>
              <span className="text-[11px] font-mono text-zinc-500 tabular-nums">
                {selectedRegions.length} selected
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {regions.map((r) => {
                const active = selectedRegions.includes(r.code);
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => toggleRegion(r.code)}
                    className={`text-left px-3 py-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                      active
                        ? 'border-[#DC2626] bg-[#991B1B]/15 text-zinc-100'
                        : 'border-zinc-800 bg-[#09090B] text-zinc-400 hover:border-zinc-700'
                    }`}
                  >
                    <div className="font-mono font-medium truncate">{r.city}</div>
                    <div className="text-[11px] text-zinc-500 font-mono truncate">{r.code}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 6. Build Command & Start Command */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Build Command
              </label>
              <div className="flex items-center bg-[#09090B] border border-zinc-800 rounded-lg px-3 focus-within:border-[#DC2626]">
                <span className="font-mono text-xs text-zinc-500 mr-2">$</span>
                <input
                  type="text"
                  value={buildCommand}
                  onChange={(e) => setBuildCommand(e.target.value)}
                  className="w-full py-2.5 text-xs font-mono bg-transparent text-zinc-100 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Start Command
              </label>
              <div className="flex items-center bg-[#09090B] border border-zinc-800 rounded-lg px-3 focus-within:border-[#DC2626]">
                <span className="font-mono text-xs text-zinc-500 mr-2">$</span>
                <input
                  type="text"
                  value={startCommand}
                  onChange={(e) => setStartCommand(e.target.value)}
                  className="w-full py-2.5 text-xs font-mono bg-transparent text-zinc-100 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* 7. Compute Plan */}
          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">
              Compute (Unlimited · No Sleep · Never Expires by default)
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {(['Unlimited', 'Pro', 'Standard', 'Starter', 'Free'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setComputePlan(p)}
                  className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                    computePlan === p
                      ? 'border-[#DC2626] bg-[#991B1B]/15 text-white'
                      : 'border-zinc-800 bg-[#09090B] text-zinc-400 hover:border-zinc-700'
                  }`}
                >
                  <div className="text-xs font-semibold">{p}</div>
                  <div className="text-[11px] text-zinc-500 mt-0.5">
                    {p === 'Unlimited'
                      ? 'No Cap · Never Expires'
                      : p === 'Free'
                      ? '512 MB · 0.1 CPU'
                      : p === 'Starter'
                      ? '1 GB · Zero Downtime'
                      : p === 'Standard'
                      ? '2 GB · Auto-Scale'
                      : '8 GB · Multi-Region'}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* 8. Environment Variables (Generate + Add + Add from .env) */}
          <div className="border border-zinc-800 bg-[#09090B] rounded-xl p-4 space-y-3">
            <div>
              <div className="text-xs font-semibold text-zinc-100">Environment Variables</div>
              <div className="text-[11px] text-zinc-400">
                Set environment-specific config and secrets encrypted with AES-256-GCM at rest.
              </div>
            </div>

            {envRows.length > 0 && (
              <div className="space-y-2">
                {envRows.map((row) => (
                  <div key={row.id} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={row.key}
                      onChange={(e) =>
                        setEnvRows((prev) =>
                          prev.map((r) =>
                            r.id === row.id ? { ...r, key: e.target.value.toUpperCase() } : r
                          )
                        )
                      }
                      placeholder="NAME_OF_VARIABLE"
                      className="col-span-5 px-2.5 py-2 text-xs font-mono bg-[#111114] border border-zinc-800 rounded-lg text-zinc-100"
                    />
                    <input
                      type="text"
                      value={row.value}
                      onChange={(e) =>
                        setEnvRows((prev) =>
                          prev.map((r) => (r.id === row.id ? { ...r, value: e.target.value } : r))
                        )
                      }
                      placeholder="value"
                      className="col-span-4 px-2.5 py-2 text-xs font-mono bg-[#111114] border border-zinc-800 rounded-lg text-zinc-100"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setEnvRows((prev) =>
                          prev.map((r) =>
                            r.id === row.id ? { ...r, value: generateSecureSecret() } : r
                          )
                        )
                      }
                      className="col-span-2 px-2 py-2 rounded-lg border border-zinc-800 hover:border-zinc-600 text-[11px] text-zinc-200 flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Wand2 className="w-3 h-3 text-[#EF4444]" />
                      <span>Generate</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEnvRows((prev) => prev.filter((r) => r.id !== row.id))}
                      aria-label="Remove environment variable"
                      className="col-span-1 p-2 text-zinc-500 hover:text-red-400 flex justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() =>
                  setEnvRows((prev) => [
                    ...prev,
                    { id: `${Date.now()}_${Math.random()}`, key: '', value: '' },
                  ])
                }
                className="px-3 py-2 rounded-lg border border-zinc-700 hover:border-zinc-500 text-xs font-medium text-zinc-200 flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Environment Variable</span>
              </button>

              <button
                type="button"
                onClick={() => setShowDotEnvImport((v) => !v)}
                className="px-3 py-2 rounded-lg border border-zinc-700 hover:border-zinc-500 text-xs font-medium text-zinc-200 flex items-center gap-1.5 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Add from .env</span>
              </button>
            </div>

            {showDotEnvImport && (
              <div className="pt-2 border-t border-zinc-800 space-y-2">
                <textarea
                  rows={3}
                  value={dotEnvText}
                  onChange={(e) => setDotEnvText(e.target.value)}
                  placeholder={'DATABASE_URL=postgres://...\nJWT_SECRET=...'}
                  className="w-full p-2.5 text-xs font-mono bg-[#111114] border border-zinc-800 rounded-lg text-zinc-100"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => parseDotEnvLines(dotEnvText)}
                    className="px-3 py-1.5 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-white text-xs font-medium cursor-pointer"
                  >
                    Parse & Add Variables
                  </button>
                  <button
                    type="button"
                    onClick={() => dotEnvFileInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-lg border border-zinc-700 text-xs text-zinc-300 cursor-pointer"
                  >
                    Load .env File
                  </button>
                  <input
                    ref={dotEnvFileInputRef}
                    type="file"
                    accept=".env,.txt"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      void f.text().then(parseDotEnvLines);
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* 9. Advanced Collapsible */}
          <div className="border border-zinc-800 bg-[#09090B] rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="w-full px-4 py-3 flex items-center gap-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-900/60 cursor-pointer"
            >
              {showAdvanced ? (
                <ChevronDown className="w-4 h-4 text-zinc-400" />
              ) : (
                <ChevronRight className="w-4 h-4 text-zinc-400" />
              )}
              <span>Advanced</span>
            </button>

            {showAdvanced && (
              <div className="p-4 border-t border-zinc-800 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block text-zinc-300 mb-1">Health Check Path</label>
                  <input
                    type="text"
                    value={healthCheckPath}
                    onChange={(e) => setHealthCheckPath(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-[#111114] border border-zinc-800 rounded-lg text-zinc-100"
                  />
                </div>
                <div className="flex items-center justify-between pt-5">
                  <span className="text-zinc-300">Auto-Deploy on Git push</span>
                  <button
                    type="button"
                    onClick={() => setAutoDeploy((v) => !v)}
                    className={`px-3 py-1.5 rounded-lg border font-mono cursor-pointer ${
                      autoDeploy
                        ? 'border-emerald-700/60 bg-emerald-950/20 text-emerald-300'
                        : 'border-zinc-800 text-zinc-400'
                    }`}
                  >
                    {autoDeploy ? 'Yes' : 'Manual'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-[#991B1B]/15 border border-[#DC2626]/40 text-xs text-red-300">
              {error}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-zinc-800 bg-[#0C0C0E]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-zinc-800 text-xs font-medium text-zinc-300 hover:bg-zinc-900 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={
              submitting ||
              (tab === 'mobile_upload' && selectedFiles.length === 0)
            }
            onClick={() =>
              tab === 'mobile_upload' ? void handleUploadDeploy() : void handleGitDeploy()
            }
            className="px-5 py-2.5 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            {submitting ? 'Deploying...' : serviceButtonLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
