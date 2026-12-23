import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import type { LessonFileMeta } from '@devstudy/shared';
import { getAdminLessonFileDownloadUrl, presignAdminLessonFile } from '../api/client';
import { uploadCourseAssetToPresignedUrl } from '../api';
import { useToast } from '../../../lib/toast';

type LessonFileCategory = 'video' | 'audio' | 'document' | 'code' | 'any';

interface CategorySpec {
  label: string;
  extensions: string[];
  accept: string;
  maxBytes: number;
  maxLabel: string;
}

const MIME_BY_EXT: Record<string, string> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  zip: 'application/zip',
  py: 'text/x-python',
  sql: 'application/sql',
  ts: 'text/typescript',
};

const AUDIO_EXTS = new Set(['.mp3', '.wav', '.ogg']);
const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);
const MAX_VIDEO_BYTES = 500 * 1024 * 1024; // 500MB
const MAX_AUDIO_BYTES = 50 * 1024 * 1024; // 50MB
const MAX_IMAGE_BYTES = 20 * 1024 * 1024; // 20MB
const MAX_DOC_CODE_BYTES = 50 * 1024 * 1024; // 50MB

const CATEGORY_SPECS: Record<LessonFileCategory, CategorySpec> = {
  video: {
    label: 'Video/Audio (MP4, WEBM, MP3, WAV, OGG)',
    extensions: ['.mp4', '.webm', '.mp3', '.wav', '.ogg'],
    accept: 'video/mp4,video/webm,audio/mpeg,audio/mp3,audio/wav,audio/ogg,.mp4,.webm,.mp3,.wav,.ogg',
    maxBytes: MAX_VIDEO_BYTES,
    maxLabel: '500MB (audio 50MB)',
  },
  audio: {
    label: 'Audio/Podcast (MP3, WAV, OGG)',
    extensions: ['.mp3', '.wav', '.ogg'],
    accept: 'audio/mpeg,audio/mp3,audio/wav,audio/ogg,.mp3,.wav,.ogg',
    maxBytes: MAX_AUDIO_BYTES,
    maxLabel: '50MB',
  },
  document: {
    label: 'Tài liệu/Slide/Ảnh (PDF, DOCX, PPTX, JPG, PNG, WEBP, GIF)',
    extensions: ['.pdf', '.docx', '.pptx', '.jpg', '.jpeg', '.png', '.webp', '.gif'],
    accept:
      'application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation,image/jpeg,image/png,image/webp,image/gif,.pdf,.docx,.pptx,.jpg,.jpeg,.png,.webp,.gif',
    maxBytes: MAX_DOC_CODE_BYTES,
    maxLabel: '50MB (ảnh 20MB)',
  },
  code: {
    label: 'Lab/Code, Đề bài & Ảnh (ZIP, PY, SQL, TS, PDF, DOCX, JPG, PNG, WEBP, GIF)',
    extensions: [
      '.zip',
      '.py',
      '.sql',
      '.ts',
      '.pdf',
      '.docx',
      '.jpg',
      '.jpeg',
      '.png',
      '.webp',
      '.gif',
    ],
    accept:
      '.zip,.py,.sql,.ts,.pdf,.docx,.jpg,.jpeg,.png,.webp,.gif,application/zip,application/x-zip-compressed,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/jpeg,image/png,image/webp,image/gif',
    maxBytes: MAX_DOC_CODE_BYTES,
    maxLabel: '50MB (ảnh 20MB)',
  },
  any: {
    label: 'MP4, WEBM, MP3, WAV, OGG, JPG, JPEG, PNG, WEBP, GIF, PDF, DOCX, PPTX, ZIP, PY, SQL, TS',
    extensions: [
      '.mp4',
      '.webm',
      '.mp3',
      '.wav',
      '.ogg',
      '.jpg',
      '.jpeg',
      '.png',
      '.webp',
      '.gif',
      '.pdf',
      '.docx',
      '.pptx',
      '.zip',
      '.py',
      '.sql',
      '.ts',
    ],
    accept:
      'audio/mpeg,audio/mp3,audio/wav,audio/ogg,video/mp4,video/webm,image/jpeg,image/png,image/webp,image/gif,.mp4,.webm,.mp3,.wav,.ogg,.jpg,.jpeg,.png,.webp,.gif,.pdf,.docx,.pptx,.zip,.py,.sql,.ts',
    maxBytes: MAX_VIDEO_BYTES,
    maxLabel: '50MB (ảnh 20MB, video 500MB)',
  },
};

