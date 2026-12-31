import type { MemoDto } from '@lemon/shared';
import { Menu } from 'lucide-react';
import React from 'react';
import { formatTimestamp } from '../lib/format';
import { RichMemoContent } from './RichMemoContent';

interface TrashViewProps {
  items: MemoDto[];
  loading: boolean;
  onOpenMobileSidebar: () => void;
  onRestore: (id: string) => void;
  onHardDelete: (id: string) => void;
  onEmptyTrash: () => void;
}

export const TrashView: React.FC<TrashViewProps> = ({
  items,
  loading,
  onOpenMobileSidebar,
  onRestore,
  onHardDelete,
  onEmptyTrash,
}) => {
  return (
    <div className="pt-2 pb-12">
      <div className="flex items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            className="md:hidden p-1.5 rounded-md"
            style={{ color: 'var(--fl-text-secondary)' }}
          >
            <Menu size={18} />
          </button>
          <div>
            <h1 className="text-[17px] font-bold tracking-tight">回收站</h1>
            <p className="text-xs mt-0.5" style={{ color: 'var(--fl-text-muted)' }}>
              已移入回收站的笔记可一键恢复或彻底清除
            </p>
          </div>
        </div>

        {items.length > 0 && (
          <button
            type="button"
            onClick={onEmptyTrash}
            className="px-3 py-1.5 rounded-lg text-xs text-red-500 cursor-pointer"
            style={{
              backgroundColor: 'var(--fl-surface)',
              border: '1px solid var(--fl-border)',
            }}
          >
            清空回收站
          </button>
        )}
      </div>

      {loading ? (
        <div className="fl-card p-10 text-center text-xs" style={{ color: 'var(--fl-text-muted)' }}>
          加载中...
        </div>
      ) : items.length === 0 ? (
        <div className="fl-card p-10 text-center text-xs" style={{ color: 'var(--fl-text-muted)' }}>
          回收站是空的
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((m) => (
            <div key={m.id} className="fl-card px-5 py-4 space-y-2">
              <div
                className="flex items-center justify-between text-xs"
                style={{ color: 'var(--fl-text-muted)' }}
              >
                <span className="tabular-nums">原创建于 {formatTimestamp(m.createdAt)}</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onRestore(m.id)}
                    className="px-2.5 py-1 rounded font-medium cursor-pointer"
                    style={{
                      backgroundColor: 'var(--fl-green-soft)',
                      color: 'var(--fl-green-text)',
                    }}
                  >
                    恢复
                  </button>
                  <button
                    type="button"
                    onClick={() => onHardDelete(m.id)}
                    className="px-2 py-1 rounded text-red-500 cursor-pointer"
                  >
                    彻底删除
                  </button>
                </div>
              </div>
              <div className="opacity-80">
                <RichMemoContent content={m.content} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
