import React, { useState } from 'react';
import { Lock, ShieldCheck, Terminal, KeyRound, ArrowRight } from 'lucide-react';
import { api, setAuthToken } from '../lib/api';
import type { AuthUser } from '../types';

interface AuthGateProps {
  requiresFirstRunSetup: boolean;
  onAuthenticated: (user: AuthUser) => void;
}

/**
 * Handles first-run workspace owner claim (bootstrap) and authenticated sign-in
 * including RFC 6238 TOTP Two-Factor Authentication verification.
 */
export const AuthGate: React.FC<AuthGateProps> = ({
  requiresFirstRunSetup,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<'bootstrap' | 'login' | '2fa'>(
    requiresFirstRunSetup ? 'bootstrap' : 'login'
  );
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [challengeToken, setChallengeToken] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.bootstrapOwner({ name, email, password });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Workspace claim failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.login({ email, password });
      if (res.requiresTwoFactor && res.challengeToken) {
        setChallengeToken(res.challengeToken);
        setMode('2fa');
      } else if (res.token && res.user) {
        setAuthToken(res.token);
        onAuthenticated(res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerify2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.verifyLogin2FA({ challengeToken, code: totpCode });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid 2FA verification code');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex items-center justify-center p-6">
      <div className="w-full max-w-md border border-zinc-800 bg-[#111114] rounded-xl p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-lg bg-[#991B1B]/20 border border-[#991B1B]/60 flex items-center justify-center text-[#EF4444]">
            <Terminal className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-[Outfit] text-xl font-semibold tracking-tight text-white">
              DarkRed Terminal
            </h1>
            <p className="text-xs text-zinc-400">
              Multi-Region Deployment & Hosting Control Plane
            </p>
          </div>
        </div>

        {mode === 'bootstrap' && (
          <form onSubmit={handleBootstrap} className="space-y-4">
            <div className="pb-2 border-b border-zinc-800/80">
              <h2 className="text-base font-semibold text-zinc-100">
                Initialize Workspace Owner
              </h2>
              <p className="text-xs text-zinc-400 mt-1">
                First-run setup: claim the primary administrator account. Passwords are hashed with scrypt and you can enable TOTP 2FA immediately after entry.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Full Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alex Mercer"
                className="w-full px-3.5 py-2.5 text-sm bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-[#DC2626]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Administrator Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ops@company.dev"
                className="w-full px-3.5 py-2.5 text-sm bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-[#DC2626]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Master Password (min 8 characters)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full px-3.5 py-2.5 text-sm bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-[#DC2626]"
              />
            </div>

            {error && (
              <div className="p-3 rounded-lg bg-[#991B1B]/15 border border-[#DC2626]/40 text-xs text-red-300">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-white text-sm font-medium transition-colors disabled:opacity-50 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{submitting ? 'Claiming Workspace...' : 'Claim Owner Access'}</span>
            </button>
          </form>
        )}

        {mode === 'login' && (
          <form onSubmit={handleLogin} className="space-y-4">
            <div className="pb-2 border-b border-zinc-800/80">
              <h2 className="text-base font-semibold text-zinc-100">Operator Sign In</h2>
              <p className="text-xs text-zinc-400 mt-1">
                Authenticate with your workspace credentials. Accounts with 2FA enabled will prompt for a TOTP code.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ops@company.dev"
                className="w-full px-3.5 py-2.5 text-sm bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-[#DC2626]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Password
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full px-3.5 py-2.5 text-sm bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-[#DC2626]"
              />
            </div>

            {error && (
              <div className="p-3 rounded-lg bg-[#991B1B]/15 border border-[#DC2626]/40 text-xs text-red-300">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-white text-sm font-medium transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Lock className="w-4 h-4" />
              <span>{submitting ? 'Verifying...' : 'Sign In'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        )}

        {mode === '2fa' && (
          <form onSubmit={handleVerify2FA} className="space-y-4">
            <div className="pb-2 border-b border-zinc-800/80">
              <h2 className="text-base font-semibold text-zinc-100">
                Two-Factor Verification
              </h2>
              <p className="text-xs text-zinc-400 mt-1">
                Enter the 6-digit code from your authenticator app or a recovery backup code.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Authenticator or Backup Code
              </label>
              <input
                type="text"
                required
                autoFocus
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="123456"
                className="w-full px-3.5 py-2.5 text-center font-mono text-lg tracking-widest bg-[#09090B] border border-zinc-800 rounded-lg text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-[#DC2626]"
              />
            </div>

            {error && (
              <div className="p-3 rounded-lg bg-[#991B1B]/15 border border-[#DC2626]/40 text-xs text-red-300">
                {error}
              </div>
            )}

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                  setTotpCode('');
                }}
                className="px-4 py-2.5 rounded-lg border border-zinc-800 text-xs font-medium text-zinc-300 hover:bg-zinc-900 transition-colors cursor-pointer"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#991B1B] hover:bg-[#B91C1C] text-white text-sm font-medium transition-colors disabled:opacity-50 cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
                <span>{submitting ? 'Checking Code...' : 'Verify & Enter'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
