import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useCertificateByCode } from '../api';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Modal } from '../../../components/ui/Modal';

export interface CertificateModalProps {
  open: boolean;
  onClose: () => void;
  certificateCode: string | null;
  fallbackCourseTitle?: string;
  fallbackRecipientName?: string;
  fallbackInstructorName?: string;
}

export function CertificateModal({
  open,
  onClose,
  certificateCode,
  fallbackCourseTitle,
  fallbackRecipientName,
  fallbackInstructorName,
}: CertificateModalProps) {
  const [copied, setCopied] = useState(false);
  const { data: cert, isLoading, isError } = useCertificateByCode(
    certificateCode,
    open && Boolean(certificateCode)
  );

  const code = cert?.code ?? certificateCode ?? '';
  const verifyPath = code ? `/certificates/${code}` : '';
  const verifyUrl =
    typeof window !== 'undefined' && verifyPath
      ? `${window.location.origin}${verifyPath}`
      : verifyPath;

  const handleCopyLink = async () => {
    if (!verifyUrl) return;
    try {
      await navigator.clipboard.writeText(verifyUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  const issuedDateLabel = cert?.issuedAt
    ? new Date(cert.issuedAt).toLocaleDateString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
    : new Date().toLocaleDateString('vi-VN');

  return (
    <Modal open={open} onClose={onClose} title="Chứng nhận hoàn thành khoá học" maxWidth="xl">
      {!code ? (
        <p className="text-sm text-slate-600">
          Chứng nhận đang được khởi tạo, vui lòng tải lại trang sau giây lát.
        </p>
      ) : isLoading ? (
        <p className="py-6 text-center text-sm text-slate-500">Đang xác thực mã chứng nhận…</p>
      ) : (
        <div className="space-y-4">
          <div className="rounded-lg border-2 border-primary/30 bg-gradient-to-br from-slate-50 via-white to-sky-50 p-6 text-center shadow-inner">
            <div className="flex justify-center">
              <Badge color="navy">DEVSTUDY HUB · CHỨNG NHẬN CHÍNH THỨC</Badge>
            </div>
            <p className="mt-4 text-xs uppercase tracking-widest text-slate-500">
              Trân trọng chứng nhận học viên
            </p>
            <h4 className="mt-1 text-2xl font-bold text-primary">
              {cert?.recipientName || fallbackRecipientName || 'Học viên DevStudy Hub'}
            </h4>
            <p className="mt-2 text-sm text-slate-600">
              Đã hoàn thành 100% chương trình đào tạo khoá học
            </p>
            <p className="mt-1 text-lg font-semibold text-ink">
              {cert?.courseTitle || fallbackCourseTitle || 'Khoá học CNTT chuyên sâu'}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-6 border-t border-border pt-4 text-xs text-slate-600">
              <div>
                <p className="text-slate-400">Giảng viên hướng dẫn</p>
                <p className="font-semibold text-ink">
                  {cert?.instructorName || fallbackInstructorName || 'Giảng viên CNTT'}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Ngày cấp</p>
                <p className="font-semibold text-ink">{issuedDateLabel}</p>
              </div>
              <div>
                <p className="text-slate-400">Mã định danh chứng nhận</p>
                <p className="font-mono font-bold text-primary" data-testid="certificate-code">
                  {code}
                </p>
              </div>
            </div>
            {isError && (
              <p className="mt-3 text-xs text-amber-700">
                Đang hiển thị bản tóm tắt — vui lòng kiểm tra kết nối API để tải chi tiết đầy đủ.
              </p>
            )}
          </div>

          <div className="rounded border border-border bg-surface p-3">
            <p className="text-xs font-medium text-slate-600">Đường dẫn xác thực công khai:</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded bg-white px-2.5 py-1.5 text-xs text-slate-700 border border-border">
                {verifyUrl}
              </code>
              <Button variant="outline" onClick={handleCopyLink}>
                {copied ? 'Đã sao chép ✓' : 'Sao chép link xác thực'}
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            {verifyPath && (
              <Link to={verifyPath} onClick={onClose}>
                <Button variant="outline">Mở trang xác thực →</Button>
              </Link>
            )}
            <Button onClick={onClose}>Đóng</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
