import React from 'react';
import { BookOpen, Cpu, GitBranch, Lock, Server } from 'lucide-react';

/**
 * Developer Onboarding, System Architecture Diagram, Deployment Pipelines,
 * and REST / SSE API Endpoint Documentation.
 */
export const DocsArchitectureView: React.FC = () => {
  const endpoints = [
    {
      method: 'POST',
      path: '/api/auth/login',
      auth: 'Public',
      description: 'Authenticates email/password via scrypt; returns Bearer token or 2FA challenge.',
    },
    {
      method: 'POST',
      path: '/api/auth/2fa/enroll',
      auth: 'Bearer',
      description: 'Generates RFC 6238 Base32 TOTP secret and QR provisioning URI.',
    },
    {
      method: 'GET',
      path: '/api/oauth/github/url',
      auth: 'Developer+',
      description: 'Returns CSRF-protected GitHub OAuth authorize URL for popup sign-in.',
    },
    {
      method: 'POST',
      path: '/api/deployments/upload',
      auth: 'Developer+',
      description: 'Accepts multipart ZIP/files from mobile or desktop with Zip-Slip confinement.',
    },
    {
      method: 'POST',
      path: '/api/deployments/git',
      auth: 'Developer+',
      description: 'Triggers build, security scan, and multi-region propagation from GitHub/GitLab.',
    },
    {
      method: 'GET',
      path: '/api/deployments/:id/logs/stream',
      auth: 'Bearer',
      description: 'Server-Sent Events (SSE) live log stream for active build pipelines.',
    },
    {
      method: 'POST',
      path: '/api/domains/:id/verify',
      auth: 'Developer+',
      description: 'Executes live DNS CNAME/TXT lookup and provisions automated ACME TLS 1.3.',
    },
    {
      method: 'PATCH',
      path: '/api/regions/:id',
      auth: 'Admin+',
      description: 'Adjusts regional vCPU, RAM, DB read replicas, and connection pool quotas.',
    },
  ];

  return (
    <div className="space-y-8 max-w-5xl">
      {/* Architecture Diagram */}
      <section className="border border-zinc-800 bg-[#111114] rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Server className="w-4 h-4 text-[#EF4444]" />
          <h2 className="font-[Outfit] text-base font-semibold text-white">
            Multi-Region Platform Architecture
          </h2>
        </div>
        <p className="text-xs text-zinc-400">
          Traffic enters via TLS 1.3 Anycast PoPs, authenticates through the scrypt + TOTP 2FA control plane, and deploys isolated preview bundles across regional compute and read-replica database pools.
        </p>

        <div className="border border-zinc-800 bg-[#09090B] rounded-xl p-4 overflow-x-auto">
          <svg viewBox="0 0 880 260" className="w-full min-w-[680px] h-auto">
            <defs>
              <marker
                id="arrow"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#71717A" />
              </marker>
            </defs>

            {/* Layer 1: Clients & Sources */}
            <rect x="20" y="24" width="175" height="58" rx="8" fill="#111114" stroke="#27272A" />
            <text x="36" y="49" fill="#F4F4F5" fontSize="12" fontWeight="600">
              Mobile / Desktop Drop
            </text>
            <text x="36" y="67" fill="#A1A1AA" fontSize="10" fontFamily="monospace">
              ZIP + Multi-File Multipart
            </text>

            <rect x="20" y="102" width="175" height="58" rx="8" fill="#111114" stroke="#27272A" />
            <text x="36" y="127" fill="#F4F4F5" fontSize="12" fontWeight="600">
              GitHub & GitLab OAuth
            </text>
            <text x="36" y="145" fill="#A1A1AA" fontSize="10" fontFamily="monospace">
              Popup OAuth + Encrypted PAT
            </text>

            <rect x="20" y="180" width="175" height="58" rx="8" fill="#111114" stroke="#27272A" />
            <text x="36" y="205" fill="#F4F4F5" fontSize="12" fontWeight="600">
              End-User Edge Traffic
            </text>
            <text x="36" y="223" fill="#A1A1AA" fontSize="10" fontFamily="monospace">
              HTTPS / TLS 1.3 + HSTS
            </text>

            {/* Arrows to Control Plane */}
            <line x1="195" y1="53" x2="258" y2="108" stroke="#52525B" strokeWidth="1.5" markerEnd="url(#arrow)" />
            <line x1="195" y1="131" x2="258" y2="131" stroke="#52525B" strokeWidth="1.5" markerEnd="url(#arrow)" />
            <line x1="195" y1="209" x2="258" y2="155" stroke="#52525B" strokeWidth="1.5" markerEnd="url(#arrow)" />

            {/* Layer 2: Control Plane & Auth */}
            <rect x="262" y="45" width="190" height="170" rx="8" fill="#111114" stroke="#991B1B" strokeWidth="1.5" />
            <text x="278" y="72" fill="#EF4444" fontSize="11" fontFamily="monospace">
              CONTROL PLANE
            </text>
            <text x="278" y="94" fill="#F4F4F5" fontSize="13" fontWeight="600">
              Auth, RBAC & 2FA Gate
            </text>
            <text x="278" y="116" fill="#A1A1AA" fontSize="10" fontFamily="monospace">
              • scrypt + HMAC Bearer
            </text>
            <text x="278" y="134" fill="#A1A1AA" fontSize="10" fontFamily="monospace">
              • RFC 6238 TOTP Verify
            </text>
            <text x="278" y="152" fill="#A1A1AA" fontSize="10" fontFamily="monospace">
              • AES-256-GCM Secret Vault
            </text>
            <text x="278" y="170" fill="#A1A1AA" fontSize="10" fontFamily="monospace">
              • ACME DNS/TLS Manager
            </text>
            <text x="278" y="188" fill="#A1A1AA" fontSize="10" fontFamily="monospace">
              • SSE Telemetry Bus
            </text>

            {/* Arrows to Workers & Regions */}
            <line x1="452" y1="95" x2="515" y2="68" stroke="#52525B" strokeWidth="1.5" markerEnd="url(#arrow)" />
            <line x1="452" y1="165" x2="515" y2="192" stroke="#52525B" strokeWidth="1.5" markerEnd="url(#arrow)" />

            {/* Layer 3: Build Sandbox & Test Runner */}
            <rect x="520" y="24" width="165" height="92" rx="8" fill="#111114" stroke="#27272A" />
            <text x="536" y="48" fill="#F4F4F5" fontSize="12" fontWeight="600">
              Build & Test Sandbox
            </text>
            <text x="536" y="68" fill="#A1A1AA" fontSize="10" fontFamily="monospace">
              Zip-Slip Confinement
            </text>
            <text x="536" y="84" fill="#A1A1AA" fontSize="10" fontFamily="monospace">
              Secret & XSS Scanner
            </text>
            <text x="536" y="100" fill="#A1A1AA" fontSize="10" fontFamily="monospace">
              Instant Preview Bundle
            </text>

            {/* Layer 3b: Multi-Region DB & Monitoring */}
            <rect x="520" y="144" width="165" height="92" rx="8" fill="#111114" stroke="#27272A" />
            <text x="536" y="168" fill="#F4F4F5" fontSize="12" fontWeight="600">
              Observability & DB
            </text>
            <text x="536" y="188" fill="#A1A1AA" fontSize="10" fontFamily="monospace">
              Atomic WAL Persistence
            </text>
            <text x="536" y="204" fill="#A1A1AA" fontSize="10" fontFamily="monospace">
              P50/P95/P99 Histograms
            </text>
            <text x="536" y="220" fill="#A1A1AA" fontSize="10" fontFamily="monospace">
              Incident Error Tracker
            </text>

            <line x1="685" y1="70" x2="725" y2="118" stroke="#52525B" strokeWidth="1.5" markerEnd="url(#arrow)" />
            <line x1="685" y1="190" x2="725" y2="142" stroke="#52525B" strokeWidth="1.5" markerEnd="url(#arrow)" />

            {/* Layer 4: Multi-Region Edge PoPs */}
            <rect x="730" y="45" width="130" height="170" rx="8" fill="#111114" stroke="#27272A" />
            <text x="744" y="72" fill="#EF4444" fontSize="11" fontFamily="monospace">
              EDGE MESH
            </text>
            <text x="744" y="96" fill="#F4F4F5" fontSize="11" fontFamily="monospace">
              us-east-iad
            </text>
            <text x="744" y="116" fill="#F4F4F5" fontSize="11" fontFamily="monospace">
              eu-central-fra
            </text>
            <text x="744" y="136" fill="#F4F4F5" fontSize="11" fontFamily="monospace">
              ap-northeast-tyo
            </text>
            <text x="744" y="156" fill="#A1A1AA" fontSize="11" fontFamily="monospace">
              us-west-sjc
            </text>
            <text x="744" y="182" fill="#10B981" fontSize="10" fontFamily="monospace">
              Low-Latency Failover
            </text>
          </svg>
        </div>
      </section>

      {/* Onboarding Pillars */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="border border-zinc-800 bg-[#111114] rounded-xl p-5 space-y-2">
          <GitBranch className="w-4 h-4 text-[#EF4444]" />
          <h3 className="text-sm font-semibold text-white">Deployment Pipeline Stages</h3>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Every GitHub, GitLab, or phone upload runs through 5 deterministic stages: Acquire (signature/path validation), Build (framework detection & normalization), Test (integrity, credential leak, and XSS static checks), Propagate (multi-region bundle sync), and Preview Serving.
          </p>
        </div>

        <div className="border border-zinc-800 bg-[#111114] rounded-xl p-5 space-y-2">
          <Lock className="w-4 h-4 text-[#EF4444]" />
          <h3 className="text-sm font-semibold text-white">Security & Compliance Model</h3>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Passwords use salted scrypt hashing. Sessions use HMAC-SHA256 Bearer tokens stored strictly in memory. OAuth tokens, TOTP secrets, and environment variables are AES-256-GCM encrypted at rest with full RBAC enforcement across all endpoints.
          </p>
        </div>

        <div className="border border-zinc-800 bg-[#111114] rounded-xl p-5 space-y-2">
          <Cpu className="w-4 h-4 text-[#EF4444]" />
          <h3 className="text-sm font-semibold text-white">Scalability & DB Replication</h3>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Configure regional compute quotas (vCPU/RAM), read-replica counts, and connection pool ceilings per PoP. Atomic write-and-rename persistence prevents state corruption during concurrent deployments.
          </p>
        </div>
      </div>

      {/* API Endpoint Reference */}
      <section className="border border-zinc-800 bg-[#111114] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center gap-2.5">
          <BookOpen className="w-4 h-4 text-[#EF4444]" />
          <div>
            <h2 className="font-[Outfit] text-base font-semibold text-white">
              REST & SSE API Reference
            </h2>
            <p className="text-xs text-zinc-400">
              All authenticated endpoints require an Authorization: Bearer header
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-800 text-[11px] text-zinc-400 font-medium">
                <th className="py-3 px-5">Method</th>
                <th className="py-3 px-5">Endpoint</th>
                <th className="py-3 px-5">Access</th>
                <th className="py-3 px-5">Behavior</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70 text-xs">
              {endpoints.map((ep) => (
                <tr key={ep.path} className="hover:bg-zinc-900/40">
                  <td className="py-3 px-5 font-mono font-semibold text-[#EF4444]">
                    {ep.method}
                  </td>
                  <td className="py-3 px-5 font-mono text-zinc-100">{ep.path}</td>
                  <td className="py-3 px-5 font-mono text-zinc-400">{ep.auth}</td>
                  <td className="py-3 px-5 text-zinc-300">{ep.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
