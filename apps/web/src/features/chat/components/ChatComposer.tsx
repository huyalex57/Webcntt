import { useEffect, useRef, type FormEvent, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import type { ChatQuotaSnapshot } from '@devstudy/shared';

export interface ChatComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: (text: string) => void;
  isSending?: boolean;
  quota?: ChatQuotaSnapshot | null;
  placeholder?: string;
}

const MAX_LENGTH = 4000;

export function ChatComposer({
  value,
  onChange,
  onSend,
  isSending = false,
  quota,
  placeholder = 'Nhập câu hỏi về CNTT, code hoặc bài học... (Enter để gửi, Shift+Enter xuống dòng)',
}: ChatComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const isQuotaExhausted = Boolean(quota && !quota.isUnlimited && quota.remaining <= 0);
  const trimmed = value.trim();
  const canSend = Boolean(trimmed.length > 0 && !isSending && !isQuotaExhausted);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [value]);

  const submit = () => {
    if (!canSend) return;
    onSend(trimmed);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <div className="border-t border-border bg-white p-3">
      {isQuotaExhausted && (
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <span>
            Bạn đã dùng hết <strong>{quota?.limit}/ngày</strong> lượt hỏi AI gói Free hôm nay.
          </span>
          <Link
            to="/pricing"
            className="font-semibold text-primary underline underline-offset-2 hover:text-primary-dark"
          >
            Nâng cấp Premium →
          </Link>
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex items-end gap-2">
        <textarea
          ref={textareaRef}
          rows={1}
          value={value}
          maxLength={MAX_LENGTH}
          disabled={isSending || isQuotaExhausted}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={
            isQuotaExhausted
              ? 'Bạn đã hết lượt hỏi hôm nay — nâng cấp Premium để tiếp tục không giới hạn'
              : placeholder
          }
          aria-label="Nội dung câu hỏi cho Trợ lý AI Gemini"
          className="max-h-[120px] min-h-[40px] flex-1 resize-none rounded-lg border border-border-strong bg-surface/60 px-3 py-2 text-sm text-ink placeholder:text-slate-400 focus:border-primary focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={!canSend}
          className="inline-flex h-10 shrink-0 items-center justify-center rounded-lg bg-primary px-3.5 text-sm font-medium text-white transition-colors hover:bg-primary-dark disabled:cursor-not-allowed disabled:opacity-50"
          aria-label="Gửi tin nhắn"
        >
          {isSending ? (
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
          ) : (
            'Gửi'
          )}
        </button>
      </form>

      <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-400">
        <div>
          {quota ? (
            quota.isUnlimited ? (
              <span className="font-medium text-tertiary">
                Premium · Không giới hạn lượt hỏi hôm nay
              </span>
            ) : (
              <span>
                Hạn mức Free: còn{' '}
                <strong className={quota.remaining <= 2 ? 'text-amber-600' : 'text-slate-600'}>
                  {quota.remaining}/{quota.limit}
                </strong>{' '}
                lượt hôm nay
              </span>
            )
          ) : (
            <span>Hỗ trợ định dạng Markdown & khối code</span>
          )}
        </div>
        {value.length > 3500 && (
          <span className="font-mono">
            {value.length}/{MAX_LENGTH}
          </span>
        )}
      </div>
    </div>
  );
}