function inferCategory(lessonTitle: string): LessonFileCategory {
  const lower = lessonTitle.toLowerCase();
  if (
    lower.includes('[audio]') ||
    lower.includes('[podcast]') ||
    /\b(audio|podcast|mp3|wav|ogg|nghe)\b/.test(lower)
  ) {
    return 'audio';
  }
  if (lower.includes('[video]') || /\bvideo\b/.test(lower)) return 'video';
  if (
    lower.includes('[slide]') ||
    lower.includes('[tài liệu]') ||
    lower.includes('[document]') ||
    /\b(slide|pdf|docx|pptx|giáo trình|tài liệu)\b/.test(lower)
  ) {
    return 'document';
  }
  if (
    lower.includes('[lab') ||
    lower.includes('[code]') ||
    /\b(lab|code|thực hành|source|sql|python)\b/.test(lower)
  ) {
    return 'code';
  }
  return 'any';
}

function getFileExt(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot >= 0 ? fileName.slice(dot).toLowerCase() : '';
}

function isAudioMeta(file?: LessonFileMeta | null): boolean {
  if (!file) return false;
  const ext = getFileExt(file.fileName || file.fileKey || file.fileUrl || '');
  return AUDIO_EXTS.has(ext) || Boolean(file.mimeType?.startsWith('audio/'));
}

function isImageMeta(file?: LessonFileMeta | null): boolean {
  if (!file) return false;
  const ext = getFileExt(file.fileName || file.fileKey || file.fileUrl || '');
  return IMAGE_EXTS.has(ext) || Boolean(file.mimeType?.startsWith('image/'));
}

