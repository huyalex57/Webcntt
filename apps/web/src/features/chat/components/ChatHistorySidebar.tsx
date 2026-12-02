import { useState } from 'react';
import type { ChatConversationSummary } from '@devstudy/shared';

function formatRelativeDate(iso: string): string {
  try {
    const date = new Date(iso);
    const diffMin = Math.floor((Date.now() - date.getTime()) / 60_000);
    if (diffMin < 1) return 'Vừa xong';
    if (diffMin < 60) return `${diffMin} phút trước`;
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) return `${diffHours} giờ trước`;
    return date.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
  } catch {
    return '';
  }
}

export interface ChatHistorySidebarProps {
  conversations: ChatConversationSummary[];
  activeId: string | null;
  isLoading?: boolean;
  onSelect: (id: string) => void;
  onNewChat: () => void;
  onRename: (id: string, title: string) => Promise<void> | void;
  onDelete: (id: string) => Promise<void> | void;
}

export function ChatHistorySidebar({
  conversations,
  activeId,
  isLoading = false,
  onSelect,
  onNewChat,
  onRename,
  onDelete,
}: ChatHistorySidebarProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const startRename = (conv: ChatConversationSummary) => {
    setConfirmDeleteId(null);
    setEditingId(conv.id);
    setEditingTitle(conv.title);
  };

  const commitRename = async (id: string) => {
    const nextTitle = editingTitle.trim();
    if (!nextTitle) {
      setEditingId(null);
      return;
    }
    await onRename(id, nextTitle);
    setEditingId(null);
  };

  return (
    <div className="flex h-full flex-col">
      <div className="p-3 border-b border-border">
        <button
          type="button"
          onClick={onNewChat}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-dark"
        >
          <span>+</span>
          <span>Cuộc trò chuyện mới</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {isLoading ? (
          <div className="space-y-2 p-2">
            <div className="h-12 animate-pulse rounded-lg bg-slate-200/70" />
            <div className="h-12 animate-pulse rounded-lg bg-slate-200/70" />
            <div className="h-12 animate-pulse rounded-lg bg-slate-200/70" />
          </div>
        ) : conversations.length === 0 ? (
          <div className="px-3 py-8 text-center text-xs text-slate-400">
            Chưa có cuộc trò chuyện nào. Hãy gửi câu hỏi đầu tiên cho Gemini!
          </div>
        ) : (
          conversations.map((conv) => {
            const isActive = conv.id === activeId;
            const isEditing = editingId === conv.id;
            const isConfirmingDelete = confirmDeleteId === conv.id;

            return (
              <div
                key={conv.id}
                className={`group rounded-lg border p-2.5 transition-colors ${
                  isActive
                    ? 'border-primary/30 bg-primary/5'
                    : 'border-transparent hover:border-border hover:bg-surface'
                }`}
              >
                {isEditing ? (
                  <div className="space-y-1.5">
                    <input
                      type="text"
                      value={editingTitle}
                      maxLength={120}
                      autoFocus
                      onChange={(e) => setEditingTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void commitRename(conv.id);
                        } else if (e.key === 'Escape') {
                          setEditingId(null);
                        }
                      }}
                      className="w-full rounded border border-primary bg-white px-2 py-1 text-xs text-ink focus:outline-none"
                      aria-label="Đổi tên cuộc trò chuyện"
                    />
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded px-2 py-0.5 text-[11px] text-slate-500 hover:bg-slate-200/70"
                      >
                        Huỷ
                      </button>
                      <button
                        type="button"
                        onClick={() => void commitRename(conv.id)}
                        className="rounded bg-primary px-2 py-0.5 text-[11px] font-medium text-white hover:bg-primary-dark"
                      >
                        Lưu
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => onSelect(conv.id)}
                      className="block w-full text-left"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className={`line-clamp-1 text-xs font-semibold ${
                            isActive ? 'text-primary' : 'text-ink'
                          }`}
                        >
                          {conv.title}
                        </p>
                        <span className="shrink-0 text-[10px] text-slate-400">
                          {formatRelativeDate(conv.lastMessageAt)}
                        </span>
                      </div>
                      {conv.lastMessagePreview && (
                        <p className="mt-1 line-clamp-1 text-[11px] text-slate-500">
                          {conv.lastMessagePreview}
                        </p>
                      )}
                    </button>

                    <div className="mt-1.5 flex items-center justify-between text-[11px]">
                      <span className="text-[10px] text-slate-400">
                        {conv.messageCount} tin nhắn
                      </span>

                      {isConfirmingDelete ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded px-1.5 py-0.5 text-slate-500 hover:bg-slate-200/70"
                          >
                            Huỷ
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await onDelete(conv.id);
                              setConfirmDeleteId(null);
                            }}
                            className="rounded bg-red-600 px-1.5 py-0.5 font-medium text-white hover:bg-red-700"
                          >
                            Xoá
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={() => startRename(conv)}
                            className="rounded px-1.5 py-0.5 text-slate-500 hover:bg-slate-200/70 hover:text-ink"
                            title="Đổi tên hội thoại"
                          >
                            Đổi tên
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null);
                              setConfirmDeleteId(conv.id);
                            }}
                            className="rounded px-1.5 py-0.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                            title="Xoá hội thoại"
                          >
                            Xoá
                          </button>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
