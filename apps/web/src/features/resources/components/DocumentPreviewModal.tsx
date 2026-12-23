import { useEffect, useState } from 'react';
import type { Resource } from '@devstudy/shared';
import { getAccessToken, refreshSession } from '../../../lib/api-client';
import { Button } from '../../../components/ui/Button';
import { Modal } from '../../../components/ui/Modal';

export const SUPPORTED_PREVIEW_EXTENSIONS = new Set([
  'pdf',
  'docx',
  'doc',
  'pptx',
  'txt',
  'png',
  'jpg',
  'jpeg',
]);

function extractExtension(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.split('?')[0].split('#')[0].trim();
  const lastSegment = cleaned.split('/').pop() || '';
  const dotIdx = lastSegment.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === lastSegment.length - 1) return null;
  return lastSegment.slice(dotIdx + 1).toLowerCase();
}

export function detectPreviewExtension(resource: Resource): string | null {
  if (!resource.fileKey && !resource.fileUrl) return null;

  const fromKey = extractExtension(resource.fileKey);
  if (fromKey && SUPPORTED_PREVIEW_EXTENSIONS.has(fromKey)) return fromKey;

  const fromUrl = extractExtension(resource.fileUrl);
  if (fromUrl && SUPPORTED_PREVIEW_EXTENSIONS.has(fromUrl)) return fromUrl;

  const fromFormat = resource.format?.trim().toLowerCase();
  if (fromFormat && fromFormat !== 'link' && SUPPORTED_PREVIEW_EXTENSIONS.has(fromFormat)) {
    return fromFormat;
  }

  return null;
}

/**
 * Strips scripts, iframes, inline event handlers, and unsafe URLs from HTML
 * produced by mammoth before rendering it into the DOM.
 */
function sanitizePreviewHtml(rawHtml: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml, 'text/html');

  const blockedTags = doc.querySelectorAll('script, iframe, object, embed, style, link, meta');
  blockedTags.forEach((el) => el.remove());

  const allElements = doc.body.querySelectorAll('*');
  allElements.forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const val = attr.value.trim().toLowerCase();
      if (name.startsWith('on')) {
        el.removeAttribute(attr.name);
      } else if (
        (name === 'href' || name === 'src') &&
        (val.startsWith('javascript:') || val.startsWith('vbscript:'))
      ) {
        el.removeAttribute(attr.name);
      }
    }
  });

  return doc.body.innerHTML;
}

type PreviewState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'pdf'; url: string; external?: boolean }
  | { kind: 'docx'; html: string; warnings: string[] }
  | { kind: 'text'; content: string }
  | { kind: 'image'; url: string }
  | { kind: 'external-embed'; embedUrl: string; rawUrl: string; label: string }
  | { kind: 'unsupported-inline'; ext: string; message: string }
  | { kind: 'error'; message: string };

export interface DocumentPreviewModalProps {
  open: boolean;
  onClose: () => void;
  resource: Resource;
  previewExt: string;
  onDownload?: () => void;
}

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1';
const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true';

