import type { UserDto } from '@lemon/shared';
import React, { useState } from 'react';
import { authApi } from '../api/client';
import { formatAuthError, getStandaloneBrowserUrl, isEmbeddedWebview } from '../firebase';

interface EmailAuthModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (user: UserDto) => void;
}

const POPUP_FALLBACK_CODES = new Set([
  'auth/popup-blocked',
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/unauthorized-domain',
]);

export const EmailAuthModal: React.FC<EmailAuthModalProps> = ({ open, onClose, onSuccess }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showBrowserFallback, setShowBrowserFallback] = useState(() => isEmbeddedWebview());

  if (!open) return null;

  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setError('请输入有效的邮箱地址');
      return;
    }
    if (password.length < 6) {
      setError('密码至少需要 6 位字符');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const { user } =
        mode === 'register'
          ? await authApi.registerEmail(trimmed, password)
          : await authApi.signInEmail(trimmed, password);
      setPassword('');
      onSuccess(user);
      onClose();
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleLogin() {
    setError(null);
    setGoogleLoading(true);
    try {
      const { user } = await authApi.signInGoogle();
      if (user) {
        onSuccess(user);
        onClose();
      }
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (POPUP_FALLBACK_CODES.has(code)) {
        setShowBrowserFallback(true);
      }
      setError(formatAuthError(err));
    } finally {
      setGoogleLoading(false);
    }
  }

  const busy = loading || googleLoading;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[380px] rounded-2xl p-6 space-y-4"
        style={{
          backgroundColor: 'var(--fl-popover)',
          border: '1px solid var(--fl-border)',
          boxShadow: 'var(--fl-popover-shadow)',
        }}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-base font-bold">Lemon</span>
            <span
              className="text-[10px] font-semibold px-1.5 py-0.5 rounded"
              style={{ backgroundColor: '#323232', color: '#facc15' }}
            >
              CLOUD
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-xs cursor-pointer"
            style={{ color: 'var(--fl-text-muted)' }}
          >
            ✕
          </button>
        </div>

        <div
          className="grid grid-cols-2 p-1 rounded-lg text-xs font-medium"
          style={{ backgroundColor: 'var(--fl-subtle)' }}
        >
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className="py-1.5 rounded-md cursor-pointer transition-colors"
            style={{
              backgroundColor: mode === 'login' ? 'var(--fl-surface)' : 'transparent',
              color: mode === 'login' ? 'var(--fl-text)' : 'var(--fl-text-muted)',
            }}
          >
            邮箱登录
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className="py-1.5 rounded-md cursor-pointer transition-colors"
            style={{
              backgroundColor: mode === 'register' ? 'var(--fl-surface)' : 'transparent',
              color: mode === 'register' ? 'var(--fl-text)' : 'var(--fl-text-muted)',
            }}
          >
            注册新账号
          </button>
        </div>

        <form onSubmit={handleEmailSubmit} className="space-y-3 text-xs">
          <div className="space-y-1">
            <label className="block" style={{ color: 'var(--fl-text-secondary)' }}>
              邮箱
            </label>
            <input
              type="email"
              required
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              disabled={busy}
              className="w-full h-10 px-3 rounded-lg text-sm outline-none"
              style={{
                backgroundColor: 'var(--fl-bg)',
                border: '1px solid var(--fl-border-strong)',
                color: 'var(--fl-text)',
              }}
            />
          </div>

          <div className="space-y-1">
            <label className="block" style={{ color: 'var(--fl-text-secondary)' }}>
              密码
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'register' ? '设置登录密码（至少 6 位）' : '输入登录密码'}
              disabled={busy}
              className="w-full h-10 px-3 rounded-lg text-sm outline-none"
              style={{
                backgroundColor: 'var(--fl-bg)',
                border: '1px solid var(--fl-border-strong)',
                color: 'var(--fl-text)',
              }}
            />
          </div>

          {error && (
            <div className="text-xs px-3 py-2 rounded-lg bg-red-500/10 text-red-500">{error}</div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full h-10 rounded-lg text-sm font-medium text-white cursor-pointer disabled:opacity-60"
            style={{ backgroundColor: 'var(--fl-green)' }}
          >
            {loading
              ? mode === 'register'
                ? '注册中...'
                : '登录中...'
              : mode === 'register'
                ? '注册并登录'
                : '邮箱登录'}
          </button>
        </form>

        <div className="flex items-center gap-2 text-[11px]" style={{ color: 'var(--fl-text-muted)' }}>
          <div className="flex-1 h-px" style={{ backgroundColor: 'var(--fl-border)' }} />
          <span>或</span>
          <div className="flex-1 h-px" style={{ backgroundColor: 'var(--fl-border)' }} />
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => void handleGoogleLogin()}
          className="w-full h-9 rounded-lg text-xs font-medium cursor-pointer disabled:opacity-60"
          style={{
            backgroundColor: 'var(--fl-subtle)',
            color: 'var(--fl-text-secondary)',
          }}
        >
          {googleLoading ? '正在连接 Google...' : '使用 Google 账号登录'}
        </button>

        {showBrowserFallback && (
          <a
            href={getStandaloneBrowserUrl()}
            target="_blank"
            rel="noopener noreferrer"
            className="block text-center text-xs underline"
            style={{ color: 'var(--fl-green-text)' }}
          >
            Open in Browser to Sign In
          </a>
        )}
      </div>
    </div>
  );
};
