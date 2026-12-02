import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { QuotaBar } from '../components/ui';
import { useAuth } from '../features/auth/AuthContext';
import {
  ChatComposer,
  ChatHistorySidebar,
  ChatMessageList,
  GeminiSparkleIcon,
  buildChatPageContext,
  getQuickPromptsForPath,
  useChatConversationDetail,
  useChatConversations,
  useChatQuota,
  useDeleteChatConversation,
  useRenameChatConversation,
  useSendChatMessage,
} from '../features/chat';
import { useToast } from '../lib/toast';

export default function ChatPage() {
  const { user, isAuthReady } = useAuth();
  const { push } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const urlConvId = searchParams.get('c');
  const [activeConversationId, setActiveConversationId] = useState<string | null>(urlConvId);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [pendingMessage, setPendingMessage] = useState<string | null>(null);
  const prevUserIdRef = useRef<string | undefined>(user?.id);

  // Keep state synced when navigating via ?c=... (e.g. from Floating Widget "Mở rộng")
  useEffect(() => {
    setActiveConversationId(urlConvId);
  }, [urlConvId]);

  // Reset conversation state whenever user switches account via RoleSwitcher
  useEffect(() => {
    if (prevUserIdRef.current !== user?.id) {
      prevUserIdRef.current = user?.id;
      setActiveConversationId(null);
      setDraft('');
      setPendingMessage(null);
      setSearchParams({}, { replace: true });
    }
  }, [user?.id, setSearchParams]);

  const enabled = Boolean(user && isAuthReady);
  const quotaQuery = useChatQuota(user?.id, user?.plan, enabled);
  const conversationsQuery = useChatConversations(user?.id, enabled);
  const detailQuery = useChatConversationDetail(
    user?.id,
    activeConversationId,
    Boolean(enabled && activeConversationId)
  );

  const sendMutation = useSendChatMessage(user?.id, user?.plan);
  const renameMutation = useRenameChatConversation(user?.id);
  const deleteMutation = useDeleteChatConversation(user?.id);

  const quickPrompts = useMemo(() => getQuickPromptsForPath('/chat'), []);

  const selectConversation = (id: string | null) => {
    setActiveConversationId(id);
    setMobileHistoryOpen(false);
    if (id) {
      setSearchParams({ c: id }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  };

  const handleSend = async (text: string) => {
    if (!user || sendMutation.isPending) return;
    setDraft('');
    setPendingMessage(text);

    try {
      const res = await sendMutation.mutateAsync({
        content: text,
        ...(activeConversationId ? { conversationId: activeConversationId } : {}),
        context: buildChatPageContext('/chat', 'Trợ lý AI Gemini'),
      });
      if (res.conversation.id !== activeConversationId) {
        selectConversation(res.conversation.id);
      }
    } catch (err: any) {
      setDraft(text);
      push(err?.message || 'Không thể gửi tin nhắn tới Trợ lý AI Gemini', 'error');
    } finally {
      setPendingMessage(null);
    }
  };

  const handleRename = async (id: string, title: string) => {
    try {
      await renameMutation.mutateAsync({ conversationId: id, title });
      push('Đã đổi tên cuộc trò chuyện', 'success');
    } catch (err: any) {
      push(err?.message || 'Không thể đổi tên cuộc trò chuyện', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    const wasActive = activeConversationId === id;
    if (wasActive) {
      selectConversation(null);
    }
    try {
      await deleteMutation.mutateAsync(id);
      push('Đã xoá cuộc trò chuyện', 'info');
    } catch (err: any) {
      if (wasActive) {
        selectConversation(id);
      }
      push(err?.message || 'Không thể xoá cuộc trò chuyện', 'error');
    }
  };

  const conversations = conversationsQuery.data ?? [];
  const activeSummary = conversations.find((c) => c.id === activeConversationId);
  const activeTitle =
    detailQuery.data?.title ?? activeSummary?.title ?? 'Cuộc trò chuyện mới';
  const messages = activeConversationId ? (detailQuery.data?.messages ?? []) : [];
  const quota = quotaQuery.data;

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white">
      <div className="min-h-0 flex-1">
        <ChatHistorySidebar
          conversations={conversations}
          activeId={activeConversationId}
          isLoading={conversationsQuery.isLoading}
          onSelect={(id) => selectConversation(id)}
          onNewChat={() => selectConversation(null)}
          onRename={handleRename}
          onDelete={handleDelete}
        />
      </div>

      {/* Quota Summary Card */}
      <div className="border-t border-border bg-surface/70 p-3">
        {quota ? (
          <div className="space-y-2">
            <QuotaBar
              used={quota.used}
              limit={quota.isUnlimited ? Infinity : quota.limit}
              label="Lượt hỏi Gemini hôm nay"
            />
            {!quota.isUnlimited && (
              <Link
                to="/pricing"
                className="inline-block text-xs font-semibold text-primary hover:underline"
              >
                Nâng cấp Premium không giới hạn →
              </Link>
            )}
          </div>
        ) : (
          <p className="text-xs text-slate-400">Đang tải hạn mức AI...</p>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-secondary text-white shadow-xs">
            <GeminiSparkleIcon className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-xl font-bold text-ink">Trợ lý AI Gemini</h1>
            <p className="text-xs text-slate-500">
              Hỏi đáp CNTT, phân tích code, ôn thi & lưu đồng bộ lịch sử hội thoại theo tài khoản.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setMobileHistoryOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-white px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface lg:hidden"
        >
          <span>☰</span>
          <span>Lịch sử ({conversations.length})</span>
        </button>
      </div>

      <div className="relative flex h-[calc(100vh-12.5rem)] min-h-[540px] overflow-hidden rounded-xl border border-border bg-white shadow-xs">
        {/* Desktop History Sidebar */}
        <aside className="hidden w-72 shrink-0 border-r border-border lg:block">
          {sidebarContent}
        </aside>

        {/* Mobile History Drawer */}
        {mobileHistoryOpen && (
          <div className="absolute inset-0 z-20 flex lg:hidden">
            <div className="w-72 max-w-[82%] border-r border-border bg-white shadow-xl">
              {sidebarContent}
            </div>
            <button
              type="button"
              aria-label="Đóng danh sách lịch sử"
              onClick={() => setMobileHistoryOpen(false)}
              className="flex-1 bg-slate-900/30"
            />
          </div>
        )}

        {/* Main Chat Area */}
        <section className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-border bg-white px-4 py-3">
            <div className="min-w-0">
              <h2 className="truncate text-sm font-bold text-ink">{activeTitle}</h2>
              {detailQuery.data?.contextPath && detailQuery.data.contextPath !== '/chat' && (
                <p className="truncate text-[11px] text-slate-400">
                  Ngữ cảnh gần nhất: {detailQuery.data.contextPath}
                </p>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {activeConversationId && (
                <button
                  type="button"
                  onClick={() => selectConversation(null)}
                  className="rounded-md border border-border-strong bg-white px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface"
                >
                  + Hội thoại mới
                </button>
              )}
            </div>
          </div>

          <ChatMessageList
            messages={messages}
            pendingUserMessage={pendingMessage}
            isSending={sendMutation.isPending}
            isLoading={Boolean(activeConversationId && detailQuery.isLoading)}
            quickPrompts={quickPrompts}
            onSelectQuickPrompt={handleSend}
          />

          <ChatComposer
            value={draft}
            onChange={setDraft}
            onSend={handleSend}
            isSending={sendMutation.isPending}
            quota={quota}
          />
        </section>
      </div>
    </div>
  );
}