export function DocumentPreviewModal({
  open,
  onClose,
  resource,
  previewExt,
  onDownload,
}: DocumentPreviewModalProps) {
  const [state, setState] = useState<PreviewState>({ kind: 'idle' });
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (!open) {
      setState({ kind: 'idle' });
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;
    const controller = new AbortController();

    async function fetchPreviewResponse(): Promise<Response> {
      const makeRequest = (token: string | null) =>
        fetch(`${API_BASE}/resources/${encodeURIComponent(resource.id)}/preview`, {
          method: 'GET',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          credentials: 'include',
          signal: controller.signal,
        });

      let res = await makeRequest(getAccessToken());
      if (res.status === 401) {
        try {
          const refreshed = await refreshSession();
          res = await makeRequest(refreshed.accessToken);
        } catch {
          // Keep original 401 response
        }
      }
      return res;
    }

    async function load() {
      setState({ kind: 'loading' });

      if (USE_MOCK) {
        setState({
          kind: 'unsupported-inline',
          ext: previewExt,
          message: 'Chế độ Mock không có tệp thật từ kho lưu trữ S3/MinIO để xem trước.',
        });
        return;
      }

      try {
        const res = await fetchPreviewResponse();
        if (cancelled) return;

        const contentType = (res.headers.get('content-type') || '').toLowerCase();

        if (contentType.includes('application/json')) {
          const json = await res.json().catch(() => null);
          if (!res.ok) {
            setState({
              kind: 'error',
              message: json?.error?.message || `Không thể tải bản xem trước (HTTP ${res.status})`,
            });
            return;
          }

          const extUrl: string | undefined = json?.data?.externalUrl;
          if (extUrl) {
            if (previewExt === 'png' || previewExt === 'jpg' || previewExt === 'jpeg') {
              setState({ kind: 'image', url: extUrl });
            } else if (previewExt === 'pdf') {
              setState({ kind: 'pdf', url: extUrl, external: true });
            } else {
              const gview = `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(extUrl)}`;
              setState({
                kind: 'external-embed',
                embedUrl: gview,
                rawUrl: extUrl,
                label: previewExt.toUpperCase(),
              });
            }
            return;
          }

          setState({ kind: 'error', message: 'Không nhận được dữ liệu xem trước từ máy chủ.' });
          return;
        }

        if (!res.ok) {
          setState({
            kind: 'error',
            message:
              res.status === 404
                ? 'Không tìm thấy tệp tài liệu trong kho lưu trữ.'
                : res.status === 403
                ? 'Bạn chưa có quyền xem trước tài liệu này.'
                : `Không thể tải bản xem trước tài liệu (HTTP ${res.status}).`,
          });
          return;
        }

        const buffer = await res.arrayBuffer();
        if (cancelled) return;

        if (buffer.byteLength === 0) {
          setState({ kind: 'error', message: 'Tệp tài liệu rỗng hoặc bị lỗi.' });
          return;
        }

        if (previewExt === 'pdf') {
          const blob = new Blob([buffer], { type: 'application/pdf' });
          objectUrl = URL.createObjectURL(blob);
          setState({ kind: 'pdf', url: objectUrl });
          return;
        }

        if (previewExt === 'docx') {
          const mammoth = await import('mammoth');
          const result = await mammoth.convertToHtml({ arrayBuffer: buffer });
          if (cancelled) return;
          const cleanHtml = sanitizePreviewHtml(result.value || '');
          if (!cleanHtml.trim()) {
            setState({
              kind: 'error',
              message: 'Tệp DOCX không có nội dung văn bản có thể hiển thị trực tiếp.',
            });
            return;
          }
          setState({
            kind: 'docx',
            html: cleanHtml,
            warnings: result.messages.map((m) => m.message),
          });
          return;
        }

        if (previewExt === 'txt') {
          const text = new TextDecoder('utf-8').decode(buffer);
          setState({ kind: 'text', content: text });
          return;
        }

        if (previewExt === 'png' || previewExt === 'jpg' || previewExt === 'jpeg') {
          const mime = previewExt === 'png' ? 'image/png' : 'image/jpeg';
          const blob = new Blob([buffer], { type: mime });
          objectUrl = URL.createObjectURL(blob);
          setState({ kind: 'image', url: objectUrl });
          return;
        }

        // Legacy .doc / .pptx stored locally cannot be rendered natively by browsers
        setState({
          kind: 'unsupported-inline',
          ext: previewExt,
          message: `Định dạng .${previewExt.toUpperCase()} không thể hiển thị trực tiếp trên trình duyệt khi lưu nội bộ. Bạn có thể tải tệp về máy để mở bằng Microsoft Office / LibreOffice.`,
        });
      } catch (err: any) {
        if (cancelled || err?.name === 'AbortError') return;
        setState({
          kind: 'error',
          message:
            err?.message ||
            'Đã xảy ra lỗi khi đọc hoặc hiển thị tệp tài liệu. Vui lòng thử lại hoặc tải xuống.',
        });
      }
    }

    void load();

    return () => {
      cancelled = true;
      controller.abort();
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [open, resource.id, previewExt, reloadTick]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Xem trước: ${resource.title} (.${previewExt.toUpperCase()})`}
      maxWidth="5xl"
    >
      {state.kind === 'loading' && (
        <div className="flex min-h-[320px] flex-col items-center justify-center gap-3 text-sm text-slate-600">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <p>Đang tải bản xem trước tài liệu…</p>
        </div>
      )}

      {state.kind === 'pdf' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Trình xem PDF trực tiếp</span>
            <a
              href={state.url}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-primary hover:underline"
            >
              Mở trong tab mới ↗
            </a>
          </div>
          <iframe
            src={state.url}
            title={`Xem trước ${resource.title}`}
            className="h-[72vh] w-full rounded-md border border-border bg-slate-100"
          />
        </div>
      )}

      {state.kind === 'docx' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Nội dung tài liệu Word (.DOCX) được hiển thị trực tiếp trên trình duyệt</span>
            {onDownload && (
              <button
                type="button"
                onClick={onDownload}
                className="font-medium text-primary hover:underline"
              >
                ↓ Tải bản gốc
              </button>
            )}
          </div>
          <div
            className="max-h-[72vh] overflow-y-auto rounded-md border border-border bg-white p-6 text-sm leading-relaxed text-slate-800 shadow-inner [&_h1]:mb-3 [&_h1]:text-xl [&_h1]:font-bold [&_h2]:mb-2 [&_h2]:mt-4 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:mb-2 [&_h3]:mt-3 [&_h3]:text-base [&_h3]:font-semibold [&_img]:my-3 [&_img]:max-w-full [&_li]:ml-5 [&_li]:list-disc [&_ol]:my-2 [&_p]:mb-2.5 [&_table]:my-3 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-slate-300 [&_td]:px-2.5 [&_td]:py-1.5 [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-50 [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:text-left [&_ul]:my-2"
            dangerouslySetInnerHTML={{ __html: state.html }}
          />
        </div>
      )}

      {state.kind === 'text' && (
        <pre className="max-h-[72vh] overflow-auto whitespace-pre-wrap rounded-md border border-border bg-slate-50 p-4 font-mono text-xs leading-relaxed text-slate-800">
          {state.content}
        </pre>
      )}

      {state.kind === 'image' && (
        <div className="flex max-h-[72vh] items-center justify-center overflow-auto rounded-md border border-border bg-slate-50 p-4">
          <img
            src={state.url}
            alt={resource.title}
            className="max-h-[68vh] max-w-full rounded object-contain"
          />
        </div>
      )}

      {state.kind === 'external-embed' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Xem trước tài liệu ngoài ({state.label})</span>
            <a
              href={state.rawUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-primary hover:underline"
            >
              Mở liên kết gốc ↗
            </a>
          </div>
          <iframe
            src={state.embedUrl}
            title={`Xem trước ${resource.title}`}
            className="h-[72vh] w-full rounded-md border border-border bg-slate-100"
          />
        </div>
      )}

      {state.kind === 'unsupported-inline' && (
        <div className="flex min-h-[220px] flex-col items-center justify-center gap-3 rounded-md border border-amber-200 bg-amber-50 p-6 text-center">
          <p className="max-w-lg text-sm text-amber-900">{state.message}</p>
          <div className="flex flex-wrap gap-2">
            {onDownload && <Button onClick={onDownload}>↓ Tải xuống để xem</Button>}
            <Button variant="outline" onClick={onClose}>
              Đóng
            </Button>
          </div>
        </div>
      )}

      {state.kind === 'error' && (
        <div className="flex min-h-[220px] flex-col items-center justify-center gap-3 rounded-md border border-red-200 bg-red-50 p-6 text-center">
          <p className="text-sm font-medium text-red-700">{state.message}</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setReloadTick((t) => t + 1)}>
              Thử lại
            </Button>
            {onDownload && <Button onClick={onDownload}>↓ Tải xuống thay thế</Button>}
          </div>
        </div>
      )}
    </Modal>
  );
}
