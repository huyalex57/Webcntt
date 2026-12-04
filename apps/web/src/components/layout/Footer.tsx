import { FEATURE_FLAGS } from '../../lib/features';

export interface FooterProps {
  demo?: boolean;
  className?: string;
}

export function Footer({ demo = false, className = '' }: FooterProps) {
  return (
    <footer className={`border-t border-border bg-white py-6 text-center text-xs text-slate-500 ${className}`}>
      © 2026 DevStudy Hub —{' '}
      {FEATURE_FLAGS.examsFlow
        ? 'Nền tảng Học · Luyện · Thi dành cho sinh viên CNTT.'
        : 'Nền tảng Học liệu & Luyện tập CNTT dành cho sinh viên.'}
      {demo ? ' Chế độ xem trước dùng dữ liệu mock.' : ''}
    </footer>
  );
}
