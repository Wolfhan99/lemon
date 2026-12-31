import type { UserDto } from '@lemon/shared';
import React, { useState } from 'react';
import { authApi } from '../api/client';
import { getStandaloneBrowserUrl, isEmbeddedWebview } from '../firebase';

interface LoginPageProps {
  onSuccess: (user: UserDto) => void;
}

const POPUP_FALLBACK_CODES = new Set([
  'auth/popup-blocked',
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/unauthorized-domain',
]);

export const LoginPage: React.FC<LoginPageProps> = ({ onSuccess }) => {
  const [error, setError] = useState<string | null>(null);
  const [showBrowserFallback, setShowBrowserFallback] = useState(() => isEmbeddedWebview());
  const [loading, setLoading] = useState(false);

  async function handleGoogleLogin() {
    setError(null);
    setLoading(true);
    try {
      const { user } = await authApi.signInGoogle();
      if (user) {
        onSuccess(user);
      }
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (POPUP_FALLBACK_CODES.has(code)) {
        setShowBrowserFallback(true);
      }
      setError(err instanceof Error ? err.message : 'Google 登录失败，请重试');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="min-h-screen flex items-center justify-center px-4"
      style={{ backgroundColor: 'var(--fl-bg)' }}
    >
      <div className="fl-card w-full max-w-[380px] p-8 space-y-6">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center gap-2">
            <span className="text-2xl font-bold tracking-tight" style={{ color: 'var(--fl-text)' }}>
              Lemon
            </span>
            <span
              className="text-[11px] font-semibold px-1.5 py-0.5 rounded"
              style={{ backgroundColor: '#323232', color: '#facc15' }}
            >
              CLOUD
            </span>
          </div>
          <p className="text-xs" style={{ color: 'var(--fl-text-muted)' }}>
            持续不断记录，意义自然浮现
          </p>
        </div>

        <div className="space-y-3">
          {error && (
            <div className="text-xs px-3 py-2 rounded-lg bg-red-500/10 text-red-500">{error}</div>
          )}

          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGoogleLogin()}
            className="w-full h-10 rounded-lg text-sm font-medium text-white transition-opacity disabled:opacity-60 cursor-pointer"
            style={{ backgroundColor: 'var(--fl-green)' }}
          >
            {loading ? '正在连接 Google...' : '使用 Google 账号登录'}
          </button>

          {showBrowserFallback && (
            <a
              href={getStandaloneBrowserUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="block w-full text-center text-xs py-2 rounded-lg underline"
              style={{ color: 'var(--fl-green-text)' }}
            >
              Open in Browser to Sign In
            </a>
          )}
        </div>
      </div>
    </div>
  );
};
