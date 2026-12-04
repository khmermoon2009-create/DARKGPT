import React, { useState } from 'react';
import {
  CheckCircle2,
  GitBranch,
  KeyRound,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { api } from '../lib/api';
import type {
  AuditLogEntry,
  AuthUser,
  OAuthConfigResponse,
  UserRole,
} from '../types';

interface TeamSecurityViewProps {
  currentUser: AuthUser;
  members: AuthUser[];
  auditLogs: AuditLogEntry[];
  oauthConfig: OAuthConfigResponse | null;
  onUserUpdated: (user: AuthUser) => void;
  onRefresh: () => void;
}

/**
 * Security & Team Collaboration Console:
 * - RFC 6238 TOTP Two-Factor Authentication enrollment & backup codes
 * - Linked GitHub / GitLab OAuth & token connections
 * - Team Role-Based Access Control (Owner / Admin / Developer / Viewer)
 * - Security Audit Log stream
 */
export const TeamSecurityView: React.FC<TeamSecurityViewProps> = ({
  currentUser,
  members,
  auditLogs,
  oauthConfig,
  onUserUpdated,
  onRefresh,
}) => {
  // 2FA state
  const [enrollData, setEnrollData] = useState<{
    secret: string;
    otpauthUri: string;
    qrDataUrl: string;
  } | null>(null);
  const [verifyCode, setVerifyCode] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [disablePass, setDisablePass] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [showDisableForm, setShowDisableForm] = useState(false);

  // Team invite state
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<UserRole>('developer');
  const [invitePass, setInvitePass] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleStartEnroll = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await api.enroll2FA();
      setEnrollData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start 2FA enrollment');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await api.verifyEnable2FA(verifyCode);
      setBackupCodes(res.backupCodes);
      setEnrollData(null);
      setVerifyCode('');
      onUserUpdated(res.user);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid 6-digit code');
    } finally {
      setBusy(false);
    }
  };

  const handleDisable2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await api.disable2FA(disablePass, disableCode);
      setShowDisableForm(false);
      setDisablePass('');
      setDisableCode('');
      onUserUpdated(res.user);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to disable 2FA');
    } finally {
      setBusy(false);
    }
  };

  const handleInviteMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.inviteMember({
        name: inviteName,
        email: inviteEmail,
        role: inviteRole,
        tempPassword: invitePass,
      });
      setInviteName('');
      setInviteEmail('');
      setInvitePass('');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invite failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRoleChange = async (id: string, role: UserRole) => {
    setError(null);
    try {
      await api.updateMemberRole(id, role);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Role update failed');
    }
  };

  const handleDisconnectGit = async (id: string) => {
    setError(null);
    try {
      await api.deleteIntegration(id);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove Git link');
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3 rounded-lg bg-[#991B1B]/15 border border-[#DC2626]/40 text-xs text-red-300">
          {error}
        </div>
      )}

      {/* Two-Factor Authentication Card */}
      <section className="border border-zinc-800 bg-[#111114] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {currentUser.totpEnabled ? (
              <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
            ) : (
              <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0" />
            )}
            <div>
              <h2 className="font-[Outfit] text-base font-semibold text-white">
                Two-Factor Authentication (RFC 6238 TOTP)
              </h2>
              <p className="text-xs text-zinc-400">
                {currentUser.totpEnabled
                  ? 'Hardware/Authenticator TOTP 2FA is active for your operator account.'
                  : 'Protect repository tokens and production deployments by requiring a 6-digit TOTP code at sign-in.'}
              </p>
            </div>
          </div>

          {!currentUser.totpEnabled && !enrollData && (
            <button
              type="button"
              disabled={busy}
              onClick={handleStartEnroll}
              className="px-4 py-2 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Enable 2FA</span>
            </button>
          )}

          {currentUser.totpEnabled && (
            <button
              type="button"
              onClick={() => setShowDisableForm((v) => !v)}
              className="px-3 py-1.5 rounded-lg border border-zinc-700 hover:border-red-600 text-xs text-zinc-300 cursor-pointer"
            >
              Manage / Disable 2FA
            </button>
          )}
        </div>

        {enrollData && (
          <div className="pt-4 border-t border-zinc-800 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
            <div className="md:col-span-4 flex flex-col items-center">
              <img
                src={enrollData.qrDataUrl}
                alt="Scan TOTP 2FA QR Code"
                referrerPolicy="no-referrer"
                className="w-44 h-44 rounded-lg border border-zinc-800"
              />
              <div className="mt-2 text-[11px] font-mono text-zinc-400 break-all text-center">
                Secret: {enrollData.secret}
              </div>
            </div>
            <form onSubmit={handleConfirm2FA} className="md:col-span-8 space-y-3">
              <div className="text-xs text-zinc-300 leading-relaxed">
                1. Scan the QR code with Google Authenticator, 1Password, or Authy.
                <br />
                2. Enter the 6-digit verification code below to activate 2FA and generate recovery backup codes.
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={verifyCode}
                  onChange={(e) => setVerifyCode(e.target.value)}
                  placeholder="000000"
                  className="w-40 px-3.5 py-2 text-center font-mono text-base tracking-widest bg-[#09090B] border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-[#DC2626]"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-white text-xs font-medium cursor-pointer"
                >
                  Verify & Activate
                </button>
              </div>
            </form>
          </div>
        )}

        {backupCodes && (
          <div className="p-4 rounded-lg bg-emerald-950/20 border border-emerald-700/40 space-y-2">
            <div className="text-xs font-semibold text-emerald-300">
              Save these one-time recovery codes in a secure vault:
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 font-mono text-xs text-zinc-100">
              {backupCodes.map((c) => (
                <div key={c} className="px-2 py-1.5 rounded bg-[#09090B] border border-zinc-800 text-center">
                  {c}
                </div>
              ))}
            </div>
          </div>
        )}

        {showDisableForm && (
          <form
            onSubmit={handleDisable2FA}
            className="pt-4 border-t border-zinc-800 grid grid-cols-1 sm:grid-cols-3 gap-3"
          >
            <input
              type="password"
              required
              value={disablePass}
              onChange={(e) => setDisablePass(e.target.value)}
              placeholder="Current password"
              className="px-3 py-2 text-xs bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100"
            />
            <input
              type="text"
              required
              value={disableCode}
              onChange={(e) => setDisableCode(e.target.value)}
              placeholder="Current 6-digit 2FA code"
              className="px-3 py-2 text-xs font-mono bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100"
            />
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg border border-red-700/60 text-red-300 hover:bg-red-950/30 text-xs font-medium cursor-pointer"
            >
              Confirm Disable 2FA
            </button>
          </form>
        )}
      </section>

      {/* Linked OAuth Git Integrations */}
      <section className="border border-zinc-800 bg-[#111114] rounded-xl p-5 space-y-4">
        <div>
          <h2 className="font-[Outfit] text-base font-semibold text-white">
            Linked Repository Platforms (GitHub & GitLab)
          </h2>
          <p className="text-xs text-zinc-400">
            OAuth tokens and Personal Access Tokens are encrypted at rest using AES-256-GCM.
          </p>
        </div>

        {oauthConfig && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs font-mono">
            <div className="p-3 rounded-lg bg-[#09090B] border border-zinc-800">
              <div className="text-zinc-400">GitHub OAuth Callback URL</div>
              <div className="text-zinc-200 mt-1 break-all">{oauthConfig.githubCallbackUrl}</div>
            </div>
            <div className="p-3 rounded-lg bg-[#09090B] border border-zinc-800">
              <div className="text-zinc-400">GitLab OAuth Callback URL</div>
              <div className="text-zinc-200 mt-1 break-all">{oauthConfig.gitlabCallbackUrl}</div>
            </div>
          </div>
        )}

        <div className="border border-zinc-800 rounded-lg divide-y divide-zinc-800/80 bg-[#09090B]">
          {!oauthConfig || oauthConfig.integrations.length === 0 ? (
            <div className="p-6 text-center text-xs text-zinc-500">
              No GitHub or GitLab accounts linked yet. Use New Deployment → GitHub/GitLab to authorize.
            </div>
          ) : (
            oauthConfig.integrations.map((intg) => (
              <div
                key={intg.id}
                className="px-4 py-3 flex items-center justify-between gap-4 text-xs"
              >
                <div className="flex items-center gap-3">
                  <GitBranch className="w-4 h-4 text-[#EF4444]" />
                  <div>
                    <div className="font-medium text-white">
                      {intg.provider.toUpperCase()} · @{intg.accountLogin}
                    </div>
                    <div className="font-mono text-zinc-500">
                      Scopes: {intg.scopes.join(', ')}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDisconnectGit(intg.id)}
                  className="p-1.5 rounded text-zinc-400 hover:text-red-400 hover:bg-zinc-800 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Team Collaboration & RBAC */}
      <section className="border border-zinc-800 bg-[#111114] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800">
          <h2 className="font-[Outfit] text-base font-semibold text-white">
            Team Collaboration & Role-Based Access Control
          </h2>
          <p className="text-xs text-zinc-400">
            Manage engineering team access across Owner, Admin, Developer, and Viewer privilege tiers
          </p>
        </div>

        {(currentUser.role === 'owner' || currentUser.role === 'admin') && (
          <form
            onSubmit={handleInviteMember}
            className="p-5 border-b border-zinc-800 grid grid-cols-1 md:grid-cols-12 gap-3 bg-[#0D0D10]"
          >
            <input
              type="text"
              required
              value={inviteName}
              onChange={(e) => setInviteName(e.target.value)}
              placeholder="Teammate name"
              className="md:col-span-3 px-3 py-2 text-xs bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100"
            />
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="teammate@company.dev"
              className="md:col-span-3 px-3 py-2 text-xs bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100"
            />
            <input
              type="password"
              required
              minLength={8}
              value={invitePass}
              onChange={(e) => setInvitePass(e.target.value)}
              placeholder="Initial password (8+ chars)"
              className="md:col-span-2 px-3 py-2 text-xs bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100"
            />
            <select
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as UserRole)}
              className="md:col-span-2 px-3 py-2 text-xs bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100"
            >
              <option value="developer">Developer</option>
              <option value="admin">Admin</option>
              <option value="viewer">Viewer</option>
            </select>
            <button
              type="submit"
              disabled={busy}
              className="md:col-span-2 px-3 py-2 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-white text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Add Member</span>
            </button>
          </form>
        )}

        <div className="divide-y divide-zinc-800/80">
          {members.map((m) => (
            <div
              key={m.id}
              className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={m.avatarUrl}
                  alt={m.name}
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-full object-cover border border-zinc-800 shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-sm font-medium text-white truncate">
                    {m.name} {m.id === currentUser.id && '(You)'}
                  </div>
                  <div className="text-xs font-mono text-zinc-400 truncate">
                    {m.email} · {m.totpEnabled ? '2FA Enabled' : '2FA Off'}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                {m.totpEnabled && (
                  <span className="flex items-center gap-1 text-xs text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" /> TOTP Verified
                  </span>
                )}
                <select
                  value={m.role}
                  disabled={currentUser.role !== 'owner' && currentUser.role !== 'admin'}
                  onChange={(e) => handleRoleChange(m.id, e.target.value as UserRole)}
                  className="px-3 py-1.5 text-xs font-mono bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100 capitalize disabled:opacity-60"
                >
                  <option value="owner">owner</option>
                  <option value="admin">admin</option>
                  <option value="developer">developer</option>
                  <option value="viewer">viewer</option>
                </select>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Audit Log */}
      <section className="border border-zinc-800 bg-[#111114] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800">
          <h3 className="text-sm font-semibold text-white">Security & Operations Audit Trail</h3>
          <p className="text-xs text-zinc-400">
            Immutable log of authentication, secret reveal, deployment, and RBAC changes
          </p>
        </div>
        <div className="max-h-72 overflow-y-auto divide-y divide-zinc-800/70 terminal-scroll">
          {auditLogs.map((log) => (
            <div
              key={log.id}
              className="px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs font-mono"
            >
              <div className="min-w-0">
                <span className="text-[#EF4444]">{log.action}</span>
                <span className="text-zinc-500"> · </span>
                <span className="text-zinc-200">{log.target}</span>
              </div>
              <div className="text-zinc-500 tabular-nums">
                {log.actorEmail} ({log.actorRole}) · {new Date(log.timestamp).toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
