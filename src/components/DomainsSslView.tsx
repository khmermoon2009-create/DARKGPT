import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Globe,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { api } from '../lib/api';
import type { CustomDomain, DeployEnvironment, Project } from '../types';

interface DomainsSslViewProps {
  projects: Project[];
  domains: CustomDomain[];
  onRefresh: () => void;
}

/**
 * Custom Domains & Automated SSL Certificate Lifecycle Manager:
 * Supports adding hostnames, running live DNS CNAME/TXT verification lookups,
 * provisioning TLS 1.3 certificates, toggling HSTS, and renewing ACME certs.
 */
export const DomainsSslView: React.FC<DomainsSslViewProps> = ({
  projects,
  domains,
  onRefresh,
}) => {
  const [hostname, setHostname] = useState('');
  const [projectId, setProjectId] = useState(projects[0]?.id || '');
  const [environment, setEnvironment] = useState<DeployEnvironment>('production');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [lookupNotes, setLookupNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const handleAddDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusyId('add');
    try {
      await api.addDomain({
        domain: hostname,
        projectId: projectId || projects[0]?.id || '',
        environment,
      });
      setHostname('');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add custom domain');
    } finally {
      setBusyId(null);
    }
  };

  const handleVerifyDns = async (id: string, issueEdgeCert = false) => {
    setBusyId(id);
    setError(null);
    try {
      const res = await api.verifyDomain(id, issueEdgeCert);
      const { cnameMatch, txtMatch, resolvedRecords } = res.dnsLookup;
      if (res.domain.dnsVerified) {
        setLookupNotes((prev) => ({
          ...prev,
          [id]: 'DNS verified and TLS 1.3 certificate active.',
        }));
      } else {
        setLookupNotes((prev) => ({
          ...prev,
          [id]: `Live DNS lookup found ${resolvedRecords.length} record(s) (CNAME match: ${cnameMatch}, TXT match: ${txtMatch}). Add the DNS record below or issue an edge staging certificate.`,
        }));
      }
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'DNS verification failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleRenewSsl = async (id: string) => {
    setBusyId(id);
    try {
      await api.renewDomainSsl(id);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'SSL renewal failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleHsts = async (dom: CustomDomain) => {
    setBusyId(dom.id);
    try {
      await api.toggleDomainHsts(dom.id, !dom.hstsEnabled);
      onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await api.deleteDomain(id);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove domain');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Add Custom Domain Form */}
      <section className="border border-zinc-800 bg-[#111114] rounded-xl p-5 space-y-4">
        <div>
          <h2 className="font-[Outfit] text-base font-semibold text-white">
            Bind Custom Domain & Automated SSL
          </h2>
          <p className="text-xs text-zinc-400">
            Attach custom domains to any deployment environment with automated ACME TLS 1.3 provisioning and HSTS enforcement.
          </p>
        </div>

        <form onSubmit={handleAddDomain} className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <input
            type="text"
            required
            value={hostname}
            onChange={(e) => setHostname(e.target.value)}
            placeholder="api.yourdomain.com"
            className="md:col-span-5 px-3.5 py-2.5 text-sm font-mono bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-[#DC2626]"
          />
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className="md:col-span-3 px-3 py-2.5 text-xs bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-[#DC2626]"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select
            value={environment}
            onChange={(e) => setEnvironment(e.target.value as DeployEnvironment)}
            className="md:col-span-2 px-3 py-2.5 text-xs bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-[#DC2626]"
          >
            <option value="production">Production</option>
            <option value="staging">Staging</option>
            <option value="preview">Preview</option>
          </select>
          <button
            type="submit"
            disabled={busyId === 'add'}
            className="md:col-span-2 px-4 py-2.5 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-white text-xs font-medium flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Domain</span>
          </button>
        </form>

        {error && (
          <div className="p-3 rounded-lg bg-[#991B1B]/15 border border-[#DC2626]/40 text-xs text-red-300">
            {error}
          </div>
        )}
      </section>

      {/* Domains List */}
      <section className="border border-zinc-800 bg-[#111114] rounded-xl divide-y divide-zinc-800/80">
        {domains.length === 0 ? (
          <div className="p-10 text-center text-xs text-zinc-500">
            No custom domains configured yet. Add one above to issue an automated TLS 1.3 certificate.
          </div>
        ) : (
          domains.map((dom) => (
            <div key={dom.id} className="p-5 space-y-3">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2.5">
                    <Globe className="w-4 h-4 text-[#EF4444] shrink-0" />
                    <span className="font-mono text-sm font-semibold text-white">
                      {dom.domain}
                    </span>
                    <span className="text-xs font-mono text-zinc-400">
                      → {dom.projectName} · {dom.environment}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs pl-6">
                    {dom.sslStatus === 'active' ? (
                      <span className="flex items-center gap-1 text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Active {dom.tlsVersion}</span>
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-amber-400">
                        <Clock className="w-3.5 h-3.5" />
                        <span>Pending DNS Verification</span>
                      </span>
                    )}
                    <span className="text-zinc-500">·</span>
                    <span className="text-zinc-400">{dom.sslIssuer}</span>
                    {dom.sslStatus === 'active' && (
                      <>
                        <span className="text-zinc-500">·</span>
                        <span className="font-mono text-emerald-400 tabular-nums">
                          {dom.expiresAt
                            ? `Renews ${new Date(dom.expiresAt).toLocaleDateString()}`
                            : 'Perpetual Auto-Renew · Never Expires'}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pl-6 lg:pl-0">
                  <button
                    type="button"
                    disabled={busyId === dom.id}
                    onClick={() => handleToggleHsts(dom)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                      dom.hstsEnabled
                        ? 'border-emerald-700/60 text-emerald-300 bg-emerald-950/20'
                        : 'border-zinc-700 text-zinc-400'
                    }`}
                  >
                    <Lock className="w-3 h-3" />
                    <span>HSTS {dom.hstsEnabled ? 'On' : 'Off'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={busyId === dom.id}
                    onClick={() => handleVerifyDns(dom.id, false)}
                    className="px-3 py-1.5 rounded-lg border border-zinc-700 hover:border-zinc-500 text-xs font-medium text-zinc-200 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${busyId === dom.id ? 'animate-spin' : ''}`}
                    />
                    <span>Verify DNS</span>
                  </button>

                  {dom.sslStatus === 'active' ? (
                    <button
                      type="button"
                      disabled={busyId === dom.id}
                      onClick={() => handleRenewSsl(dom.id)}
                      className="px-3 py-1.5 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Renew Cert</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === dom.id}
                      onClick={() => handleVerifyDns(dom.id, true)}
                      className="px-3 py-1.5 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Provision Edge TLS</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={busyId === dom.id}
                    onClick={() => handleDelete(dom.id)}
                    aria-label="Remove custom domain"
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-zinc-800 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* DNS Records Guidance */}
              <div className="ml-6 p-3.5 rounded-lg bg-[#09090B] border border-zinc-800/80 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs font-mono">
                <div>
                  <span className="text-zinc-500">CNAME Record: </span>
                  <span className="text-zinc-200">{dom.domain}</span>
                  <span className="text-zinc-500"> → </span>
                  <span className="text-[#EF4444]">{dom.dnsTarget}</span>
                </div>
                <div>
                  <span className="text-zinc-500">TXT Record (_darkred-verify): </span>
                  <span className="text-zinc-200">{dom.verificationToken}</span>
                </div>
              </div>

              {lookupNotes[dom.id] && (
                <div className="ml-6 text-xs text-zinc-300">{lookupNotes[dom.id]}</div>
              )}
            </div>
          ))
        )}
      </section>
    </div>
  );
};
