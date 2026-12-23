import { useEffect, useState } from 'react';

const CATEGORY_VISUAL: Record<string, { bg: string; icon: string; label: string }> = {
  'Thuật toán & ICPC': { bg: 'bg-slate-900 text-slate-100', icon: '⚡', label: 'Algorithms' },
  'Frontend & Fullstack': { bg: 'bg-slate-800 text-slate-100', icon: '🌐', label: 'Web Dev' },
  'Backend & Microservices': { bg: 'bg-slate-900 text-slate-100', icon: '⚙️', label: 'Backend' },
  'Data Science & AI': { bg: 'bg-slate-800 text-slate-100', icon: '🧠', label: 'AI & Data' },
  'DevOps & Cloud': { bg: 'bg-slate-900 text-slate-100', icon: '☁️', label: 'Cloud' },
};

export interface CourseThumbnailProps {
  src?: string | null;
  alt: string;
  category?: string;
  subtitle?: string;
  compact?: boolean;
  emptyHint?: string;
  errorHint?: string;
  className?: string;
  imgClassName?: string;
}

export function CourseThumbnail({
  src,
  alt,
  category = '',
  subtitle,
  compact = false,
  emptyHint,
  errorHint,
  className = '',
  imgClassName = '',
}: CourseThumbnailProps) {
  const trimmedSrc = src?.trim() ?? '';
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [trimmedSrc]);

  const visual = CATEGORY_VISUAL[category] ?? {
    bg: 'bg-slate-800 text-slate-100',
    icon: '📘',
    label: category || 'Course',
  };

  if (trimmedSrc && !hasError) {
    return (
      <div className={`overflow-hidden bg-slate-100 ${className}`}>
        <img
          src={trimmedSrc}
          alt={alt}
          onError={() => setHasError(true)}
          onLoad={() => setHasError(false)}
          className={`h-full w-full object-cover ${imgClassName}`}
        />
      </div>
    );
  }

  if (compact) {
    return (
      <div
        className={`flex flex-col items-center justify-center overflow-hidden ${visual.bg} ${className}`}
        aria-label={alt}
      >
        <span className="text-lg leading-none" aria-hidden="true">
          {visual.icon}
        </span>
        <span className="mt-1 px-1 text-center text-[10px] font-medium text-slate-200 line-clamp-1">
          {visual.label}
        </span>
      </div>
    );
  }

  return (
    <div
      className={`flex flex-col justify-between overflow-hidden p-4 ${visual.bg} ${className}`}
      aria-label={alt}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="rounded bg-white/10 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-slate-200">
          {visual.label}
        </span>
        <span className="text-xl" aria-hidden="true">
          {visual.icon}
        </span>
      </div>
      <div>
        <p className="line-clamp-2 text-xs font-semibold text-white">
          {hasError && errorHint ? errorHint : emptyHint || category || alt}
        </p>
        {subtitle && <p className="mt-1 text-[11px] text-slate-300">{subtitle}</p>}
      </div>
    </div>
  );
}
