import { Link } from 'react-router-dom';
import { TOPIC_LABELS, type Topic } from '@devstudy/shared';
import { useAuth } from '../features/auth/AuthContext';
import { useCourses, useEnrollments } from '../features/courses/api';
import { useExams } from '../features/exams/api';
import {
  usePracticeAttempts,
  usePracticeQuota,
  usePracticeSkillProfiles,
} from '../features/ai-practice/api';
import { useCodeQuota, useSnippets } from '../features/playground/api';
import { useAdminStats } from '../features/resources/api';
import { Badge, Button, Card, PageHeader, QuotaBar } from '../components/ui';
import { FEATURE_FLAGS } from '../lib/features';
import { aiQuotaLimit, canModerate, runQuotaLimit, snippetLimit } from '../lib/gating';

export default function DashboardPage() {
  const { user, isAuthReady } = useAuth();
  const session = user ? { role: user.role, plan: user.plan } : null;
  const enabled = Boolean(user && isAuthReady);
  const isModOrAdmin = canModerate(session);

  const { data: enrollments = [] } = useEnrollments(enabled);
  const { data: courses } = useCourses();
  const { data: exams } = useExams(FEATURE_FLAGS.examsFlow);
  const { data: skillProfiles = [] } = usePracticeSkillProfiles(enabled, user?.id);
  const { data: attempts = [] } = usePracticeAttempts(enabled, 20, user?.id);
  const { data: practiceQuota } = usePracticeQuota(enabled, user?.id);
  const { data: codeQuota } = useCodeQuota(enabled);
  const { data: snippets = [] } = useSnippets(enabled);
  const { data: adminStats } = useAdminStats(Boolean(enabled && isModOrAdmin));

  const myCourses = enrollments
    .map((e) => e.course ?? (courses ?? []).find((c) => c.id === e.courseId))
    .filter((c): c is NonNullable<typeof c> => Boolean(c));

  const skillAnswered = skillProfiles.reduce((sum, s) => sum + s.answered, 0);
  const attemptAnswered = attempts.reduce((sum, a) => sum + a.totalQuestions, 0);
  const attemptCorrect = attempts.reduce((sum, a) => sum + a.correctCount, 0);
  const totalAnswered = skillAnswered > 0 ? skillAnswered : attemptAnswered;
  const weightedAccuracy =
    skillAnswered > 0
      ? Math.round(
          skillProfiles.reduce((sum, s) => sum + s.accuracy * s.answered, 0) / skillAnswered
        )
      : attemptAnswered > 0
        ? Math.round((attemptCorrect / attemptAnswered) * 100)
        : 0;
  const weakTopics = skillProfiles
    .filter((s) => s.weak)
    .map((s) => TOPIC_LABELS[s.topic as Topic] ?? s.topic);

  const practiceUsed = practiceQuota?.used ?? 0;
  const practiceLimit = practiceQuota?.isUnlimited
    ? Infinity
    : practiceQuota?.limit ?? aiQuotaLimit(session);

  const codeUsed = codeQuota?.used ?? 0;
  const codeLimit = codeQuota?.limit ?? runQuotaLimit(session);
  const maxSnippets = codeQuota?.limits?.snippetLimit ?? snippetLimit(session);

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Chào ${user?.displayName ?? 'bạn'}, ${
          isModOrAdmin
            ? 'chúc bạn một ngày làm việc hiệu quả!'
            : FEATURE_FLAGS.examsFlow
              ? 'hôm nay bạn muốn Học, Luyện tập hay Chuẩn bị bài thi?'
              : 'hôm nay bạn muốn Học hay Luyện tập?'
        }`}
        subtitle={`Vai trò: ${user?.role ?? 'GUEST'} · Gói hiệu lực: ${user?.plan ?? 'FREE'}${
          user?.university ? ` · ${user.university}` : ''
        }`}
        actions={
          <div className="flex flex-wrap gap-2">
            {isModOrAdmin && (
              <Link to="/admin">
                <Button variant="outline">
                  {user?.role === 'ADMIN' ? 'Bảng Quản trị' : 'Hàng đợi Kiểm duyệt'}
                </Button>
              </Link>
            )}
            <Link to="/playground">
              <Button>Mở Sandbox</Button>
            </Link>
          </div>
        }
      />

      {isModOrAdmin && adminStats && (
        <Card className="border-primary/30 bg-blue-50/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-primary">
                Tổng quan vận hành ({user?.role})
              </p>
              <p className="mt-0.5 text-xs text-slate-600">
                Tài liệu chờ duyệt: <strong>{adminStats.pendingResources}</strong> · Báo cáo vi phạm
                đang mở: <strong>{adminStats.openReports}</strong> · Tổng người dùng:{' '}
                <strong>{adminStats.totalUsers.toLocaleString('vi-VN')}</strong>
              </p>
            </div>
            <Link to="/admin">
              <Button>Đi tới Quản trị &amp; Kiểm duyệt →</Button>
            </Link>
          </div>
        </Card>
      )}

      <div className={`grid gap-4 ${FEATURE_FLAGS.examsFlow ? 'md:grid-cols-4' : 'md:grid-cols-3'}`}>
        <Card className="p-4">
          <p className="text-sm text-slate-500">Hồ sơ năng lực luyện tập</p>
          <p className="mt-1 text-2xl font-bold">
            {totalAnswered}{' '}
            <span className="text-sm font-normal text-slate-500">câu đã giải</span>
          </p>
          <p className="text-sm text-slate-600">
            {totalAnswered > 0
              ? `Độ chính xác ${weightedAccuracy}% · ${
                  weakTopics.length > 0
                    ? `Cần ôn: ${weakTopics.slice(0, 2).join(', ')}`
                    : 'Chưa có chủ đề yếu'
                }`
              : 'Chưa có dữ liệu làm bài — bắt đầu luyện tập ngay'}
          </p>
        </Card>

        <Card className="p-4">
          <p className="text-sm text-slate-500">Sandbox &amp; Playground</p>
          <p className="mt-1 text-2xl font-bold">
            {snippets.length}/{maxSnippets}{' '}
            <span className="text-sm font-normal text-slate-500">snippets đã lưu</span>
          </p>
          <p className="text-sm text-slate-600">
            Hôm nay đã chạy: {codeUsed}/{codeLimit} lượt
          </p>
        </Card>

        {FEATURE_FLAGS.examsFlow && (
          <Card className="p-4">
            <p className="text-sm text-slate-500">Kỳ thi &amp; Kiểm tra</p>
            <p className="mt-1 text-2xl font-bold">
              {(exams ?? []).length}{' '}
              <span className="text-sm font-normal text-slate-500">kỳ thi</span>
            </p>
          </Card>
        )}

        <Card className="p-4">
          <p className="text-sm text-slate-500">Khoá học đang theo học</p>
          <p className="mt-1 text-2xl font-bold">
            {myCourses.length}{' '}
            <span className="text-sm font-normal text-slate-500">khoá học</span>
          </p>
          <p className="text-sm text-slate-600">
            {myCourses.length > 0
              ? `Đã hoàn thành ${
                  enrollments.filter((e) => e.progress === 100 || e.certificateIssued).length
                }/${myCourses.length} khoá`
              : 'Chưa đăng ký khoá học nào'}
          </p>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">Hạn mức luyện tập hôm nay</h3>
            <Badge color={practiceLimit !== Infinity && practiceUsed >= practiceLimit ? 'red' : 'green'}>
              {user?.plan} ·{' '}
              {practiceLimit === Infinity
                ? 'không giới hạn'
                : `còn ${Math.max(0, practiceLimit - practiceUsed)} câu`}
            </Badge>
          </div>
          <div className="mt-3">
            <QuotaBar used={practiceUsed} limit={practiceLimit} label="Câu hỏi luyện tập hôm nay" />
          </div>
          <Link to="/practice">
            <Button className="mt-4">Ôn tập AI →</Button>
          </Link>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">Lượt làm bài gần đây</h3>
            <Link to="/practice" className="text-xs font-semibold text-primary">
              Xem chi tiết →
            </Link>
          </div>
          {attempts.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">
              Bạn chưa có lượt nộp bài luyện tập nào. Hãy mở mục AI ôn tập để kiểm tra kiến thức.
            </p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {attempts.slice(0, 3).map((a) => (
                <li
                  key={a.id}
                  className="flex items-center justify-between rounded border border-border bg-surface px-3 py-2"
                >
                  <span>
                    {a.topic ? TOPIC_LABELS[a.topic as Topic] ?? a.topic : 'Đề tổng hợp'} (
                    {a.correctCount}/{a.totalQuestions} câu)
                  </span>
                  <Badge color={a.score >= 70 ? 'green' : 'amber'}>{a.score}%</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card className="p-5">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">Khoá học bạn đang theo học</h3>
          <Link to="/my-courses" className="text-sm font-semibold text-primary">
            Xem toàn bộ →
          </Link>
        </div>
        {myCourses.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">
            Bạn chưa đăng ký khoá học nào.{' '}
            <Link to="/courses" className="font-semibold text-primary">
              Khám phá khoá học →
            </Link>
          </p>
        ) : (
          <ul className="mt-3 space-y-3">
            {myCourses.map((c) => {
              const e = enrollments.find((x) => x.courseId === c.id)!;
              return (
                <li
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 first:border-0 first:pt-0"
                >
                  <div>
                    <p className="font-medium">{c.title}</p>
                    <p className="text-sm text-slate-500">
                      {e.completedLessons}/{e.totalLessons} bài · {e.progress}% hoàn thành
                    </p>
                  </div>
                  <Link to={`/courses/${c.id}`}>
                    <Button variant="outline">Tiếp tục học</Button>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
