import React, { useState } from 'react';
import { ApiError, authApi } from '../api/client';
import type { UserDto } from '@lemon/shared';

interface LoginPageProps {
  onSuccess: (user: UserDto) => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onSuccess }) => {
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const { user } = await authApi.login(username.trim(), password);
      onSuccess(user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '登录失败，请检查服务是否运行');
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
              VPS
            </span>
          </div>
          <p className="text-xs" style={{ color: 'var(--fl-text-muted)' }}>
            持续不断记录，意义自然浮现
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs" style={{ color: 'var(--fl-text-secondary)' }}>
              账号
            </label>
            <input
              type="text"
              required
              autoFocus
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="输入管理员用户名"
              className="w-full h-10 px-3 rounded-lg text-sm outline-none transition-colors"
              style={{
                backgroundColor: 'var(--fl-bg)',
                border: '1px solid var(--fl-border-strong)',
                color: 'var(--fl-text)',
              }}
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs" style={{ color: 'var(--fl-text-secondary)' }}>
              密码
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="输入登录密码"
              className="w-full h-10 px-3 rounded-lg text-sm outline-none transition-colors"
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
            disabled={loading}
            className="w-full h-10 rounded-lg text-sm font-medium text-white transition-opacity disabled:opacity-60 cursor-pointer"
            style={{ backgroundColor: 'var(--fl-green)' }}
          >
            {loading ? '登录中...' : '登录我的 Lemon'}
          </button>
        </form>
      </div>
    </div>
  );
};
