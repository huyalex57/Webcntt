import { useEffect, useRef, useState } from 'react';
import type { LessonAttachment } from '@devstudy/shared';
import { getAccessToken, refreshSession, resolveStorageUrl } from '../../../../lib/api-client';
import { Button } from '../../../../components/ui/Button';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1';

const PLAYBACK_SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;

const AUDIO_EXT_MIME: Record<string, string> = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
};

const VIDEO_EXT_MIME: Record<string, string> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
};

function getExt(input?: string | null): string {
  if (!input) return '';
  const clean = input.split('#')[0].split('?')[0].trim().toLowerCase();
  const dot = clean.lastIndexOf('.');
  return dot >= 0 ? clean.slice(dot + 1) : '';
}

function normalizeMediaUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return trimmed;
  if (trimmed.startsWith('blob:') || trimmed.startsWith('data:')) return trimmed;
  const resolved = resolveStorageUrl(trimmed);
  if (/^https?:\/\//i.test(resolved)) return resolved;
  if (resolved.startsWith('/')) {
    if (/^https?:\/\//i.test(API_BASE)) {
      try {
        const apiOrigin = new URL(API_BASE).origin;
        return `${apiOrigin}${resolved}`;
      } catch {
        return resolved;
      }
    }
    return `${window.location.origin}${resolved}`;
  }
  return resolved;
}

function detectMediaKind(
  contentType: string,
  fileType?: string | null,
  nameOrUrl?: string | null
): { kind: 'audio' | 'video' | null; mime: string } {
  const ct = contentType.split(';')[0].trim().toLowerCase();
  const ft = (fileType || '').trim().toLowerCase();
  const ext = getExt(nameOrUrl);

  if (ct.startsWith('audio/') || AUDIO_EXT_MIME[ext] || AUDIO_EXT_MIME[ft]) {
    const key = AUDIO_EXT_MIME[ext] ? ext : AUDIO_EXT_MIME[ft] ? ft : 'mp3';
    const canonical =
      ct.startsWith('audio/') && ct !== 'audio/mp3'
        ? ct
        : AUDIO_EXT_MIME[key] || 'audio/mpeg';
    return { kind: 'audio', mime: canonical };
  }

  if (ct.startsWith('video/') || VIDEO_EXT_MIME[ext] || VIDEO_EXT_MIME[ft]) {
    const key = VIDEO_EXT_MIME[ext] ? ext : VIDEO_EXT_MIME[ft] ? ft : 'mp4';
    const canonical = ct.startsWith('video/') ? ct : VIDEO_EXT_MIME[key] || 'video/mp4';
    return { kind: 'video', mime: canonical };
  }

  return { kind: null, mime: ct || 'application/octet-stream' };
}

function formatClock(totalSeconds: number): string {
  const sec = Math.max(0, Math.round(totalSeconds));
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

function buildMediaLoadError(
  mediaEl: HTMLMediaElement | null,
  mediaLabel: string
): string {
  const code = mediaEl?.error?.code;
  if (code === 2) {
    return `Không thể tải ${mediaLabel} do lỗi mạng hoặc CORS.`;
  }
  if (code === 3) {
    return `Lỗi giải mã ${mediaLabel}. File có thể bị hỏng hoặc codec không được trình duyệt hỗ trợ.`;
  }
  if (code === 4) {
    return `Không thể phát ${mediaLabel} (có thể 404, bị chặn CORS hoặc sai Content-Type từ server).`;
  }
  return `Không thể phát ${mediaLabel} lúc này.`;
}

function sanitizeHtml(rawHtml: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml, 'text/html');
  doc
    .querySelectorAll('script, iframe, object, embed, style, link, meta')
    .forEach((el) => el.remove());

  doc.body.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const val = attr.value.trim().toLowerCase();
      if (
        name.startsWith('on') ||
        ((name === 'href' || name === 'src') &&
          (val.startsWith('javascript:') || val.startsWith('vbscript:')))
      ) {
        el.removeAttribute(attr.name);
      }
    }
  });
  return doc.body.innerHTML;
}

type ViewerState =
  | { kind: 'loading' }
  | { kind: 'audio'; url: string; mime: string }
  | { kind: 'video'; url: string; mime: string }
  | { kind: 'pdf'; url: string }
  | { kind: 'docx'; html: string; downloadUrl: string }
  | { kind: 'text'; content: string; downloadUrl: string }
  | { kind: 'image'; url: string }
  | { kind: 'external'; url: string; label: string }
  | { kind: 'error'; message: string };

