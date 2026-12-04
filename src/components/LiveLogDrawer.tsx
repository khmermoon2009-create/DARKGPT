import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  GitCommitHorizontal,
  Globe,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Monitor,
  MoreHorizontal,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
  Smartphone,
  UploadCloud,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { api, streamDeploymentLogs } from '../lib/api';
import type { Deployment } from '../types';

interface LiveLogDrawerProps {
  deployment: Deployment | null;
  onClose: () => void;
  onDeploymentUpdated: (dep: Deployment) => void;
}

type LogCategoryFilter = 'all' | 'build' | 'deploy' | 'test' | 'issues';

function getTimezoneLabel(): string {
  const offsetMin = -new Date().getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const absHours = Math.floor(Math.abs(offsetMin) / 60);
  const remMins = Math.abs(offsetMin) % 60;
  return remMins === 0
    ? `GMT${sign}${absHours}`
    : `GMT${sign}${absHours}:${String(remMins).padStart(2, '0')}`;
}

function formatDeployedDate(iso: string): string {
  const d = new Date(iso);
  const datePart = d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const timePart = d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
  return `${datePart} at ${timePart}`;
}

function formatShortTimeWindow(startIso: string, endIso: string | null): string {
  const s = new Date(startIso);
  const e = endIso ? new Date(endIso) : new Date();
  const day = s.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const t1 = s.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
  const t2 = e.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
  return `${day}, ${t1} - ${t2}`;
}

