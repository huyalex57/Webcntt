import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { useToast } from '../../../lib/toast';
import {
  useChatConversationDetail,
  useChatConversations,
  useChatQuota,
  useSendChatMessage,
} from '../api';
import { buildChatPageContext, getQuickPromptsForPath } from '../quick-prompts';
import { ChatComposer } from './ChatComposer';
import { ChatMessageList, GeminiSparkleIcon } from './ChatMessageList';

export function GeminiChatWidget() {
  const { user, isAuthReady } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const { push } = useToast();

  const [isOpen, setIsOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [pendingMessage, setPendingMessage] = useState<string | null>(null);

  const isChatPage = location.pathname.startsWith('/chat');

  // Reset active conversation when switching accounts
  useEffect(() => {
    setActiveConversationId(null);
    setDraft('');
    setPendingMessage(null);
  }, [user?.id]);

  const queryEnabled = Boolean(isOpen && user && isAuthReady && !isChatPage);
  const quotaQuery = useChatQuota(user?.id, user?.plan, queryEnabled);
  const conversationsQuery = useChatConversations(user?.id, queryEnabled);
  const detailQuery = useChatConversationDetail(
    user?.id,
    activeConversationId,
    Boolean(queryEnabled && activeConversationId)
  );
  const sendMutation = useSendChatMessage(user?.id, user?.plan);

  const quickPrompts = useMemo(
    () => getQuickPromptsForPath(location.pathname),
    [location.pathname]
  );

  // Automatically hide floating widget on dedicated /chat page
  if (isChatPage) {
    return null;
  }

  const handleSend = async (text: string) => {
    if (!user || sendMutation.isPending) return;
    setDraft('');
    setPendingMessage(text);

    try {
      const res = await sendMutation.mutateAsync({
        content: text,
        ...(activeConversationId ? { conversationId: activeConversationId } : {}),
        context: buildChatPageContext(location.pathname, document.title),
      });
      setActiveConversationId(res.conversation.id);
    } catch (err: any) {
      setDraft(text);
      push(err?.message || 'Không thể gửi tin nhắn tới Trợ lý AI Gemini', 'error');
    } finally {
      setPendingMessage(null);
    }
  };

  const handleOpenFullPage = () => {
    setIsOpen(false);
    navigate(activeConversationId ? `/chat?c=${encodeURIComponent(activeConversationId)}` : '/chat');
  };

  const messages = activeConversationId ? (detailQuery.data?.messages ?? []) : [];

  return (
    <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end">
      {isOpen && (
        <section
          aria-label="Cửa sổ Trợ lý AI Gemini"
          className={`mb-3 flex flex-col overflow-hidden rounded-2xl border border-border bg-white shadow-2xl transition-all duration-200 w-[calc(100vw-2rem)] max-h-[calc(100vh-6rem)] ${
            isExpanded ? 'sm:w-[560px] h-[640px]' : 'sm:w-[400px] h-[540px]'
          }`}
        >
          {/* Widget Header */}
          <div className="flex items-center justify-between gap-2 bg-gradient-to-r from-primary to-secondary px-3.5 py-2.5 text-white">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/20">
                <GeminiSparkleIcon className="h-4 w-4 text-white" />
              </span>
              <div className="min-w-0 leading-tight">
                <h2 className="truncate text-sm font-bold">Trợ lý AI Gemini</h2>
                <p className="truncate text-[11px] text-white/80">Hỗ trợ học tập CNTT 24/7</p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              {user && (
                <>
                  <button
                    type="button"
                    onClick={() => setActiveConversationId(null)}
                    className="rounded-md px-2 py-1 text-xs font-medium text-white/90 hover:bg-white/15 hover:text-white"
                    title="Tạo cuộc trò chuyện mới"
                  >
                    + Mới
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenFullPage}
                    className="rounded-md px-2 py-1 text-xs font-medium text-white/90 hover:bg-white/15 hover:text-white"
                    title="Mở trang Trợ lý AI toàn màn hình"
                  >
                    Mở rộng ↗
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setIsExpanded((v) => !v)}
                className="hidden h-7 w-7 items-center justify-center rounded-md text-xs text-white/90 hover:bg-white/15 hover:text-white sm:inline-flex"
                title={isExpanded ? 'Thu nhỏ cửa sổ' : 'Phóng to cửa sổ'}
                aria-label={isExpanded ? 'Thu nhỏ cửa sổ chat' : 'Phóng to cửa sổ chat'}
              >
                {isExpanded ? '⊟' : '⊞'}
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-sm text-white/90 hover:bg-white/15 hover:text-white"
                title="Đóng cửa sổ chat"
                aria-label="Đóng cửa sổ chat"
              >
                ✕
              </button>
            </div>
          </div>

          {!user ? (
            /* Guest prompt */
            <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <GeminiSparkleIcon className="h-6 w-6" />
              </div>
              <h3 className="mt-3 text-base font-bold text-ink">
                Đăng nhập để trò chuyện với Gemini
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                Giải đáp bài tập CNTT, phân tích lỗi code và lưu đồng bộ lịch sử hỏi đáp giữa mọi thiết bị. Gói Free tặng sẵn <strong>10 lượt hỏi/ngày</strong>.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                <Link
                  to="/login"
                  onClick={() => setIsOpen(false)}
                  className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-dark"
                >
                  Đăng nhập ngay
                </Link>
                <Link
                  to="/register"
                  onClick={() => setIsOpen(false)}
                  className="rounded-lg border border-border-strong bg-white px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface"
                >
                  Đăng ký miễn phí
                </Link>
              </div>
            </div>
          ) : (
            <>
              {/* Quick conversation switcher when user has existing threads */}
              {(conversationsQuery.data?.length ?? 0) > 0 && (
                <div className="flex items-center gap-2 border-b border-border bg-surface px-3 py-1.5">
                  <label htmlFor="widget-conv-select" className="shrink-0 text-[11px] font-medium text-slate-500">
                    Hội thoại:
                  </label>
                  <select
                    id="widget-conv-select"
                    value={activeConversationId ?? ''}
                    onChange={(e) => setActiveConversationId(e.target.value || null)}
                    className="min-w-0 flex-1 truncate rounded border border-border bg-white px-2 py-1 text-xs text-ink focus:border-primary focus:outline-none"
                  >
                    <option value="">+ Cuộc trò chuyện mới</option>
                    {conversationsQuery.data?.map((conv) => (
                      <option key={conv.id} value={conv.id}>
                        {conv.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <ChatMessageList
                messages={messages}
                pendingUserMessage={pendingMessage}
                isSending={sendMutation.isPending}
                isLoading={Boolean(activeConversationId && detailQuery.isLoading)}
                quickPrompts={quickPrompts}
                onSelectQuickPrompt={handleSend}
                compact
              />

              <ChatComposer
                value={draft}
                onChange={setDraft}
                onSend={handleSend}
                isSending={sendMutation.isPending}
                quota={quotaQuery.data}
                placeholder="Hỏi Gemini về bài học, thuật toán, SQL, lỗi code..."
              />
            </>
          )}
        </section>
      )}

      {/* Floating Launcher Button */}
      <button
        type="button"
        onClick={() => setIsOpen((o) => !o)}
        aria-expanded={isOpen}
        aria-label={isOpen ? 'Thu gọn Trợ lý AI Gemini' : 'Mở Trợ lý AI Gemini'}
        className="group inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-primary to-secondary px-4 py-3 text-sm font-semibold text-white shadow-lg transition-all hover:scale-[1.02] hover:shadow-xl focus:outline-none focus:ring-2 focus:ring-primary/50"
      >
        <GeminiSparkleIcon className="h-4 w-4 transition-transform group-hover:rotate-12" />
        <span>{isOpen ? 'Thu gọn' : 'Trợ lý AI'}</span>
      </button>
    </div>
  );
}
