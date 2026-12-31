import { buildMemoSnippet, type StatsOverviewDto, type TagDto, type UserDto } from '@lemon/shared';
import { useQuery } from '@tanstack/react-query';
import React, { useState } from 'react';
import { ApiError, authApi, memosApi, statsApi } from '../api/client';
import { formatTimestamp } from '../lib/format';
import type { ComposerLinkItem } from './MemoComposer';

/* ---------- @ Link Picker Modal ---------- */
export const LinkPickerModal: React.FC<{
  open: boolean;
  selected: ComposerLinkItem[];
  onToggle: (item: ComposerLinkItem) => void;
  onClose: () => void;
}> = ({ open, selected, onToggle, onClose }) => {
  const [kw, setKw] = useState('');
  const { data } = useQuery({
    queryKey: ['link-picker', kw],
    queryFn: () => memosApi.list({ q: kw.trim() || undefined, limit: 25 }),
    enabled: open,
  });

  if (!open) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-xl overflow-hidden"
        style={{
          backgroundColor: 'var(--fl-popover)',
          border: '1px solid var(--fl-border)',
          boxShadow: 'var(--fl-popover-shadow)',
        }}
      >
        <div
          className="px-4 py-3 flex items-center justify-between"
          style={{ borderBottom: '1px solid var(--fl-border)' }}
        >
          <span className="font-semibold text-sm">@ 引用已有笔记（双向关联）</span>
          <button
            type="button"
            onClick={onClose}
            className="text-xs cursor-pointer"
            style={{ color: 'var(--fl-text-muted)' }}
          >
            关闭
          </button>
        </div>

        <div className="p-3" style={{ borderBottom: '1px solid var(--fl-border)' }}>
          <input
            type="text"
            autoFocus
            value={kw}
            onChange={(e) => setKw(e.target.value)}
            placeholder="搜索要引用的笔记..."
            className="w-full px-3 py-2 rounded-lg text-sm outline-none"
            style={{ backgroundColor: 'var(--fl-subtle)', color: 'var(--fl-text)' }}
          />
        </div>

        <div className="max-h-72 overflow-y-auto p-3 space-y-2">
          {data?.items.map((m) => {
            const picked = selected.some((s) => s.targetMemoId === m.id);
            const snippet = buildMemoSnippet(m.content, 85);
            return (
              <button
                key={m.id}
                type="button"
                onClick={() =>
                  onToggle({
                    targetMemoId: m.id,
                    linkType: 'reference',
                    snippet: buildMemoSnippet(m.content, 28),
                  })
                }
                className="w-full text-left p-2.5 rounded-lg text-xs space-y-1 cursor-pointer"
                style={{
                  backgroundColor: picked ? 'var(--fl-green-soft)' : 'var(--fl-subtle)',
                  border: `1px solid ${picked ? 'var(--fl-green)' : 'transparent'}`,
                }}
              >
                <div className="flex justify-between" style={{ color: 'var(--fl-text-muted)' }}>
                  <span className="tabular-nums">{formatTimestamp(m.createdAt)}</span>
                  <span>{picked ? '✓ 已引用' : '+ 引用'}</span>
                </div>
                <div style={{ color: 'var(--fl-text)' }}>{snippet}</div>
              </button>
            );
          })}
          {data && data.items.length === 0 && (
            <div className="py-6 text-center text-xs" style={{ color: 'var(--fl-text-muted)' }}>
              没有找到可引用的笔记
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* ---------- Image Lightbox Modal ---------- */
export const LightboxModal: React.FC<{
  image: { url: string; caption: string } | null;
  onClose: () => void;
}> = ({ image, onClose }) => {
  if (!image) return null;
  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/80 cursor-zoom-out"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-w-3xl w-full flex flex-col items-center gap-3"
      >
        <img
          src={image.url}
          alt={image.caption}
          className="max-h-[78vh] w-auto rounded-xl shadow-2xl"
        />
        <div className="flex items-center gap-3">
          <span className="text-xs text-white/80">{image.caption}</span>
          <button
            type="button"
            onClick={onClose}
            className="text-xs px-3 py-1 rounded bg-white/15 text-white cursor-pointer"
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  );
};

/* ---------- Monthly & Overview Stats Modal ---------- */
export const StatsModal: React.FC<{
  open: boolean;
  overview: StatsOverviewDto | undefined;
  tags: TagDto[];
  onClose: () => void;
  onSelectDate: (date: string) => void;
}> = ({ open, overview, tags, onClose, onSelectDate }) => {
  const now = new Date();
  const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const [month, setMonth] = useState(defaultMonth);

  const { data: monthly } = useQuery({
    queryKey: ['stats-monthly', month],
    queryFn: () => statsApi.monthly(month),
    enabled: open,
  });

  if (!open) return null;

  const topTags = [...tags].sort((a, b) => b.memoCount - a.memoCount).slice(0, 5);
  const maxTagCount = topTags[0]?.memoCount || 1;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl p-5 space-y-4"
        style={{
          backgroundColor: 'var(--fl-popover)',
          border: '1px solid var(--fl-border)',
          boxShadow: 'var(--fl-popover-shadow)',
        }}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold">记录统计</h2>
          <div className="flex items-center gap-2">
            <input
              type="month"
              value={month}
              onChange={(e) => e.target.value && setMonth(e.target.value)}
              className="text-xs px-2 py-1 rounded-md outline-none"
              style={{
                backgroundColor: 'var(--fl-subtle)',
                color: 'var(--fl-text)',
                border: '1px solid var(--fl-border)',
              }}
            />
            <button
              type="button"
              onClick={onClose}
              className="text-xs cursor-pointer"
              style={{ color: 'var(--fl-text-muted)' }}
            >
              ✕
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5 text-center">
          <div className="p-3 rounded-xl" style={{ backgroundColor: 'var(--fl-subtle)' }}>
            <div className="text-lg font-bold tabular-nums">{overview?.totalMemos ?? 0}</div>
            <div className="text-xs mt-0.5" style={{ color: 'var(--fl-text-muted)' }}>
              累计卡片
            </div>
          </div>
          <div className="p-3 rounded-xl" style={{ backgroundColor: 'var(--fl-subtle)' }}>
            <div className="text-lg font-bold tabular-nums">{overview?.totalChars ?? 0}</div>
            <div className="text-xs mt-0.5" style={{ color: 'var(--fl-text-muted)' }}>
              累计字数
            </div>
          </div>
          <div className="p-3 rounded-xl" style={{ backgroundColor: 'var(--fl-subtle)' }}>
            <div className="text-lg font-bold tabular-nums">{overview?.activeDays ?? 0}</div>
            <div className="text-xs mt-0.5" style={{ color: 'var(--fl-text-muted)' }}>
              活跃天数
            </div>
          </div>
        </div>

        {monthly && (
          <div className="space-y-2">
            <div
              className="flex items-center justify-between text-xs"
              style={{ color: 'var(--fl-text-secondary)' }}
            >
              <span>{monthly.month} 月度分布</span>
              <span className="tabular-nums">
                {monthly.memoCount} 条 · {monthly.charCount} 字
              </span>
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {monthly.dailyCounts.map((d) => {
                const lv =
                  d.count === 0 ? 0 : d.count === 1 ? 1 : d.count === 2 ? 2 : d.count === 3 ? 3 : 4;
                return (
                  <button
                    key={d.date}
                    type="button"
                    disabled={d.count === 0}
                    onClick={() => {
                      onSelectDate(d.date);
                      onClose();
                    }}
                    title={`${d.date}：${d.count} 条`}
                    className="h-7 rounded text-[11px] tabular-nums flex items-center justify-center cursor-pointer disabled:cursor-default"
                    style={{
                      backgroundColor: `var(--fl-heat-${lv})`,
                      color: lv >= 3 ? '#fff' : 'var(--fl-text-secondary)',
                    }}
                  >
                    {Number(d.date.slice(8))}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {topTags.length > 0 && (
          <div className="space-y-2 pt-1">
            <div className="text-xs font-medium" style={{ color: 'var(--fl-text-secondary)' }}>
              热门标签 Top 5
            </div>
            <div className="space-y-1.5 text-xs">
              {topTags.map((t) => (
                <div key={t.id} className="space-y-1">
                  <div className="flex justify-between">
                    <span>#{t.name}</span>
                    <span className="tabular-nums" style={{ color: 'var(--fl-text-muted)' }}>
                      {t.memoCount} 条
                    </span>
                  </div>
                  <div
                    className="w-full h-1.5 rounded-full overflow-hidden"
                    style={{ backgroundColor: 'var(--fl-subtle)' }}
                  >
                    <div
                      className="h-full rounded-full"
                      style={{
                        backgroundColor: 'var(--fl-green)',
                        width: `${Math.round((t.memoCount / maxTagCount) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

/* ---------- Settings & Change Password Modal ---------- */
export const SettingsModal: React.FC<{
  open: boolean;
  user: UserDto;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onLogout: () => void;
  onClose: () => void;
  onNotify: (msg: string) => void;
}> = ({ open, user, theme, onToggleTheme, onLogout, onClose, onNotify }) => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (!currentPassword || newPassword.length < 6) return;
    setSaving(true);
    try {
      await authApi.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      onNotify('密码已更新，请重新登录');
      onClose();
      onLogout();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : '修改密码失败');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl p-5 space-y-4"
        style={{
          backgroundColor: 'var(--fl-popover)',
          border: '1px solid var(--fl-border)',
          boxShadow: 'var(--fl-popover-shadow)',
        }}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold">Lemon · 设置</h2>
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
          className="p-3 rounded-xl text-xs space-y-1"
          style={{ backgroundColor: 'var(--fl-subtle)' }}
        >
          <div className="font-medium">当前账号：{user.displayName} ({user.username})</div>
          <div style={{ color: 'var(--fl-text-secondary)' }}>
            服务地址：{window.location.origin} · SQLite WAL
          </div>
        </div>

        <div
          className="p-3 rounded-xl text-xs flex items-center justify-between"
          style={{ backgroundColor: 'var(--fl-subtle)' }}
        >
          <span>外观主题（当前：{theme === 'dark' ? '深色' : '浅色'}）</span>
          <button
            type="button"
            onClick={onToggleTheme}
            className="px-3 py-1 rounded text-white font-medium cursor-pointer"
            style={{ backgroundColor: 'var(--fl-green)' }}
          >
            切换
          </button>
        </div>

        <form onSubmit={handleChangePassword} className="space-y-2.5 text-xs">
          <div className="font-medium">修改登录密码</div>
          <input
            type="password"
            placeholder="当前密码"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="w-full h-9 px-3 rounded-lg outline-none"
            style={{
              backgroundColor: 'var(--fl-bg)',
              border: '1px solid var(--fl-border)',
              color: 'var(--fl-text)',
            }}
          />
          <input
            type="password"
            placeholder="新密码（至少 6 位）"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="w-full h-9 px-3 rounded-lg outline-none"
            style={{
              backgroundColor: 'var(--fl-bg)',
              border: '1px solid var(--fl-border)',
              color: 'var(--fl-text)',
            }}
          />
          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={onLogout}
              className="px-3 py-1.5 rounded-lg text-red-500 cursor-pointer"
              style={{ backgroundColor: 'var(--fl-subtle)' }}
            >
              退出登录
            </button>
            <button
              type="submit"
              disabled={saving || !currentPassword || newPassword.length < 6}
              className="px-4 py-1.5 rounded-lg text-white font-medium cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--fl-green)' }}
            >
              {saving ? '更新中...' : '保存新密码'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
