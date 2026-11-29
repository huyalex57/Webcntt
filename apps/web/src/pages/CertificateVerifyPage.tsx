import { Link, useParams } from 'react-router-dom';
import { useCertificateByCode } from '../features/courses/api';
import { Badge, Button, Card, EmptyState } from '../components/ui';

export default function CertificateVerifyPage() {
  const { code = '' } = useParams();
  const { data: cert, isLoading, isError } = useCertificateByCode(code);

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      {isLoading ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-slate-500">Đang tra cứu và xác thực mã chứng nhận…</p>
        </Card>
      ) : isError || !cert ? (
        <EmptyState
          title="Mã chứng nhận không hợp lệ hoặc không tồn tại"
          hint={`Không tìm thấy chứng nhận có mã “${code}” trong hệ thống DevStudy Hub.`}
          action={
            <Link to="/courses">
              <Button>Khám phá khoá học</Button>
            </Link>
          }
        />
      ) : (
        <Card className="overflow-hidden border-2 border-primary/30 p-0">
          <div className="bg-primary px-6 py-4 text-white">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold tracking-wide">
                DEVSTUDY HUB · XÁC THỰC CHỨNG NHẬN
              </span>
              <Badge color="green">Chứng nhận hợp lệ ✓</Badge>
            </div>
          </div>

          <div className="space-y-4 bg-gradient-to-br from-white via-slate-50 to-sky-50 p-8 text-center">
            <p className="text-xs uppercase tracking-widest text-slate-500">
              Trân trọng xác nhận học viên
            </p>
            <h1 className="text-3xl font-bold text-primary">{cert.recipientName}</h1>
            <p className="text-sm text-slate-600">
              Đã hoàn thành 100% nội dung và yêu cầu của khoá học
            </p>
            <h2 className="text-xl font-semibold text-ink">{cert.courseTitle}</h2>

            <div className="mt-6 grid gap-4 border-t border-border pt-6 text-sm sm:grid-cols-3">
              <div>
                <p className="text-xs text-slate-400">Giảng viên hướng dẫn</p>
                <p className="mt-0.5 font-semibold text-ink">{cert.instructorName}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Ngày cấp chứng nhận</p>
                <p className="mt-0.5 font-semibold text-ink">
                  {new Date(cert.issuedAt).toLocaleDateString('vi-VN', {
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                  })}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Mã xác thực duy nhất</p>
                <p className="mt-0.5 font-mono font-bold text-primary">{cert.code}</p>
              </div>
            </div>

            {cert.course && (
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                <Badge color="navy">{cert.course.category}</Badge>
                <Badge>{cert.course.level}</Badge>
                <Badge color="blue">{cert.course.hours} giờ học</Badge>
              </div>
            )}

            <div className="flex justify-center gap-3 pt-4">
              <Link to={`/courses/${cert.courseId}`}>
                <Button variant="outline">Xem thông tin khoá học</Button>
              </Link>
              <Link to="/courses">
                <Button>Khám phá thêm khoá học</Button>
              </Link>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
