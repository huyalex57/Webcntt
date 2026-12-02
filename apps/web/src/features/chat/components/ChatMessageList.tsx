import { useEffect, useRef } from 'react';
import type { ChatMessageDto } from '@devstudy/shared';
import { ChatMarkdown } from './ChatMarkdown';

export function GeminiSparkleIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 2C12.4 7.1 16.9 11.6 22 12c-5.1.4-9.6 4.9-10 10-.4-5.1-4.9-9.6-10-10 5.1-.4 9.6-4.9 10-10Z" />
    </svg>
  );
}

function formatMessageTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export interface ChatMessageListProps {
  messages: ChatMessageDto[];
  pendingUserMessage?: string | null;
  isSending?: boolean;
  isLoading?: boolean;
  quickPrompts: string[];
  onSelectQuickPrompt: (prompt: string) => void;
  compact?: boolean;
}

export function ChatMessageList({
  messages,
  pendingUserMessage,
  isSending = false,
  isLoading = false,
  quickPrompts,
  onSelectQuickPrompt,
  compact = false,
}: ChatMessageListProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, pendingUserMessage, isSending]);

  if (isLoading) {
    return (
      <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
        <div className="h-12 w-3/4 animate-pulse rounded-2xl bg-slate-200/70" />
        <div className="ml-auto h-10 w-2/3 animate-pulse rounded-2xl bg-primary/15" />
        <div className="h-20 w-5/6 animate-pulse rounded-2xl bg-slate-200/70" />
      </div>
    );
  }

  const isEmpty = messages.length === 0 && !pendingUserMessage;

  if (isEmpty) {
    return (
      <div className="flex flex-1 flex-col justify-center overflow-y-auto p-5">
        <div className="mx-auto max-w-md text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-secondary text-white shadow-sm">
            <GeminiSparkleIcon className="h-5 w-5" />
          </div>
          <h3 className={`mt-3 font-bold text-ink ${compact ? 'text-base' : 'text-lg'}`}>
            Xin chào! Mình là Trợ lý AI Gemini
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            Hỏi đáp kiến thức CNTT (CTDL, OOP, CSDL, Mạng, HĐH, Web), giải thích code lỗi hoặc tư vấn lộ trình học tập ngay trên DevStudy Hub.
          </p>

          <div className="mt-4 space-y-2 text-left">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Gợi ý câu hỏi nhanh
            </p>
            <div className="grid gap-2">
              {quickPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={isSending}
                  onClick={() => onSelectQuickPrompt(prompt)}
                  className="rounded-lg border border-border bg-white px-3 py-2 text-left text-xs font-medium text-ink transition-colors hover:border-secondary hover:bg-sky-50/60 hover:text-primary disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 space-y-4 overflow-y-auto bg-surface/60 p-4">
      {messages.map((msg) => {
        const isUser = msg.role === 'USER';
        return (
          <div
            key={msg.id}
            className={`flex items-start gap-2.5 ${isUser ? 'justify-end' : 'justify-start'}`}
          >
            {!isUser && (
              <div
                className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-secondary text-white shadow-xs"
                aria-hidden="true"
              >
                <GeminiSparkleIcon className="h-3.5 w-3.5" />
              </div>
            )}

            <div className={`max-w-[85%] ${isUser ? 'items-end' : 'items-start'} flex flex-col`}>
              <div
                className={
                  isUser
                    ? 'rounded-2xl rounded-br-sm bg-primary px-3.5 py-2.5 text-sm leading-relaxed text-white shadow-xs whitespace-pre-wrap break-words'
                    : 'rounded-2xl rounded-bl-sm border border-border bg-white px-3.5 py-2.5 shadow-xs'
                }
              >
                {isUser ? msg.content : <ChatMarkdown content={msg.content} />}
              </div>
              <div className="mt-1 flex items-center gap-2 px-1 text-[10px] text-slate-400">
                <span>{formatMessageTime(msg.createdAt)}</span>
                {!isUser && msg.modelName && (
                  <span className="font-mono text-[10px] text-slate-400">· {msg.modelName}</span>
                )}
              </div>
            </div>
          </div>
        );
      })}

      {pendingUserMessage && (
        <div className="flex items-start justify-end gap-2.5">
          <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-primary/90 px-3.5 py-2.5 text-sm leading-relaxed text-white shadow-xs whitespace-pre-wrap break-words">
            {pendingUserMessage}
          </div>
        </div>
      )}

      {isSending && (
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-secondary text-white shadow-xs">
            <GeminiSparkleIcon className="h-3.5 w-3.5 animate-pulse" />
          </div>
          <div className="rounded-2xl rounded-bl-sm border border-border bg-white px-3.5 py-2.5 shadow-xs">
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <span>Gemini đang suy nghĩ</span>
              <span className="inline-flex gap-0.5">
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-secondary [animation-delay:0ms]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-secondary [animation-delay:150ms]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-secondary [animation-delay:300ms]" />
              </span>
            </div>
          </div>
        </div>
      )}

      <div ref={bottomRef} />
    </div>
  );
}