function formatDurationClock(totalSeconds: number): string {
  const sec = Math.max(0, Math.round(totalSeconds));
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return 'Không rõ dung lượng';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function resolveMimeType(file: File, ext: string): string {
  const key = ext.replace('.', '');
  // Normalize MP3 consistently to audio/mpeg even if OS reports audio/mp3 or empty
  if (key === 'mp3') return 'audio/mpeg';
  if (key === 'wav') return 'audio/wav';
  if (key === 'ogg') return 'audio/ogg';
  if (key === 'jpg' || key === 'jpeg') return 'image/jpeg';
  if (key === 'png') return 'image/png';
  if (key === 'webp') return 'image/webp';
  if (key === 'gif') return 'image/gif';
  if (file.type && file.type.trim().length > 0) return file.type;
  return MIME_BY_EXT[key] || 'application/octet-stream';
}

export interface LessonFileDropzoneProps {
  courseId?: string;
  lessonTitle: string;
  modeHint?: 'theory' | 'practice';
  value?: LessonFileMeta | null;
  disabled?: boolean;
  onChange: (file: LessonFileMeta | null) => void;
  onSuggestDuration?: (minutes: number) => void;
  onUploadingChange?: (uploading: boolean) => void;
}

export function LessonFileDropzone({
  courseId,
  lessonTitle,
  modeHint,
  value = null,
  disabled = false,
  onChange,
  onSuggestDuration,
  onUploadingChange,
}: LessonFileDropzoneProps) {
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const probeUrlRef = useRef<string | null>(null);
  const audioObjectUrlRef = useRef<string | null>(null);
  const imageObjectUrlRef = useRef<string | null>(null);
  const mountedRef = useRef(true);

  const [isDragging, setIsDragging] = useState(false);
  const [status, setStatus] = useState<'idle' | 'uploading' | 'success' | 'error'>(
    value ? 'success' : 'idle'
  );
  const [progress, setProgress] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  const [audioDurationSec, setAudioDurationSec] = useState<number | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);

  const category = useMemo(
    () => (modeHint === 'practice' ? 'code' : inferCategory(lessonTitle)),
    [modeHint, lessonTitle]
  );
  const spec = CATEGORY_SPECS[category];
  const showAudioPreview =
    Boolean(audioPreviewUrl) && (isAudioMeta(value) || Boolean(audioObjectUrlRef.current));
  const showImagePreview =
    Boolean(imagePreviewUrl) && (isImageMeta(value) || Boolean(imageObjectUrlRef.current));

  const revokeProbeUrl = () => {
    if (probeUrlRef.current) {
      URL.revokeObjectURL(probeUrlRef.current);
      probeUrlRef.current = null;
    }
  };

  const revokeAudioObjectUrl = () => {
    if (audioObjectUrlRef.current) {
      URL.revokeObjectURL(audioObjectUrlRef.current);
      audioObjectUrlRef.current = null;
    }
  };

  const revokeImageObjectUrl = () => {
    if (imageObjectUrlRef.current) {
      URL.revokeObjectURL(imageObjectUrlRef.current);
      imageObjectUrlRef.current = null;
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      revokeProbeUrl();
      revokeAudioObjectUrl();
      revokeImageObjectUrl();
      onUploadingChange?.(false);
    };
  }, []);

  useEffect(() => {
    if (status === 'uploading') return;
    if (value) {
      setStatus('success');
      setErrorMessage(null);
    } else if (status === 'success') {
      setStatus('idle');
    }
  }, [value?.fileKey, value?.fileUrl, value?.fileName]);

  // Load inline presigned audio URL when reopening an existing saved MP3/WAV/OGG in Edit mode
  useEffect(() => {
    if (!value || !isAudioMeta(value)) {
      if (!audioObjectUrlRef.current) {
        setAudioPreviewUrl(null);
        setAudioDurationSec(null);
      }
      return;
    }
    if (audioObjectUrlRef.current) return;
    if (value.fileUrl && !value.fileKey) {
      setAudioPreviewUrl(value.fileUrl);
      return;
    }
    if (!value.fileKey) return;

    let cancelled = false;
    void getAdminLessonFileDownloadUrl(value.fileKey, value.fileName, true)
      .then(({ downloadUrl }) => {
        if (!cancelled && mountedRef.current && !audioObjectUrlRef.current) {
          setAudioPreviewUrl(downloadUrl);
        }
      })
      .catch(() => {
        // Silent fallback: download button still remains available
      });
    return () => {
      cancelled = true;
    };
  }, [value?.fileKey, value?.fileUrl, value?.fileName, value?.mimeType]);

  // Load inline presigned image URL when reopening an existing saved image in Edit mode
  useEffect(() => {
    if (!value || !isImageMeta(value)) {
      if (!imageObjectUrlRef.current) {
        setImagePreviewUrl(null);
      }
      return;
    }
    if (imageObjectUrlRef.current) return;
    if (value.fileUrl && !value.fileKey) {
      setImagePreviewUrl(value.fileUrl);
      return;
    }
    if (!value.fileKey) return;

    let cancelled = false;
    void getAdminLessonFileDownloadUrl(value.fileKey, value.fileName, true)
      .then(({ downloadUrl }) => {
        if (!cancelled && mountedRef.current && !imageObjectUrlRef.current) {
          setImagePreviewUrl(downloadUrl);
        }
      })
      .catch(() => {
        // Silent fallback: download button still remains available
      });
    return () => {
      cancelled = true;
    };
  }, [value?.fileKey, value?.fileUrl, value?.fileName, value?.mimeType]);

  const probeVideoDuration = (file: File) => {
    if (!onSuggestDuration) return;
    revokeProbeUrl();
    const url = URL.createObjectURL(file);
    probeUrlRef.current = url;
    const video = document.createElement('video');
    video.preload = 'metadata';

    const cleanup = () => {
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute('src');
      video.load();
      if (probeUrlRef.current === url) {
        URL.revokeObjectURL(url);
        probeUrlRef.current = null;
      }
    };

    video.onloadedmetadata = () => {
      const durationSec = video.duration;
      cleanup();
      if (mountedRef.current && Number.isFinite(durationSec) && durationSec > 0) {
        const minutes = Math.max(1, Math.round(durationSec / 60));
        onSuggestDuration(minutes);
        toast.push(`Đã tự động điền thời lượng video: ${minutes} phút`, 'info');
      }
    };

    video.onerror = () => {
      cleanup();
    };

    video.src = url;
  };

  const handleFile = async (file: File | null) => {
    if (!file || disabled) return;
    setErrorMessage(null);

    const ext = getFileExt(file.name);
    if (!ext || !spec.extensions.includes(ext)) {
      const msg = `File "${file.name}" không phù hợp. Bài này chỉ nhận: ${spec.label}.`;
      setStatus('error');
      setErrorMessage(msg);
      toast.push(msg, 'error');
      if (inputRef.current) inputRef.current.value = '';
      return;
    }

    const isVideo = ext === '.mp4' || ext === '.webm';
    const isAudio = AUDIO_EXTS.has(ext);
    const isImage = IMAGE_EXTS.has(ext);
    const maxBytes = isVideo
      ? MAX_VIDEO_BYTES
      : isAudio
        ? MAX_AUDIO_BYTES
        : isImage
          ? MAX_IMAGE_BYTES
          : MAX_DOC_CODE_BYTES;
    if (file.size <= 0) {
      const msg = 'Tệp bị rỗng (0 byte).';
      setStatus('error');
      setErrorMessage(msg);
      if (inputRef.current) inputRef.current.value = '';
      return;
    }
    if (file.size > maxBytes) {
      const msg = `Dung lượng vượt giới hạn (${isVideo ? '500MB' : isImage ? '20MB' : '50MB'}).`;
      setStatus('error');
      setErrorMessage(msg);
      toast.push(msg, 'error');
      if (inputRef.current) inputRef.current.value = '';
      return;
    }

    if (isVideo) {
      revokeAudioObjectUrl();
      revokeImageObjectUrl();
      setAudioPreviewUrl(null);
      setAudioDurationSec(null);
      setImagePreviewUrl(null);
      probeVideoDuration(file);
    } else if (isAudio) {
      revokeProbeUrl();
      revokeImageObjectUrl();
      setImagePreviewUrl(null);
      revokeAudioObjectUrl();
      const localAudioUrl = URL.createObjectURL(file);
      audioObjectUrlRef.current = localAudioUrl;
      setAudioPreviewUrl(localAudioUrl);
      setAudioDurationSec(null);
    } else if (isImage) {
      revokeProbeUrl();
      revokeAudioObjectUrl();
      setAudioPreviewUrl(null);
      setAudioDurationSec(null);
      revokeImageObjectUrl();
      const localImageUrl = URL.createObjectURL(file);
      imageObjectUrlRef.current = localImageUrl;
      setImagePreviewUrl(localImageUrl);
    } else {
      revokeAudioObjectUrl();
      revokeImageObjectUrl();
      setAudioPreviewUrl(null);
      setAudioDurationSec(null);
      setImagePreviewUrl(null);
    }

    const contentType = resolveMimeType(file, ext);
    setStatus('uploading');
    setProgress(5);
    onUploadingChange?.(true);

    try {
      const presign = await presignAdminLessonFile({
        fileName: file.name,
        contentType,
        fileSize: file.size,
        courseId,
      });

      await uploadCourseAssetToPresignedUrl(presign.uploadUrl, file, (pct) => {
        if (mountedRef.current) setProgress(pct);
      });

      if (!mountedRef.current) return;
      const uploadedMeta: LessonFileMeta = {
        fileKey: presign.fileKey,
        fileUrl: null,
        fileName: file.name,
        mimeType: presign.contentType || contentType,
        fileSize: file.size,
      };
      onChange(uploadedMeta);
      setStatus('success');
      setProgress(100);
      setErrorMessage(null);
    } catch (err: any) {
      if (!mountedRef.current) return;
      if (isAudio) {
        revokeAudioObjectUrl();
        setAudioPreviewUrl(null);
        setAudioDurationSec(null);
      }
      if (isImage) {
        revokeImageObjectUrl();
        setImagePreviewUrl(null);
      }
      const msg = err?.message || 'Tải tệp bài học thất bại. Vui lòng thử lại.';
      setStatus('error');
      setProgress(0);
      setErrorMessage(msg);
      toast.push(msg, 'error');
    } finally {
      if (mountedRef.current) {
        onUploadingChange?.(false);
        if (inputRef.current) inputRef.current.value = '';
      }
    }
  };

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    void handleFile(e.target.files?.[0] ?? null);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!disabled && !isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    void handleFile(e.dataTransfer.files?.[0] ?? null);
  };

  const handleDownload = async () => {
    if (!value) return;
    if (value.fileUrl && !value.fileKey) {
      window.open(value.fileUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    if (!value.fileKey) return;

    setDownloading(true);
    try {
      const { downloadUrl } = await getAdminLessonFileDownloadUrl(value.fileKey, value.fileName);
      window.open(downloadUrl, '_blank', 'noopener,noreferrer');
    } catch (err: any) {
      toast.push(err?.message || 'Không thể tải tệp bài học', 'error');
    } finally {
      setDownloading(false);
    }
  };

  const handleRemove = () => {
    revokeProbeUrl();
    revokeAudioObjectUrl();
    revokeImageObjectUrl();
    setAudioPreviewUrl(null);
    setAudioDurationSec(null);
    setImagePreviewUrl(null);
    setStatus('idle');
    setProgress(0);
    setErrorMessage(null);
    if (inputRef.current) inputRef.current.value = '';
    onChange(null);
  };

  const busy = disabled || status === 'uploading';

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`mt-1.5 rounded-md border border-dashed px-2.5 py-2 text-xs transition-colors ${
        isDragging
          ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
          : status === 'error'
            ? 'border-rose-300 bg-rose-50/50'
            : value
              ? 'border-emerald-300 bg-emerald-50/40'
              : 'border-border-strong bg-slate-50/70 hover:border-primary/60'
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept={spec.accept}
        onChange={handleInputChange}
        className="hidden"
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          {status === 'uploading' ? (
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-primary font-medium">
                <span>Đang tải lên… {progress}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full bg-primary transition-all duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          ) : value ? (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="inline-flex items-center rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                Thành công
              </span>
              <span className="truncate font-medium text-ink max-w-[260px]" title={value.fileName}>
                {value.fileName}
              </span>
              {value.fileSize > 0 && (
                <span className="text-slate-500">({formatBytes(value.fileSize)})</span>
              )}
              {(isAudioMeta(value) || Boolean(audioObjectUrlRef.current)) &&
                audioDurationSec !== null &&
                audioDurationSec > 0 && (
                <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-medium text-sky-700">
                  {formatDurationClock(audioDurationSec)} ({Math.max(1, Math.round(audioDurationSec / 60))} phút)
                </span>
              )}
            </div>
          ) : (
            <p className="text-slate-500">
              Kéo - thả file vào đây · <span className="text-slate-600">{spec.label}</span> (tối đa{' '}
              {spec.maxLabel})
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {value && (value.fileKey || value.fileUrl) && (
            <button
              type="button"
              disabled={busy || downloading}
              onClick={handleDownload}
              className="rounded border border-border-strong bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {downloading ? 'Đang mở…' : 'Tải xuống'}
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            className="rounded border border-border-strong bg-white px-2 py-1 text-[11px] font-medium text-primary hover:bg-slate-50 disabled:opacity-50"
          >
            {value ? 'Thay file' : 'Chọn file'}
          </button>
          {value && (
            <button
              type="button"
              disabled={busy}
              onClick={handleRemove}
              className="rounded px-1.5 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50"
            >
              Xoá file
            </button>
          )}
        </div>
      </div>

      {showAudioPreview && audioPreviewUrl && (
        <div className="mt-2 rounded border border-border bg-white/80 px-2 py-1.5">
          <audio
            controls
            preload="metadata"
            src={audioPreviewUrl}
            className="h-8 w-full"
            onLoadedMetadata={(e) => {
              const durationSec = e.currentTarget.duration;
              if (Number.isFinite(durationSec) && durationSec > 0) {
                setAudioDurationSec(durationSec);
                if (onSuggestDuration && audioObjectUrlRef.current === audioPreviewUrl) {
                  const minutes = Math.max(1, Math.round(durationSec / 60));
                  onSuggestDuration(minutes);
                  toast.push(
                    `Đã tự động điền thời lượng audio: ${formatDurationClock(durationSec)} (${minutes} phút)`,
                    'info'
                  );
                }
              }
            }}
          />
        </div>
      )}

      {showImagePreview && imagePreviewUrl && (
        <div className="mt-2 overflow-hidden rounded border border-border bg-white/80 p-1.5">
          <img
            src={imagePreviewUrl}
            alt={value?.fileName || 'Xem trước ảnh bài học'}
            className="max-h-40 w-full rounded object-contain bg-slate-50"
          />
        </div>
      )}

      {status === 'error' && errorMessage && (
        <p role="alert" className="mt-1 text-[11px] text-rose-700">
          Lỗi: {errorMessage}
        </p>
      )}
    </div>
  );
}
