import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Database,
  Globe,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { api } from '../lib/api';
import type {
  AnalyticsResponse,
  Incident,
  LiveMonitoringResponse,
  Project,
  RegionConfig,
} from '../types';
import { AnalyticsCharts } from './AnalyticsCharts';

interface AnalyticsMonitoringViewProps {
  mode: 'analytics' | 'infrastructure' | 'incidents';
  projects: Project[];
  regions: RegionConfig[];
  incidents: Incident[];
  onRefresh: () => void;
}

/**
 * Combined Analytics, Multi-Region Cloud Allocation, Real-Time Server Monitoring,
 * and Automated Error Tracking / Incident Reporting views.
 */
export const AnalyticsMonitoringView: React.FC<AnalyticsMonitoringViewProps> = ({
  mode,
  projects,
  regions,
  incidents,
  onRefresh,
}) => {
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [liveMon, setLiveMon] = useState<LiveMonitoringResponse | null>(null);
  const [savingRegion, setSavingRegion] = useState<string | null>(null);
  const [expandedIncident, setExpandedIncident] = useState<string | null>(
    incidents[0]?.id || null
  );

  // New incident report state
  const [showReportForm, setShowReportForm] = useState(false);
  const [incTitle, setIncTitle] = useState('');
  const [incSeverity, setIncSeverity] = useState<Incident['severity']>('high');
  const [incRegion, setIncRegion] = useState('us-east-iad');
  const [incCode, setIncCode] = useState('ERR_EDGE_ORIGIN_502');
  const [incProject, setIncProject] = useState(projects[0]?.id || '');
  const [actionError, setActionError] = useState<string | null>(null);

  const fetchMetrics = async () => {
    try {
      const [aRes, mRes] = await Promise.all([api.getAnalytics(), api.getLiveMonitoring()]);
      setAnalytics(aRes);
      setLiveMon(mRes);
    } catch {
      // Handled gracefully
    }
  };

  useEffect(() => {
    void fetchMetrics();
    const timer = setInterval(() => void fetchMetrics(), 5000);
    return () => clearInterval(timer);
  }, []);

  const handleRegionUpdate = async (id: string, patch: Partial<RegionConfig>) => {
    setSavingRegion(id);
    setActionError(null);
    try {
      await api.updateRegion(id, patch);
      onRefresh();
      await fetchMetrics();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Region update requires Admin role');
    } finally {
      setSavingRegion(null);
    }
  };

  const handleCreateIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    try {
      await api.createIncident({
        title: incTitle,
        severity: incSeverity,
        region: incRegion,
        errorCode: incCode,
        projectId: incProject,
      });
      setIncTitle('');
      setShowReportForm(false);
      onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to log incident');
    }
  };

  const handleIncidentStatus = async (id: string, status: Incident['status']) => {
    setActionError(null);
    try {
      await api.updateIncident(id, { status });
      onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update incident');
    }
  };

  if (mode === 'analytics') {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="border border-zinc-800 bg-[#111114] rounded-xl p-5">
            <div className="text-xs text-zinc-400">Edge Requests (12h)</div>
            <div className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">
              {analytics ? analytics.summary.totalRequests.toLocaleString() : '—'}
            </div>
            <div className="mt-1 text-xs text-zinc-400 tabular-nums">
              {analytics ? `${analytics.summary.totalBandwidthGb} GB transferred` : 'Loading...'}
            </div>
          </div>

          <div className="border border-zinc-800 bg-[#111114] rounded-xl p-5">
            <div className="text-xs text-zinc-400">P95 Global Latency</div>
            <div className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">
              {analytics ? `${analytics.summary.avgP95Ms} ms` : '—'}
            </div>
            <div className="mt-1 text-xs text-emerald-400 tabular-nums">
              Error rate {analytics ? `${analytics.summary.errorRatePct}%` : '0.00%'}
            </div>
          </div>

          <div className="border border-zinc-800 bg-[#111114] rounded-xl p-5">
            <div className="text-xs text-zinc-400">Avg Session Duration</div>
            <div className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">
              {analytics
                ? `${Math.floor(analytics.summary.avgSessionSec / 60)}m ${
                    analytics.summary.avgSessionSec % 60
                  }s`
                : '—'}
            </div>
            <div className="mt-1 text-xs text-zinc-400 tabular-nums">
              Bounce rate {analytics ? `${analytics.summary.avgBounceRate}%` : '—'}
            </div>
          </div>

          <div className="border border-zinc-800 bg-[#111114] rounded-xl p-5">
            <div className="text-xs text-zinc-400">Client Device Split</div>
            <div className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">
              {analytics ? `${analytics.summary.mobileSharePct}%` : '—'}
              <span className="text-sm font-normal text-zinc-400"> Mobile</span>
            </div>
            <div className="mt-1 text-xs text-zinc-400 tabular-nums">
              {analytics ? `${analytics.summary.desktopSharePct}% Desktop` : '—'}
            </div>
          </div>
        </div>

        <AnalyticsCharts buckets={analytics?.buckets || []} />

        {/* Top Routes & Engagement Table */}
        <section className="border border-zinc-800 bg-[#111114] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">
                Top Routes & User Engagement Patterns
              </h3>
              <p className="text-xs text-zinc-400">
                Real-time route hit distribution, response latency, and exit engagement
              </p>
            </div>
            <button
              type="button"
              onClick={() => void fetchMetrics()}
              className="px-3 py-1.5 rounded-lg border border-zinc-800 text-xs text-zinc-300 hover:bg-zinc-900 flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-800 text-[11px] text-zinc-400 font-medium">
                  <th className="py-3 px-5">Route Path</th>
                  <th className="py-3 px-5 text-right">Requests</th>
                  <th className="py-3 px-5 text-right">Avg Latency</th>
                  <th className="py-3 px-5 text-right">Bounce Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70 text-xs font-mono tabular-nums">
                {(analytics?.topRoutes || []).map((route) => (
                  <tr key={route.path} className="hover:bg-zinc-900/40">
                    <td className="py-3 px-5 text-zinc-100">{route.path}</td>
                    <td className="py-3 px-5 text-right text-zinc-300">
                      {route.hits.toLocaleString()}
                    </td>
                    <td className="py-3 px-5 text-right text-emerald-400">
                      {route.avgLatencyMs} ms
                    </td>
                    <td className="py-3 px-5 text-right text-zinc-400">{route.bouncePct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    );
  }

  if (mode === 'infrastructure') {
    return (
      <div className="space-y-6">
        {/* Live Node.js & OS Telemetry */}
        <section className="border border-zinc-800 bg-[#111114] rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-zinc-800">
            <div className="flex items-center gap-2.5">
              <Activity className="w-4 h-4 text-[#EF4444]" />
              <div>
                <h2 className="font-[Outfit] text-base font-semibold text-white">
                  Live Control Plane Telemetry
                </h2>
                <p className="text-xs text-zinc-400 font-mono">
                  {liveMon
                    ? `${liveMon.server.hostname} · ${liveMon.server.platform} · ${liveMon.server.nodeVersion}`
                    : 'Sampling host runtime...'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void fetchMetrics()}
              className="px-3 py-1.5 rounded-lg border border-zinc-700 text-xs text-zinc-200 hover:bg-zinc-900 flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Sample Now</span>
            </button>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-4 pt-4 font-mono tabular-nums">
            <div>
              <div className="text-[11px] text-zinc-500">CPU Load (1m)</div>
              <div className="text-lg font-semibold text-white mt-1">
                {liveMon ? `${liveMon.server.loadAvg1m}` : '—'}
              </div>
              <div className="text-[11px] text-zinc-400">
                {liveMon ? `${liveMon.server.cpuCores} vCPU cores` : ''}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-zinc-500">System Memory</div>
              <div className="text-lg font-semibold text-white mt-1">
                {liveMon ? `${liveMon.server.systemMemUsedPct}%` : '—'}
              </div>
              <div className="text-[11px] text-zinc-400">Host RAM utilization</div>
            </div>
            <div>
              <div className="text-[11px] text-zinc-500">Runtime Heap / RSS</div>
              <div className="text-lg font-semibold text-white mt-1">
                {liveMon ? `${liveMon.server.heapUsedMb} MB` : '—'}
              </div>
              <div className="text-[11px] text-zinc-400">
                {liveMon ? `${liveMon.server.processRssMb} MB RSS` : ''}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-zinc-500">Event Loop P99</div>
              <div className="text-lg font-semibold text-emerald-400 mt-1">
                {liveMon ? `${liveMon.server.eventLoopP99Ms} ms` : '—'}
              </div>
              <div className="text-[11px] text-zinc-400">Non-blocking I/O</div>
            </div>
            <div>
              <div className="text-[11px] text-zinc-500">Process Uptime</div>
              <div className="text-lg font-semibold text-white mt-1">
                {liveMon ? `${liveMon.server.uptimeSec}s` : '—'}
              </div>
              <div className="text-[11px] text-zinc-400">
                {liveMon ? `${liveMon.activeDeployments} active builds` : ''}
              </div>
            </div>
          </div>
        </section>

        {actionError && (
          <div className="p-3 rounded-lg bg-[#991B1B]/15 border border-[#DC2626]/40 text-xs text-red-300">
            {actionError}
          </div>
        )}

        {/* Multi-Region Cloud & Database Allocation Matrix */}
        <section className="space-y-4">
          <div>
            <h2 className="font-[Outfit] text-base font-semibold text-white">
              Multi-Region Compute & Database Allocation
            </h2>
            <p className="text-xs text-zinc-400">
              Scale regional vCPU, RAM, PostgreSQL read replicas, and connection pooling per edge PoP
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {regions.map((reg) => (
              <div
                key={reg.id}
                className="border border-zinc-800 bg-[#111114] rounded-xl p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Globe
                      className={`w-4 h-4 ${reg.enabled ? 'text-[#EF4444]' : 'text-zinc-600'}`}
                    />
                    <div>
                      <div className="font-mono text-sm font-semibold text-white">
                        {reg.code} · <span className="text-zinc-400 font-normal">{reg.city}</span>
                      </div>
                      <div className="text-xs text-zinc-500">
                        {reg.providerZone} · RTT {reg.baseLatencyMs}ms
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={savingRegion === reg.id}
                    onClick={() => handleRegionUpdate(reg.id, { enabled: !reg.enabled })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer whitespace-nowrap ${
                      reg.enabled
                        ? 'bg-[#991B1B]/20 border-[#DC2626]/60 text-red-200'
                        : 'bg-[#09090B] border-zinc-800 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {reg.enabled ? 'Active Edge' : 'Standby'}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-[#09090B] border border-zinc-800/80 space-y-1.5">
                    <div className="flex items-center justify-between text-zinc-400">
                      <span className="flex items-center gap-1.5">
                        <Cpu className="w-3.5 h-3.5" /> Compute Quota
                      </span>
                      <span className="font-mono text-white tabular-nums">
                        {reg.vcpuAllocated} vCPU · {reg.memoryGbAllocated} GB
                      </span>
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={savingRegion === reg.id}
                        onClick={() =>
                          handleRegionUpdate(reg.id, {
                            vcpuAllocated: Math.max(2, reg.vcpuAllocated - 2),
                            memoryGbAllocated: Math.max(4, reg.memoryGbAllocated - 4),
                          })
                        }
                        className="px-2 py-1 rounded border border-zinc-800 hover:bg-zinc-800 text-zinc-300 cursor-pointer"
                      >
                        - Scale Down
                      </button>
                      <button
                        type="button"
                        disabled={savingRegion === reg.id}
                        onClick={() =>
                          handleRegionUpdate(reg.id, {
                            vcpuAllocated: Math.min(256, reg.vcpuAllocated + 4),
                            memoryGbAllocated: Math.min(1024, reg.memoryGbAllocated + 8),
                          })
                        }
                        className="px-2 py-1 rounded border border-zinc-800 hover:bg-zinc-800 text-zinc-200 cursor-pointer"
                      >
                        + Scale Up
                      </button>
                    </div>
                  </div>

                  <div className="p-3 rounded-lg bg-[#09090B] border border-zinc-800/80 space-y-1.5">
                    <div className="flex items-center justify-between text-zinc-400">
                      <span className="flex items-center gap-1.5">
                        <Database className="w-3.5 h-3.5" /> DB Replicas
                      </span>
                      <span className="font-mono text-white tabular-nums">
                        {reg.dbReadReplicas} nodes · {reg.dbPoolMax} pool
                      </span>
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={savingRegion === reg.id}
                        onClick={() =>
                          handleRegionUpdate(reg.id, {
                            dbReadReplicas: Math.max(0, reg.dbReadReplicas - 1),
                            dbPoolMax: Math.max(20, reg.dbPoolMax - 20),
                          })
                        }
                        className="px-2 py-1 rounded border border-zinc-800 hover:bg-zinc-800 text-zinc-300 cursor-pointer"
                      >
                        - Replica
                      </button>
                      <button
                        type="button"
                        disabled={savingRegion === reg.id}
                        onClick={() =>
                          handleRegionUpdate(reg.id, {
                            dbReadReplicas: Math.min(64, reg.dbReadReplicas + 1),
                            dbPoolMax: Math.min(10000, reg.dbPoolMax + 50),
                          })
                        }
                        className="px-2 py-1 rounded border border-zinc-800 hover:bg-zinc-800 text-zinc-200 cursor-pointer"
                      >
                        + Replica
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] font-mono text-zinc-500 tabular-nums pt-1">
                  <span>CPU Util: {reg.cpuUtilizationPct}%</span>
                  <span>Mem Util: {reg.memoryUtilizationPct}%</span>
                  <span>Auto-scale Max: {reg.autoScaleMaxInstances} pods</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    );
  }

  // Incidents & Automated Error Tracking
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-[Outfit] text-base font-semibold text-white">
            Automated Error Tracking & Incident Response
          </h2>
          <p className="text-xs text-zinc-400">
            Track runtime edge faults, inspect stack traces, and coordinate incident resolution
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowReportForm((v) => !v)}
          className="px-4 py-2 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Report Incident</span>
        </button>
      </div>

      {showReportForm && (
        <form
          onSubmit={handleCreateIncident}
          className="border border-zinc-800 bg-[#111114] rounded-xl p-5 grid grid-cols-1 md:grid-cols-12 gap-3"
        >
          <input
            type="text"
            required
            value={incTitle}
            onChange={(e) => setIncTitle(e.target.value)}
            placeholder="Incident summary (e.g. Elevated 502 rate on EU-Central edge ingress)"
            className="md:col-span-5 px-3 py-2 text-xs bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-[#DC2626]"
          />
          <input
            type="text"
            value={incCode}
            onChange={(e) => setIncCode(e.target.value)}
            placeholder="ERR_CODE"
            className="md:col-span-2 px-3 py-2 text-xs font-mono bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-[#DC2626]"
          />
          <select
            value={incSeverity}
            onChange={(e) => setIncSeverity(e.target.value as Incident['severity'])}
            className="md:col-span-2 px-3 py-2 text-xs bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100"
          >
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          <select
            value={incProject}
            onChange={(e) => setIncProject(e.target.value)}
            className="md:col-span-2 px-3 py-2 text-xs bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="md:col-span-1 px-3 py-2 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-white text-xs font-medium cursor-pointer"
          >
            Log
          </button>
        </form>
      )}

      {actionError && (
        <div className="p-3 rounded-lg bg-[#991B1B]/15 border border-[#DC2626]/40 text-xs text-red-300">
          {actionError}
        </div>
      )}

      <div className="border border-zinc-800 bg-[#111114] rounded-xl divide-y divide-zinc-800/80">
        {incidents.map((inc) => (
          <div key={inc.id} className="p-5 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div
                className="space-y-1 cursor-pointer"
                onClick={() =>
                  setExpandedIncident((cur) => (cur === inc.id ? null : inc.id))
                }
              >
                <div className="flex items-center gap-2.5">
                  {inc.status === 'resolved' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  ) : (
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 ${
                        inc.severity === 'critical' || inc.severity === 'high'
                          ? 'text-red-500'
                          : 'text-amber-400'
                      }`}
                    />
                  )}
                  <span className="text-sm font-semibold text-white">{inc.title}</span>
                </div>
                <div className="text-xs font-mono text-zinc-400 pl-6 tabular-nums">
                  {inc.id} · {inc.errorCode} · Severity: {inc.severity} · Status: {inc.status} ·{' '}
                  {inc.projectName} ({inc.region}) · {inc.occurrences} event(s)
                </div>
              </div>

              <div className="flex items-center gap-2 pl-6 lg:pl-0 shrink-0">
                {inc.status !== 'investigating' && inc.status !== 'resolved' && (
                  <button
                    type="button"
                    onClick={() => handleIncidentStatus(inc.id, 'investigating')}
                    className="px-3 py-1.5 rounded-lg border border-zinc-700 hover:border-zinc-500 text-xs text-zinc-200 cursor-pointer"
                  >
                    Investigate
                  </button>
                )}
                {inc.status !== 'resolved' ? (
                  <button
                    type="button"
                    onClick={() => handleIncidentStatus(inc.id, 'resolved')}
                    className="px-3 py-1.5 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-white text-xs font-medium cursor-pointer"
                  >
                    Mark Resolved
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleIncidentStatus(inc.id, 'open')}
                    className="px-3 py-1.5 rounded-lg border border-zinc-800 text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
                  >
                    Reopen
                  </button>
                )}
              </div>
            </div>

            {expandedIncident === inc.id && (
              <pre className="ml-6 p-3.5 rounded-lg bg-[#050507] border border-zinc-800 text-xs font-mono text-red-300/90 overflow-x-auto">
                {inc.stackTrace}
              </pre>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
