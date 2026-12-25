import React, { useState } from 'react';
import { Lock, ShieldCheck, Loader2, AlertCircle } from 'lucide-react';
import { setAuthToken } from '../lib/api';

interface AuthGateProps {
  setupRequired: boolean;
  envOverride: boolean;
  onAuthenticated: (token: string) => void;
}

export function AuthGate({ setupRequired, envOverride, onAuthenticated }: AuthGateProps) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (setupRequired) {
      if (password.length < 8) {
        setError('Password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    } else if (!password) {
      setError('Please enter your password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const endpoint = setupRequired ? '/api/auth/setup' : '/api/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.token) {
        setError(data.error || 'Authentication failed.');
        return;
      }
      setAuthToken(data.token);
      setPassword('');
      setConfirmPassword('');
      onAuthenticated(data.token);
    } catch {
      setError('Could not reach the server. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-mimo-bg flex flex-col items-center justify-center p-6 text-mimo-text">
      <div className="w-full max-w-md space-y-8">
        <header className="text-center">
          <div className="w-16 h-16 bg-mimo-bg border border-mimo-accent rounded-full flex items-center justify-center mx-auto mb-4 shadow-[0_0_20px_rgba(242,125,38,0.2)]">
            <div className="w-4 h-4 bg-mimo-accent rounded-full animate-pulse" />
          </div>
          <h1 className="text-4xl font-serif italic tracking-tight mb-2">bldr</h1>
          <p className="text-mimo-text-muted text-xs font-mono uppercase tracking-widest">
            {setupRequired ? 'First-Run Admin Setup' : 'Workspace Sign In'}
          </p>
        </header>

        <form
          onSubmit={handleSubmit}
          className="bg-mimo-panel rounded-xl border border-mimo-border p-6 shadow-2xl space-y-5"
        >
          <div className="flex items-start gap-3 p-3 rounded-lg bg-mimo-bg/80 border border-mimo-border">
            {setupRequired ? (
              <ShieldCheck className="w-5 h-5 text-mimo-accent shrink-0 mt-0.5" />
            ) : (
              <Lock className="w-5 h-5 text-mimo-accent shrink-0 mt-0.5" />
            )}
            <p className="text-xs text-mimo-text-muted leading-relaxed">
              {setupRequired
                ? 'Set an admin password to protect workspace files, Git actions, and command execution. For production deployments, set BLDR_ADMIN_PASSWORD in your environment.'
                : envOverride
                ? 'Sign in with the configured BLDR_ADMIN_PASSWORD to access your workspace.'
                : 'Sign in with your admin password to unlock workspace tools and approvals.'}
            </p>
          </div>

          <div className="space-y-3">
            <div className="space-y-1">
              <label
                htmlFor="bldr-auth-password"
                className="text-[9px] font-mono text-mimo-text-muted uppercase tracking-widest ml-1"
              >
                {setupRequired ? 'Create Admin Password' : 'Admin Password'}
              </label>
              <input
                id="bldr-auth-password"
                type="password"
                autoComplete={setupRequired ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={setupRequired ? 'Minimum 8 characters' : 'Enter password'}
                className="w-full px-4 py-3 bg-mimo-bg border border-mimo-border rounded-lg focus:outline-none focus:border-mimo-accent transition-all text-sm font-mono text-mimo-text"
                autoFocus
              />
            </div>

            {setupRequired && (
              <div className="space-y-1">
                <label
                  htmlFor="bldr-auth-confirm"
                  className="text-[9px] font-mono text-mimo-text-muted uppercase tracking-widest ml-1"
                >
                  Confirm Password
                </label>
                <input
                  id="bldr-auth-confirm"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full px-4 py-3 bg-mimo-bg border border-mimo-border rounded-lg focus:outline-none focus:border-mimo-accent transition-all text-sm font-mono text-mimo-text"
                />
              </div>
            )}
          </div>

          {error && (
            <div className="flex items-center gap-2 text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-3.5 bg-mimo-accent text-mimo-bg rounded-full font-bold uppercase text-xs tracking-widest hover:opacity-90 active:scale-[0.98] transition-all disabled:opacity-40 flex items-center justify-center gap-2"
          >
            {isSubmitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : setupRequired ? (
              'Claim Admin Access'
            ) : (
              'Unlock Workspace'
            )}
          </button>

          <p className="text-[10px] font-mono text-mimo-text-muted/70 text-center">
            Session token is kept in memory only and clears on page refresh.
          </p>
        </form>
      </div>
    </div>
  );
}