function formatLogTimestamp(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

function formatDayHeader(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/**
 * Full-featured Deploy Output & Live Tail Console:
 * - Cancel active builds, inspect live-ticking Duration / Status / Deployed / Trigger / Source
 * - Filter logs by stage or search term, toggle Live Tail vs time window, fullscreen mode
 * - Jump-to-bottom floating control and embedded Website Output (.darkred.com) browser preview
 */
export const LiveLogDrawer: React.FC<LiveLogDrawerProps> = ({
  deployment,
  onClose,
  onDeploymentUpdated,
}) => {
  const [liveDep, setLiveDep] = useState<Deployment | null>(deployment);
  const [activeTab, setActiveTab] = useState<'logs' | 'output' | 'tests'>('logs');
  const [streaming, setStreaming] = useState(false);
  const [liveTailEnabled, setLiveTailEnabled] = useState(true);
  const [logFilter, setLogFilter] = useState<LogCategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [iframeKey, setIframeKey] = useState(0);

  const [cancelling, setCancelling] = useState(false);
  const [runningTests, setRunningTests] = useState(false);
  const [rollingBack, setRollingBack] = useState(false);
  const [copiedChromeUrl, setCopiedChromeUrl] = useState(false);
  const [copiedShareUrl, setCopiedShareUrl] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [copiedSha, setCopiedSha] = useState(false);
  const [elapsedSec, setElapsedSec] = useState<number>(0);

  const logScrollRef = useRef<HTMLDivElement>(null);
  const logEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLiveDep(deployment);
    setMenuOpen(false);
    if (!deployment) return;

    setStreaming(true);
    const unsubscribe = streamDeploymentLogs(deployment.id, {
      onInit: (dep) => {
        setLiveDep(dep);
      },
      onLog: (entry, status) => {
        setLiveDep((prev) =>
          prev
            ? {
                ...prev,
                status,
                logs: prev.logs.some((l) => l.id === entry.id)
                  ? prev.logs
                  : [...prev.logs, entry],
              }
            : prev
        );
      },
      onStatus: (dep) => {
        setLiveDep(dep);
        onDeploymentUpdated(dep);
        if (dep.status === 'ready' || dep.status === 'failed' || dep.status === 'cancelled') {
          setStreaming(false);
        }
      },
      onError: () => setStreaming(false),
    });

    return () => {
      unsubscribe();
      setStreaming(false);
    };
  }, [deployment?.id]);

  const isRunning = Boolean(
    liveDep && ['queued', 'building', 'testing', 'propagating'].includes(liveDep.status)
  );

  // Live duration ticker while build/deploy is running
  useEffect(() => {
    if (!liveDep) return;
    if (!isRunning) {
      setElapsedSec(liveDep.buildDurationMs > 0 ? liveDep.buildDurationMs / 1000 : 0);
      return;
    }
    const updateTick = () => {
      const diff = Math.max(0, (Date.now() - new Date(liveDep.createdAt).getTime()) / 1000);
      setElapsedSec(diff);
    };
    updateTick();
    const timer = setInterval(updateTick, 500);
    return () => clearInterval(timer);
  }, [liveDep?.id, liveDep?.createdAt, liveDep?.buildDurationMs, isRunning]);

  useEffect(() => {
    if (liveTailEnabled && activeTab === 'logs') {
      logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [liveDep?.logs.length, liveTailEnabled, activeTab]);

  const filteredLogs = useMemo(() => {
    if (!liveDep) return [];
    return liveDep.logs.filter((entry) => {
      if (logFilter === 'build' && !['Acquire', 'Build'].includes(entry.stage)) return false;
      if (logFilter === 'deploy' && !['Start', 'Propagate', 'Rollback'].includes(entry.stage)) {
        return false;
      }
      if (logFilter === 'test' && entry.stage !== 'Test') return false;
      if (logFilter === 'issues' && entry.level !== 'warn' && entry.level !== 'error') return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          entry.message.toLowerCase().includes(q) ||
          entry.stage.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [liveDep, logFilter, searchQuery]);

  if (!liveDep) return null;

  const primaryUrl =
    liveDep.primaryUrl ||
    `https://${liveDep.projectName.toLowerCase().replace(/[^a-z0-9-]+/g, '-')}.darkred.com`;
  const tzLabel = getTimezoneLabel();
  const serviceSlug =
    primaryUrl.replace(/^https?:\/\//, '').split('.')[0] ||
    liveDep.projectName.toLowerCase().replace(/[^a-z0-9-]+/g, '-');
  const sitePath = `/site/${encodeURIComponent(serviceSlug)}/`;
  const originBase = typeof window !== 'undefined' ? window.location.origin : '';
  const chromePublicUrl = originBase ? `${originBase}${sitePath}` : sitePath;
  const publicShareChromeUrl = originBase.includes('://ais-dev-')
    ? `${originBase.replace('://ais-dev-', '://ais-pre-')}${sitePath}`
    : null;
  const postTargetUrl = publicShareChromeUrl || chromePublicUrl;

  const scrollToBottom = () => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleCancelDeploy = async () => {
    setCancelling(true);
    try {
      const res = await api.cancelDeployment(liveDep.id);
      setLiveDep(res.deployment);
      onDeploymentUpdated(res.deployment);
      setStreaming(false);
    } finally {
      setCancelling(false);
    }
  };

  const handleDownloadLogs = () => {
    const text = liveDep.logs
      .map((l) => `${formatLogTimestamp(l.timestamp)} [${l.stage}] ${l.message}`)
      .join('\n');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${liveDep.projectName}-${liveDep.id}.log`;
    a.click();
    URL.revokeObjectURL(url);
    setMenuOpen(false);
  };

  const handleCopyLogs = async () => {
    const text = liveDep.logs
      .map((l) => `${formatLogTimestamp(l.timestamp)} ${l.message}`)
      .join('\n');
    await navigator.clipboard.writeText(text).catch(() => {});
    setMenuOpen(false);
  };

  const handleRerunTests = async () => {
    setRunningTests(true);
    setMenuOpen(false);
    try {
      const res = await api.runDeploymentTests(liveDep.id);
      setLiveDep(res.deployment);
      onDeploymentUpdated(res.deployment);
    } finally {
      setRunningTests(false);
    }
  };

  const handleRollback = async () => {
    setRollingBack(true);
    setMenuOpen(false);
    try {
      const res = await api.rollbackDeployment(liveDep.id);
      onDeploymentUpdated(res.deployment);
      setLiveDep(res.deployment);
    } finally {
      setRollingBack(false);
    }
  };

  const handleCopyText = async (text: string, which: 'share' | 'sha' | 'chrome') => {
    await navigator.clipboard.writeText(text).catch(() => {});
    if (which === 'share') {
      setCopiedShareUrl(true);
      setTimeout(() => setCopiedShareUrl(false), 1600);
    } else if (which === 'chrome') {
      setCopiedChromeUrl(true);
      setTimeout(() => setCopiedChromeUrl(false), 1600);
    } else {
      setCopiedSha(true);
      setTimeout(() => setCopiedSha(false), 1600);
    }
  };

  const handleShareChromeUrl = async () => {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({
          title: `${liveDep.projectName} — Live Web Service`,
          url: postTargetUrl,
        });
        setShareNote('Posted');
      } else {
        await navigator.clipboard.writeText(postTargetUrl);
        setShareNote('Share Link Copied');
      }
    } catch {
      await navigator.clipboard.writeText(postTargetUrl).catch(() => {});
      setShareNote('Share Link Copied');
    }
    setTimeout(() => setShareNote(null), 2000);
  };

  const statusText =
    liveDep.status === 'ready'
      ? 'Deploy succeeded | Live'
      : liveDep.status === 'failed'
      ? 'Deploy failed'
      : liveDep.status === 'cancelled'
      ? 'Build cancelled'
      : liveDep.status === 'testing'
      ? 'Running tests ...'
      : liveDep.status === 'propagating'
      ? 'Deploying ...'
      : 'Building ...';

  const durationDisplay = isRunning
    ? `${Math.max(1, Math.floor(elapsedSec))}s`
    : `${(liveDep.buildDurationMs / 1000).toFixed(1)}s`;

  const renderLogMessage = (message: string) => {
    if (message.includes(primaryUrl)) {
      const parts = message.split(primaryUrl);
      return (
        <span>
          {parts[0]}
          <button
            type="button"
            onClick={() => setActiveTab('output')}
            className="text-[#EF4444] underline hover:text-red-300 cursor-pointer break-all text-left"
          >
            {primaryUrl}
          </button>
          {parts.slice(1).join(primaryUrl)}
        </span>
      );
    }
    return <span className="break-words">{message}</span>;
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex justify-end">
      <div
        className={`h-full bg-[#09090B] border-l border-zinc-800 flex flex-col transition-all duration-200 ${
          isFullscreen ? 'w-full' : 'w-full max-w-3xl'
        }`}
      >
        {/* Top Action Bar */}
        <div className="px-5 sm:px-6 py-4 border-b border-zinc-800 bg-[#111114] flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-zinc-400">
              <span className="text-zinc-200 font-semibold">{liveDep.projectName}</span>
              <span className="text-zinc-600">·</span>
              <span>{liveDep.id}</span>
              <span className="text-zinc-600">·</span>
              <button
                type="button"
                onClick={() => setActiveTab('output')}
                className="text-emerald-400 hover:underline truncate max-w-[260px] sm:max-w-none cursor-pointer"
              >
                {sitePath}
              </button>
            </div>
            <h2 className="font-[Outfit] text-lg font-semibold text-white leading-snug">
              {liveDep.commitMessage || 'Add files via upload'}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isRunning && (
              <button
                type="button"
                disabled={cancelling}
                onClick={() => void handleCancelDeploy()}
                className="px-3 py-1.5 rounded-lg border border-zinc-800 hover:border-red-500/60 text-xs font-medium text-red-400 hover:text-red-300 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <span>{cancelling ? 'Cancelling...' : 'Cancel'}</span>
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            {liveDep.status === 'ready' && (
              <a
                href={sitePath}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open in Chrome</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close deploy output inspector"
              className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5 terminal-scroll">
          {/* 5 Structured Icon-Tile Metadata Rows */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-4">
            {/* STATUS */}
            <div className="flex items-center gap-3.5">
              <div
                className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${
                  liveDep.status === 'ready'
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400'
                    : liveDep.status === 'failed' || liveDep.status === 'cancelled'
                    ? 'bg-red-500/15 border-red-500/35 text-red-400'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-200'
                }`}
              >
                {liveDep.status === 'ready' ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : liveDep.status === 'failed' || liveDep.status === 'cancelled' ? (
                  <XCircle className="w-4 h-4" />
                ) : (
                  <Loader2 className="w-4 h-4 animate-spin text-[#EF4444]" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-mono tracking-wider text-zinc-500">STATUS</div>
                <div className="text-sm font-medium text-white truncate">{statusText}</div>
              </div>
            </div>

            {/* DURATION */}
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-lg border border-zinc-800 bg-zinc-900/90 flex items-center justify-center text-zinc-300 shrink-0">
                <Clock className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-mono tracking-wider text-zinc-500">DURATION</div>
                <div className="text-sm font-mono font-medium text-white tabular-nums">
                  {durationDisplay}
                </div>
              </div>
            </div>

            {/* DEPLOYED */}
            <div className="flex items-center gap-3.5 sm:col-span-2 lg:col-span-1">
              <div className="w-10 h-10 rounded-lg border border-zinc-800 bg-zinc-900/90 flex items-center justify-center text-zinc-300 shrink-0">
                <Calendar className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-mono tracking-wider text-zinc-500">DEPLOYED</div>
                <div className="text-sm text-white truncate tabular-nums">
                  {formatDeployedDate(liveDep.createdAt)}{' '}
                  <span className="text-zinc-400">{tzLabel}</span>
                </div>
              </div>
            </div>

            {/* TRIGGER */}
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-lg border border-zinc-800 bg-zinc-900/90 flex items-center justify-center text-zinc-300 shrink-0">
                <UploadCloud className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-mono tracking-wider text-zinc-500">TRIGGER</div>
                <div className="text-sm text-white truncate">{liveDep.triggerType}</div>
              </div>
            </div>

            {/* SOURCE */}
            <div className="flex items-center gap-3.5 sm:col-span-2">
              <div className="w-10 h-10 rounded-lg border border-zinc-800 bg-zinc-900/90 flex items-center justify-center text-zinc-300 shrink-0">
                <GitCommitHorizontal className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-mono tracking-wider text-zinc-500">SOURCE</div>
                <div className="flex items-center gap-2 text-sm font-mono text-white">
                  <button
                    type="button"
                    onClick={() => void handleCopyText(liveDep.commitSha, 'sha')}
                    className="underline decoration-zinc-600 hover:decoration-white cursor-pointer"
                  >
                    {liveDep.commitSha}
                  </button>
                  {copiedSha && <span className="text-[11px] text-emerald-400">Copied</span>}
                  <span className="text-zinc-500 text-xs">· {liveDep.branch}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Primary .darkred.com Output Address Strip */}
          <div className="border border-zinc-800 bg-[#111114] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <Globe className="w-4 h-4 text-[#EF4444] shrink-0" />
              <div className="min-w-0 space-y-1">
                <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                  Live Chrome Website URL (Alias: {serviceSlug}.darkred.com)
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={sitePath}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-mono text-xs sm:text-sm text-emerald-400 hover:underline truncate max-w-[320px] sm:max-w-md"
                  >
                    {chromePublicUrl}
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleCopyText(chromePublicUrl, 'chrome')}
                    className="px-2 py-0.5 rounded border border-zinc-700 hover:border-zinc-500 text-[11px] font-mono text-emerald-400 inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedChromeUrl ? (
                      <Check className="w-3 h-3" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedChromeUrl ? 'Copied Chrome URL' : 'Copy Chrome URL'}</span>
                  </button>
                  {publicShareChromeUrl && (
                    <button
                      type="button"
                      onClick={() => void handleCopyText(publicShareChromeUrl, 'share')}
                      className="px-2 py-0.5 rounded border border-zinc-700 hover:border-zinc-500 text-[11px] font-mono text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedShareUrl ? (
                        <Check className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <Copy className="w-3 h-3 text-[#EF4444]" />
                      )}
                      <span>{copiedShareUrl ? 'Copied Public Link' : 'Copy Public Link'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleShareChromeUrl()}
                    className="px-2 py-0.5 rounded border border-zinc-700 hover:border-zinc-500 text-[11px] font-mono text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Share2 className="w-3 h-3 text-[#EF4444]" />
                    <span>{shareNote || 'Post / Share'}</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#09090B] border border-zinc-800">
              <button
                type="button"
                onClick={() => setActiveTab('logs')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                  activeTab === 'logs' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Deploy Logs ({liveDep.logs.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('output')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                  activeTab === 'output'
                    ? 'bg-zinc-800 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Website Output
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('tests')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                  activeTab === 'tests'
                    ? 'bg-zinc-800 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Tests ({liveDep.testSuites.length})
              </button>
            </div>
          </div>

          {/* Tab 1: Terminal Log Console (Matches Screenshots) */}
          {activeTab === 'logs' && (
            <div className="space-y-3">
              <div className="border border-zinc-800 bg-[#050507] rounded-xl overflow-hidden">
                {/* Log Controls Header */}
                <div className="p-3 border-b border-zinc-800 bg-[#0C0C0E] space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2 relative">
                    <select
                      value={logFilter}
                      onChange={(e) => setLogFilter(e.target.value as LogCategoryFilter)}
                      aria-label="Filter log category"
                      className="px-3 py-1.5 rounded-lg border border-zinc-800 bg-[#111114] text-xs text-zinc-100 focus:outline-none focus:border-[#DC2626]"
                    >
                      <option value="all">All logs</option>
                      <option value="build">Build output</option>
                      <option value="deploy">Deploy &amp; runtime</option>
                      <option value="test">Automated tests</option>
                      <option value="issues">Warnings &amp; errors</option>
                    </select>

                    {isRunning ? (
                      <button
                        type="button"
                        onClick={() => setLiveTailEnabled((v) => !v)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                          liveTailEnabled
                            ? 'border-[#DC2626]/60 bg-[#991B1B]/15 text-white'
                            : 'border-zinc-800 bg-[#111114] text-zinc-400'
                        }`}
                      >
                        <Zap className="w-3.5 h-3.5 text-[#EF4444]" />
                        <span>Live tail</span>
                      </button>
                    ) : (
                      <div className="flex items-center border border-zinc-800 rounded-lg bg-[#111114] overflow-hidden text-xs">
                        <span className="px-3 py-1.5 text-zinc-200 flex items-center gap-1.5 tabular-nums">
                          <Clock className="w-3.5 h-3.5 text-zinc-400" />
                          <span>{formatShortTimeWindow(liveDep.createdAt, liveDep.completedAt)}</span>
                        </span>
                        <span className="px-2.5 py-1.5 border-l border-zinc-800 font-mono text-zinc-300 tabular-nums">
                          {tzLabel}
                        </span>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => setIsFullscreen((v) => !v)}
                      title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen log console'}
                      aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen log console'}
                      className="p-2 rounded-lg border border-zinc-800 bg-[#111114] text-zinc-300 hover:text-white hover:border-zinc-700 cursor-pointer"
                    >
                      {isFullscreen ? (
                        <Minimize2 className="w-3.5 h-3.5" />
                      ) : (
                        <Maximize2 className="w-3.5 h-3.5" />
                      )}
                    </button>

                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setMenuOpen((v) => !v)}
                        aria-label="More log actions"
                        className="p-2 rounded-lg border border-zinc-800 bg-[#111114] text-zinc-300 hover:text-white hover:border-zinc-700 cursor-pointer"
                      >
                        <MoreHorizontal className="w-3.5 h-3.5" />
                      </button>

                      {menuOpen && (
                        <div className="absolute right-0 mt-1.5 w-48 z-30 rounded-xl border border-zinc-800 bg-[#111114] shadow-xl py-1 text-xs">
                          <button
                            type="button"
                            onClick={handleDownloadLogs}
                            className="w-full px-3 py-2 text-left text-zinc-200 hover:bg-zinc-900 flex items-center gap-2 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5 text-zinc-400" />
                            <span>Export .log file</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleCopyLogs()}
                            className="w-full px-3 py-2 text-left text-zinc-200 hover:bg-zinc-900 flex items-center gap-2 cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5 text-zinc-400" />
                            <span>Copy all log lines</span>
                          </button>
                          <button
                            type="button"
                            disabled={runningTests}
                            onClick={() => void handleRerunTests()}
                            className="w-full px-3 py-2 text-left text-zinc-200 hover:bg-zinc-900 flex items-center gap-2 cursor-pointer disabled:opacity-50"
                          >
                            <Play className="w-3.5 h-3.5 text-zinc-400" />
                            <span>{runningTests ? 'Running tests...' : 'Re-run tests'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={rollingBack}
                            onClick={() => void handleRollback()}
                            className="w-full px-3 py-2 text-left text-zinc-200 hover:bg-zinc-900 flex items-center gap-2 cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-3.5 h-3.5 text-zinc-400" />
                            <span>{rollingBack ? 'Promoting...' : 'Promote / Rollback'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Search Logs Input */}
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search logs"
                      className="w-full pl-9 pr-16 py-2 text-xs bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-[#DC2626]"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-zinc-400 hover:text-white cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                {/* Date Header Bar */}
                <div className="px-4 py-2 border-b border-zinc-800/80 bg-[#09090B] flex items-center justify-between text-xs font-mono text-zinc-300">
                  <span>{formatDayHeader(liveDep.createdAt)}</span>
                  <span className="text-zinc-500 tabular-nums">
                    {filteredLogs.length} line{filteredLogs.length === 1 ? '' : 's'}
                    {streaming && isRunning ? ' · streaming' : ''}
                  </span>
                </div>

                {/* Log Stream Container with Floating Jump-to-Bottom Arrow */}
                <div className="relative">
                  <div
                    ref={logScrollRef}
                    className={`overflow-y-auto font-mono text-xs divide-y divide-zinc-900/80 terminal-scroll ${
                      isFullscreen ? 'max-h-[58vh]' : 'max-h-[420px]'
                    }`}
                  >
                    {filteredLogs.length === 0 ? (
                      <div className="p-8 text-center text-zinc-500">
                        No log lines match your current filter.
                      </div>
                    ) : (
                      filteredLogs.map((log, idx) => {
                        const isLatestActive =
                          isRunning && idx === filteredLogs.length - 1;
                        const isArrowStep = log.message.trim().startsWith('==>');
                        return (
                          <div
                            key={log.id}
                            className={`px-4 py-2 space-y-0.5 ${
                              isLatestActive
                                ? 'bg-[#991B1B]/20'
                                : 'hover:bg-zinc-900/40'
                            }`}
                          >
                            <div className="text-[11px] text-zinc-500 tabular-nums flex items-center gap-2">
                              <span>{formatLogTimestamp(log.timestamp)}</span>
                              <span className="text-zinc-700">·</span>
                              <span className="text-zinc-600">{log.stage}</span>
                            </div>
                            <div
                              className={`leading-relaxed whitespace-pre-wrap ${
                                log.level === 'success'
                                  ? 'text-emerald-400 font-medium'
                                  : log.level === 'error'
                                  ? 'text-red-400 font-medium'
                                  : log.level === 'warn'
                                  ? 'text-amber-300'
                                  : isArrowStep
                                  ? 'text-white font-semibold'
                                  : 'text-zinc-300'
                              }`}
                            >
                              {renderLogMessage(log.message)}
                            </div>
                          </div>
                        );
                      })
                    )}
                    <div ref={logEndRef} />
                  </div>

                  {/* Floating Jump-to-Bottom Button */}
                  <button
                    type="button"
                    onClick={scrollToBottom}
                    title="Jump to latest log line"
                    aria-label="Jump to latest log line"
                    className="absolute right-4 bottom-4 w-9 h-9 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 shadow-lg flex items-center justify-center cursor-pointer transition-transform active:scale-95"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Helper Footer */}
              <div className="text-center text-xs text-zinc-500 flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
                <span>Need better ways to inspect deploy output?</span>
                <button
                  type="button"
                  onClick={handleDownloadLogs}
                  className="text-[#EF4444] hover:underline cursor-pointer"
                >
                  Export .log
                </button>
                <span>·</span>
                <button
                  type="button"
                  onClick={() => setActiveTab('output')}
                  className="text-[#EF4444] hover:underline cursor-pointer"
                >
                  Open Website Output
                </button>
                <span>·</span>
                <button
                  type="button"
                  onClick={() => setActiveTab('tests')}
                  className="text-[#EF4444] hover:underline cursor-pointer"
                >
                  View Test Suite
                </button>
              </div>
            </div>
          )}

          {/* Tab 2: Live Website Output Browser Viewport */}
          {activeTab === 'output' && (
            <div className="border border-zinc-800 rounded-xl overflow-hidden bg-[#050507] flex flex-col">
              <div className="px-4 py-2.5 border-b border-zinc-800 bg-[#111114] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#09090B] border border-zinc-800 min-w-0 flex-1">
                  <Lock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="font-mono text-xs text-zinc-200 truncate">{chromePublicUrl}</span>
                  <span className="text-[10px] font-mono text-emerald-400 shrink-0 hidden sm:inline">
                    TLS 1.3
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <div className="flex items-center p-0.5 rounded-lg bg-[#09090B] border border-zinc-800">
                    <button
                      type="button"
                      onClick={() => setPreviewViewport('desktop')}
                      aria-label="Desktop preview"
                      className={`p-1.5 rounded-md cursor-pointer ${
                        previewViewport === 'desktop'
                          ? 'bg-zinc-800 text-white'
                          : 'text-zinc-500 hover:text-zinc-200'
                      }`}
                    >
                      <Monitor className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewViewport('mobile')}
                      aria-label="Mobile preview"
                      className={`p-1.5 rounded-md cursor-pointer ${
                        previewViewport === 'mobile'
                          ? 'bg-zinc-800 text-white'
                          : 'text-zinc-500 hover:text-zinc-200'
                      }`}
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setIframeKey((k) => k + 1)}
                    aria-label="Reload preview"
                    className="p-2 rounded-lg border border-zinc-800 text-zinc-300 hover:text-white hover:bg-zinc-800 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>

                  <a
                    href={sitePath}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Chrome Tab</span>
                  </a>
                </div>
              </div>

              <div className="p-3 bg-[#09090B] flex justify-center">
                <iframe
                  key={`${liveDep.id}-${iframeKey}`}
                  title={`Website Output for ${primaryUrl}`}
                  src={liveDep.previewPath}
                  className={`bg-[#09090B] rounded-lg border border-zinc-800 transition-all ${
                    previewViewport === 'mobile' ? 'w-[390px] h-[540px]' : 'w-full h-[520px]'
                  }`}
                />
              </div>
            </div>
          )}

          {/* Tab 3: Automated Test Suites */}
          {activeTab === 'tests' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-zinc-400">
                  Automated integrity, secret leak, and edge performance assertions executed against the artifact bundle.
                </p>
                <button
                  type="button"
                  disabled={runningTests}
                  onClick={() => void handleRerunTests()}
                  className="px-3 py-1.5 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{runningTests ? 'Running...' : 'Re-run Test Suite'}</span>
                </button>
              </div>

              {liveDep.testSuites.length === 0 ? (
                <div className="border border-zinc-800 bg-[#111114] rounded-xl p-8 text-center text-xs text-zinc-400">
                  Automated tests execute during the Testing pipeline stage.
                </div>
              ) : (
                <div className="space-y-4">
                  {liveDep.testSuites.map((suite) => (
                    <div
                      key={suite.suite}
                      className="border border-zinc-800 bg-[#111114] rounded-xl overflow-hidden"
                    >
                      <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between">
                        <span className="text-sm font-medium text-zinc-100">{suite.suite}</span>
                        <span className="text-xs font-mono tabular-nums text-zinc-400">
                          {suite.passed} passed · {suite.failed} failed · {suite.durationMs}ms
                        </span>
                      </div>
                      <div className="divide-y divide-zinc-800/70">
                        {suite.checks.map((chk) => (
                          <div
                            key={chk.name}
                            className="px-4 py-2.5 flex items-center justify-between gap-4 text-xs"
                          >
                            <div className="flex items-center gap-2 text-zinc-200">
                              {chk.status === 'passed' ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                              ) : (
                                <XCircle className="w-4 h-4 text-red-500 shrink-0" />
                              )}
                              <span>{chk.name}</span>
                            </div>
                            <span className="font-mono text-zinc-400">{chk.detail}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
