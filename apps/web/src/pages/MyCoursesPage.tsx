import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { Enrollment } from '@devstudy/shared';
import { useEnrollments } from '../features/courses/api';
import { CertificateModal } from '../features/courses/components';
import { useAuth } from '../features/auth/AuthContext';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  SkeletonCard,
} from '../components/ui';

export default function MyCoursesPage() {
  const { user } = useAuth();
  const { data: enrollments = [], isLoading } = useEnrollments(Boolean(user));
  const [certEnrollment, setCertEnrollment] = useState<Enrollment | null>(null);

  return (
    <div>
      <PageHeader
        title="Khoá học của tôi"
        subtitle={`${enrollments.length} khoá đang theo học · Tiến độ và chứng nhận đồng bộ trực tiếp với PostgreSQL`}
      />

      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : enrollments.length === 0 ? (
        <EmptyState
          title="Bạn chưa đăng ký khoá học nào"
          hint="Khám phá khoá học và đăng ký để bắt đầu theo dõi tiến độ học tập."
          action={
            <Link to="/courses">
              <Button>Khám phá khoá học</Button>
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {enrollments.map((e) => {
            const c = e.course;
            const title = c?.title ?? `Khoá học #${e.courseId}`;
            const category = c?.category ?? 'CNTT';
            const instructor = c?.instructor ?? 'Giảng viên CNTT';
            const hours = c?.hours ?? 0;
            const remainingHours = Math.max(0, hours - Math.round((hours * e.progress) / 100));
            const isCompleted = e.progress === 100 || e.certificateIssued;

            return (
              <Card key={e.id ?? e.courseId} className="flex flex-col p-5">
                <div className="flex flex-wrap gap-2">
                  <Badge color="navy">{category}</Badge>
                  {isCompleted && <Badge color="green">Đã cấp chứng nhận</Badge>}
                </div>
                <h3 className="mt-2 font-semibold">{title}</h3>
                <p className="mt-1 text-sm text-slate-600">
                  {instructor} ·{' '}
                  {isCompleted
                    ? 'Đã hoàn thành toàn bộ chương trình'
                    : `Đang học: Bài ${Math.min(e.totalLessons || 1, e.completedLessons + 1)} · Còn lại ~${remainingHours} giờ`}
                </p>
                <div className="mt-3">
                  <div className="flex justify-between text-xs font-medium">
                    <span>Tiến độ</span>
                    <span>{e.progress}%</span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full bg-tertiary transition-all"
                      style={{ width: `${e.progress}%` }}
                    />
                  </div>
                </div>
                <p className="mt-2 text-sm text-slate-500">
                  {e.completedLessons}/{e.totalLessons} bài giảng hoàn thành
                  {e.certificateCode && (
                    <>
                      {' '}
                      · Mã chứng nhận: <code className="font-mono text-primary">{e.certificateCode}</code>
                    </>
                  )}
                </p>
                <div className="mt-auto flex items-center gap-2 pt-3">
                  <Link to={`/courses/${e.courseId}`} className="flex-1 min-w-0">
                    <Button className="w-full whitespace-nowrap">
                      {isCompleted ? 'Xem lại khoá học' : 'Tiếp tục học ngay'}
                    </Button>
                  </Link>
                  {isCompleted && e.certificateCode && (
                    <Button
                      variant="outline"
                      className="shrink-0 whitespace-nowrap"
                      onClick={() => setCertEnrollment(e)}
                    >
                      Xem chứng nhận
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <p className="mt-4 text-xs text-slate-500">
        Mọi tiến độ hoàn thành bài học được lưu trực tiếp trên máy chủ — tải lại trang (F5) vẫn giữ
        nguyên trạng thái.
      </p>

      <CertificateModal
        open={Boolean(certEnrollment)}
        onClose={() => setCertEnrollment(null)}
        certificateCode={certEnrollment?.certificateCode ?? null}
        fallbackCourseTitle={certEnrollment?.course?.title}
        fallbackRecipientName={user?.displayName}
        fallbackInstructorName={certEnrollment?.course?.instructor}
      />
    </div>
  );
}