export interface LessonDocumentViewerProps {
  courseId: string;
  lessonId: string;
  mode: 'attachment' | 'slide';
  attachment?: LessonAttachment | null;
  fallbackUrl?: string | null;
  title: string;
}

export function LessonDocumentViewer({
  courseId,
  lessonId,
  mode,
  attachment,
  fallbackUrl,
  title,
}: LessonDocumentViewerProps) {
  const [state, setState] = useState<ViewerState>({ kind: 'loading' });
  const [reloadTick, setReloadTick] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [slidePage, setSlidePage] = useState(1);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [mediaDuration, setMediaDuration] = useState<number | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const stopAndResetMedia = () => {
    for (const el of [audioRef.current, videoRef.current]) {
      if (!el) continue;
      try {
        el.pause();
        el.currentTime = 0;
        el.removeAttribute('src');
        el.load();
      } catch {
        // ignore media reset errors
      }
    }
  };

  useEffect(() => {
    setZoom(100);
    setSlidePage(1);
    setMediaDuration(null);
    setMediaError(null);
    setPlaybackRate(1);
  }, [lessonId, attachment?.id, mode, reloadTick]);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    const controller = new AbortController();

    async function load() {
      setState({ kind: 'loading' });

      if (!attachment?.hasStorageKey && (attachment?.fileUrl || fallbackUrl)) {
        const directUrl = normalizeMediaUrl(attachment?.fileUrl || fallbackUrl!);
        const lower = directUrl.split('?')[0].toLowerCase();
        const mediaCheck = detectMediaKind('', attachment?.fileType, title || directUrl);
        if (mediaCheck.kind === 'audio') {
          setState({ kind: 'audio', url: directUrl, mime: mediaCheck.mime });
        } else if (mediaCheck.kind === 'video') {
          setState({ kind: 'video', url: directUrl, mime: mediaCheck.mime });
        } else if (lower.endsWith('.pdf')) {
          setState({ kind: 'pdf', url: directUrl });
        } else if (
          lower.endsWith('.png') ||
          lower.endsWith('.jpg') ||
          lower.endsWith('.jpeg') ||
          lower.endsWith('.webp') ||
          lower.endsWith('.gif')
        ) {
          setState({ kind: 'image', url: directUrl });
        } else {
          setState({ kind: 'external', url: directUrl, label: attachment?.fileType || 'Tài liệu' });
        }
        return;
      }

      try {
        const qs = new URLSearchParams();
        if (attachment?.id) qs.set('attachmentId', attachment.id);
        else qs.set('kind', mode);

        const endpoint = `${API_BASE}/courses/${encodeURIComponent(courseId)}/lessons/${encodeURIComponent(lessonId)}/asset?${qs.toString()}`;

        const doFetch = (token: string | null) =>
          fetch(endpoint, {
            method: 'GET',
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            credentials: 'include',
            signal: controller.signal,
          });

        let res = await doFetch(getAccessToken());
        if (res.status === 401) {
          try {
            const refreshed = await refreshSession();
            res = await doFetch(refreshed.accessToken);
          } catch {
            // keep 401
          }
        }

        if (cancelled) return;

        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('application/json')) {
          const json = await res.json().catch(() => null);
          if (!res.ok) {
            setState({
              kind: 'error',
              message: json?.error?.message || `Không thể tải tài liệu (HTTP ${res.status})`,
            });
            return;
          }
          const extUrl: string | undefined = json?.data?.externalUrl;
          if (extUrl) {
            const normalizedExtUrl = normalizeMediaUrl(extUrl);
            const mediaCheck = detectMediaKind(
              '',
              json?.data?.ext || attachment?.fileType,
              json?.data?.fileName || title || normalizedExtUrl
            );
            if (mediaCheck.kind === 'audio') {
              setState({ kind: 'audio', url: normalizedExtUrl, mime: mediaCheck.mime });
            } else if (mediaCheck.kind === 'video') {
              setState({ kind: 'video', url: normalizedExtUrl, mime: mediaCheck.mime });
            } else if (normalizedExtUrl.toLowerCase().includes('.pdf')) {
              setState({ kind: 'pdf', url: normalizedExtUrl });
            } else {
              setState({
                kind: 'external',
                url: normalizedExtUrl,
                label: json?.data?.ext || 'Tài liệu',
              });
            }
            return;
          }
          setState({ kind: 'error', message: 'Không tìm thấy đường dẫn tài liệu.' });
          return;
        }

        if (!res.ok) {
          setState({ kind: 'error', message: `Không thể tải tài liệu (HTTP ${res.status}).` });
          return;
        }

        const buffer = await res.arrayBuffer();
        if (cancelled) return;

        const mediaCheck = detectMediaKind(ct, attachment?.fileType, title);
        if (mediaCheck.kind === 'audio') {
          const blob = new Blob([buffer], { type: mediaCheck.mime });
          objectUrl = URL.createObjectURL(blob);
          setState({ kind: 'audio', url: objectUrl, mime: mediaCheck.mime });
          return;
        }

        if (mediaCheck.kind === 'video') {
          const blob = new Blob([buffer], { type: mediaCheck.mime });
          objectUrl = URL.createObjectURL(blob);
          setState({ kind: 'video', url: objectUrl, mime: mediaCheck.mime });
          return;
        }

        if (ct.includes('pdf') || attachment?.fileType?.toUpperCase() === 'PDF') {
          const blob = new Blob([buffer], { type: 'application/pdf' });
          objectUrl = URL.createObjectURL(blob);
          setState({ kind: 'pdf', url: objectUrl });
          return;
        }

        if (
          ct.includes('wordprocessingml') ||
          attachment?.fileType?.toUpperCase() === 'DOCX'
        ) {
          const blob = new Blob([buffer], {
            type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          });
          objectUrl = URL.createObjectURL(blob);
          const mammoth = await import('mammoth');
          const result = await mammoth.convertToHtml({ arrayBuffer: buffer });
          if (cancelled) return;
          setState({ kind: 'docx', html: sanitizeHtml(result.value || ''), downloadUrl: objectUrl });
          return;
        }

        if (ct.startsWith('text/')) {
          const blob = new Blob([buffer], { type: 'text/plain;charset=utf-8' });
          objectUrl = URL.createObjectURL(blob);
          setState({
            kind: 'text',
            content: new TextDecoder('utf-8').decode(buffer),
            downloadUrl: objectUrl,
          });
          return;
        }

        if (ct.startsWith('image/')) {
          const blob = new Blob([buffer], { type: ct });
          objectUrl = URL.createObjectURL(blob);
          setState({ kind: 'image', url: objectUrl });
          return;
        }

        const blob = new Blob([buffer], { type: ct || 'application/octet-stream' });
        objectUrl = URL.createObjectURL(blob);
        setState({
          kind: 'external',
          url: objectUrl,
          label: attachment?.fileType || 'Tệp đính kèm',
        });
      } catch (err: any) {
        if (cancelled || err?.name === 'AbortError') return;
        setState({ kind: 'error', message: err?.message || 'Lỗi tải tài liệu bài giảng.' });
      }
    }

    void load();

    return () => {
      cancelled = true;
      controller.abort();
      stopAndResetMedia();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [
    courseId,
    lessonId,
    mode,
    attachment?.id,
    attachment?.hasStorageKey,
    attachment?.fileUrl,
    fallbackUrl,
    reloadTick,
  ]);

  const zoomOut = () => setZoom((z) => Math.max(70, z - 10));
  const zoomIn = () => setZoom((z) => Math.min(160, z + 10));
  const resetZoom = () => setZoom(100);

  if (state.kind === 'loading') {
    return (
      <div className="flex min-h-[280px] flex-col items-center justify-center gap-2 rounded-lg border border-border bg-slate-50 text-xs text-slate-500">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        <span>Đang tải {mode === 'slide' ? 'slide bài giảng' : 'tài liệu'}…</span>
      </div>
    );
  }

  if (state.kind === 'audio') {
    return (
      <div className="space-y-2.5 rounded-lg border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <span aria-hidden="true">🎧</span>
            <span className="truncate font-semibold text-ink max-w-md" title={title}>
              {title}
            </span>
            {mediaDuration !== null && mediaDuration > 0 && (
              <span className="shrink-0 rounded bg-sky-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-sky-700">
                {formatClock(mediaDuration)}
              </span>
            )}
          </div>
          <a
            href={state.url}
            download={title}
            className="shrink-0 rounded border border-border bg-white px-2.5 py-1 font-medium text-primary hover:bg-primary/5"
          >
            ↓ Tải xuống
          </a>
        </div>

        <audio
          ref={audioRef}
          controls
          preload="metadata"
          src={state.url}
          onLoadedMetadata={(e) => {
            const el = e.currentTarget;
            el.playbackRate = playbackRate;
            if (Number.isFinite(el.duration) && el.duration > 0) {
              setMediaDuration(el.duration);
            }
            setMediaError(null);
          }}
          onError={(e) => {
            setMediaError(buildMediaLoadError(e.currentTarget, 'file audio'));
          }}
          className="w-full"
        />

        {mediaError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            <span>{mediaError}</span>
            <Button variant="outline" onClick={() => setReloadTick((t) => t + 1)}>
              Thử lại
            </Button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span className="text-[11px] text-slate-500">Định dạng: {state.mime}</span>
          <div className="flex items-center gap-1">
            <span className="mr-1 text-slate-500">Tốc độ:</span>
            {PLAYBACK_SPEEDS.map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => {
                  setPlaybackRate(spd);
                  if (audioRef.current) audioRef.current.playbackRate = spd;
                }}
                className={`rounded px-2 py-0.5 font-mono transition-colors ${
                  playbackRate === spd
                    ? 'bg-primary text-white font-semibold'
                    : 'border border-border bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {spd}x
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (state.kind === 'video') {
    return (
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface px-3 py-2 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <span aria-hidden="true">🎬</span>
            <span className="truncate font-semibold text-ink max-w-md" title={title}>
              {title}
            </span>
            {mediaDuration !== null && mediaDuration > 0 && (
              <span className="shrink-0 rounded bg-sky-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-sky-700">
                {formatClock(mediaDuration)}
              </span>
            )}
          </div>
          <a
            href={state.url}
            download={title}
            className="shrink-0 rounded border border-border bg-white px-2.5 py-0.5 font-medium text-primary hover:bg-primary/5"
          >
            ↓ Tải xuống
          </a>
        </div>

        <video
          ref={videoRef}
          controls
          playsInline
          preload="metadata"
          src={state.url}
          onLoadedMetadata={(e) => {
            const el = e.currentTarget;
            el.playbackRate = playbackRate;
            if (Number.isFinite(el.duration) && el.duration > 0) {
              setMediaDuration(el.duration);
            }
            setMediaError(null);
          }}
          onError={(e) => {
            setMediaError(buildMediaLoadError(e.currentTarget, 'video'));
          }}
          className="aspect-video w-full rounded-lg bg-black"
        />

        {mediaError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            <span>{mediaError}</span>
            <Button variant="outline" onClick={() => setReloadTick((t) => t + 1)}>
              Thử lại
            </Button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-1 rounded-md border border-border bg-surface px-3 py-1.5 text-xs">
          <span className="mr-1 text-slate-500">Tốc độ:</span>
          {PLAYBACK_SPEEDS.map((spd) => (
            <button
              key={spd}
              type="button"
              onClick={() => {
                setPlaybackRate(spd);
                if (videoRef.current) videoRef.current.playbackRate = spd;
              }}
              className={`rounded px-2 py-0.5 font-mono transition-colors ${
                playbackRate === spd
                  ? 'bg-primary text-white font-semibold'
                  : 'border border-border bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {spd}x
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (state.kind === 'pdf') {
    const basePdfUrl = state.url.split('#')[0];
    const pdfSrc =
      mode === 'slide'
        ? `${basePdfUrl}#page=${slidePage}&zoom=${zoom}`
        : `${basePdfUrl}#zoom=${zoom}`;

    return (
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface px-3 py-2 text-xs">
          <span className="font-medium text-ink truncate max-w-xs">{title}</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {mode === 'slide' && (
              <div className="mr-2 flex items-center gap-1 border-r border-border pr-2">
                <button
                  type="button"
                  onClick={() => setSlidePage((p) => Math.max(1, p - 1))}
                  disabled={slidePage <= 1}
                  className="rounded border border-border bg-white px-2 py-0.5 hover:bg-slate-50 disabled:opacity-40"
                >
                  ← Trang trước
                </button>
                <span className="px-1.5 font-mono font-semibold text-slate-700">
                  Trang {slidePage}
                </span>
                <button
                  type="button"
                  onClick={() => setSlidePage((p) => p + 1)}
                  className="rounded border border-border bg-white px-2 py-0.5 hover:bg-slate-50"
                >
                  Trang sau →
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={zoomOut}
              className="rounded border border-border bg-white px-2 py-0.5 font-mono hover:bg-slate-50"
              title="Thu nhỏ"
            >
              −
            </button>
            <button
              type="button"
              onClick={resetZoom}
              className="rounded border border-border bg-white px-2 py-0.5 font-mono text-[11px] hover:bg-slate-50"
              title="Đặt lại 100%"
            >
              {zoom}%
            </button>
            <button
              type="button"
              onClick={zoomIn}
              className="rounded border border-border bg-white px-2 py-0.5 font-mono hover:bg-slate-50"
              title="Phóng to"
            >
              +
            </button>
            <a
              href={basePdfUrl}
              download={title}
              target="_blank"
              rel="noopener noreferrer"
              className="ml-1 rounded border border-border bg-white px-2.5 py-0.5 font-medium text-primary hover:bg-primary/5"
            >
              ↓ Tải về
            </a>
          </div>
        </div>
        <iframe
          key={pdfSrc}
          src={pdfSrc}
          title={title}
          className="h-[68vh] w-full rounded-lg border border-border bg-slate-100"
        />
      </div>
    );
  }

  if (state.kind === 'docx') {
    return (
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface px-3 py-2 text-xs">
          <span className="font-medium text-ink truncate max-w-xs">{title} (DOCX)</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={zoomOut}
              className="rounded border border-border bg-white px-2 py-0.5 font-mono hover:bg-slate-50"
            >
              −
            </button>
            <button
              type="button"
              onClick={resetZoom}
              className="rounded border border-border bg-white px-2 py-0.5 font-mono text-[11px] hover:bg-slate-50"
            >
              {zoom}%
            </button>
            <button
              type="button"
              onClick={zoomIn}
              className="rounded border border-border bg-white px-2 py-0.5 font-mono hover:bg-slate-50"
            >
              +
            </button>
            <a
              href={state.downloadUrl}
              download={title}
              className="ml-1 rounded border border-border bg-white px-2.5 py-0.5 font-medium text-primary hover:bg-primary/5"
            >
              ↓ Tải tài liệu
            </a>
          </div>
        </div>
        <div
          style={{ fontSize: `${zoom}%` }}
          className="max-h-[68vh] overflow-y-auto rounded-lg border border-border bg-white p-6 leading-relaxed text-slate-800 shadow-inner [&_h1]:mb-3 [&_h1]:text-xl [&_h1]:font-bold [&_h2]:mb-2 [&_h2]:mt-4 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_p]:mb-2.5 [&_table]:my-3 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-slate-300 [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-50 [&_th]:px-2 [&_th]:py-1"
          dangerouslySetInnerHTML={{ __html: state.html }}
        />
      </div>
    );
  }

  if (state.kind === 'text') {
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between rounded-md border border-border bg-surface px-3 py-1.5 text-xs">
          <span className="font-medium text-ink">{title}</span>
          <a
            href={state.downloadUrl}
            download={title}
            className="font-medium text-primary hover:underline"
          >
            ↓ Tải về
          </a>
        </div>
        <pre className="max-h-[68vh] overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-slate-50 p-4 font-mono text-xs text-slate-800">
          {state.content}
        </pre>
      </div>
    );
  }

  if (state.kind === 'image') {
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between rounded-md border border-border bg-surface px-3 py-1.5 text-xs">
          <span className="font-medium text-ink">{title}</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={zoomOut}
              className="rounded border border-border bg-white px-2 py-0.5 font-mono"
            >
              −
            </button>
            <span className="font-mono text-[11px]">{zoom}%</span>
            <button
              type="button"
              onClick={zoomIn}
              className="rounded border border-border bg-white px-2 py-0.5 font-mono"
            >
              +
            </button>
          </div>
        </div>
        <div className="flex max-h-[68vh] justify-center overflow-auto rounded-lg border border-border bg-slate-50 p-4">
          <img
            src={state.url}
            alt={title}
            style={{ width: `${zoom}%`, maxWidth: 'none' }}
            className="rounded object-contain"
          />
        </div>
      </div>
    );
  }

  if (state.kind === 'external') {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-border bg-surface p-6 text-center">
        <p className="text-sm font-medium text-ink">
          {title} ({state.label})
        </p>
        <a href={state.url} target="_blank" rel="noopener noreferrer">
          <Button>Mở / Tải tài liệu ↗</Button>
        </a>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-red-200 bg-red-50 p-6 text-center">
      <p className="text-sm text-red-700">{state.message}</p>
      <Button variant="outline" onClick={() => setReloadTick((t) => t + 1)}>
        Thử lại
      </Button>
    </div>
  );
}
