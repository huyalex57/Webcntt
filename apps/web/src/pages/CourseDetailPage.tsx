import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Lesson } from '@devstudy/shared';
import {
  useCompleteLesson,
  useCourse,
  useCourseRatings,
  useCreateCourseOrder,
  useEnrollments,
  useLessonAccess,
  useRateCourse,
} from '../features/courses/api';
import { CertificateModal, CourseThumbnail, SyllabusAccordion } from '../features/courses/components';
import { useAuth } from '../features/auth/AuthContext';
import { useToast } from '../lib/toast';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  PageHeader,
  Textarea,
} from '../components/ui';
import { formatVND } from '../lib/utils';
import {
  useCourseLearningPath,
  useGenerateLearningPath,
  GeneratePathFormModal,
  LearningPathTimeline,
} from '../features/learning-path';

export default function CourseDetailPage() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const nav = useNavigate();

  const { data: c, isLoading } = useCourse(id);
  const { data: enrollments = [] } = useEnrollments(Boolean(user));
  const { data: reviews = [] } = useCourseRatings(c?.id ?? id, Boolean(c?.id ?? id));

  const createOrderMut = useCreateCourseOrder();
  const completeLessonMut = useCompleteLesson(c?.id ?? id);
  const rateCourseMut = useRateCourse(c?.id ?? id);

  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);
  const [highlightedLessonId, setHighlightedLessonId] = useState<string | null>(null);
  const [isGenerateModalOpen, setIsGenerateModalOpen] = useState(false);
  const [completingLessonId, setCompletingLessonId] = useState<string | null>(null);
  const [videoLoadError, setVideoLoadError] = useState(false);

  const { data: learningPath } = useCourseLearningPath(c?.id ?? id, user?.id);
  const generatePathMutation = useGenerateLearningPath(c?.id ?? id);

  // Certificate modal state
  const [certModalOpen, setCertModalOpen] = useState(false);
  const [activeCertCode, setActiveCertCode] = useState<string | null>(null);

  // Rating form state
  const [ratingStars, setRatingStars] = useState(5);
  const [ratingComment, setRatingComment] = useState('');

  const myExistingReview = useMemo(
    () => (user ? reviews.find((r) => r.userId === user.id) ?? null : null),
    [reviews, user]
  );

  useEffect(() => {
    if (myExistingReview) {
      setRatingStars(myExistingReview.rating);
      setRatingComment(myExistingReview.comment ?? '');
    } else {
      setRatingStars(5);
      setRatingComment('');
    }
  }, [myExistingReview]);

  const enrollment = useMemo(() => {
    if (c?.enrollment) return c.enrollment;
    if (!c) return null;
    return enrollments.find((e) => e.courseId === c.id) ?? null;
  }, [c, enrollments]);

  const isEnrolled = Boolean(c?.isEnrolled || enrollment);
  const isOwner = Boolean(user && c?.instructorId && user.id === c.instructorId);
  const canPreviewAll = Boolean(
    user && (user.role === 'ADMIN' || user.role === 'MODERATOR' || isOwner)
  );

  const allLessons = useMemo(
    () => (c?.sections ?? []).flatMap((s) => s.lessons),
    [c?.sections]
  );

  // Auto-select the first accessible lesson when course loads
  useEffect(() => {
    if (!c || allLessons.length === 0) return;
    const stillValid = selectedLessonId && allLessons.some((l) => l.id === selectedLessonId);
    if (stillValid) return;

    if (isEnrolled || canPreviewAll) {
      const nextUndone = allLessons.find((l) => !l.done);
      setSelectedLessonId((nextUndone ?? allLessons[0]).id);
    } else {
      const firstFree = allLessons.find((l) => Boolean(l.isFreePreview ?? l.free));
      setSelectedLessonId(firstFree?.id ?? null);
    }
  }, [c, allLessons, isEnrolled, canPreviewAll, selectedLessonId]);

  useEffect(() => {
    setVideoLoadError(false);
  }, [selectedLessonId]);

  const {
    data: lessonDetail,
    isLoading: loadingLesson,
    error: lessonError,
    refetch: refetchLesson,
  } = useLessonAccess(
    c?.id ?? '',
    selectedLessonId,
    Boolean(c?.id && selectedLessonId)
  );

  if (isLoading) {
    return <p className="text-sm text-slate-500">Đang tải thông tin khoá học…</p>;
  }
  if (!c) {
    return (
      <EmptyState
        title="Không tìm thấy khoá học"
        action={
          <Link to="/courses">
            <Button>Về danh sách</Button>
          </Link>
        }
      />
    );
  }

  const completedLessonIds = enrollment?.completedLessonIds;
  const currentCertCode = activeCertCode ?? enrollment?.certificateCode ?? null;

  const handleSelectLesson = (lesson: Lesson) => {
    setSelectedLessonId(lesson.id);
    setVideoLoadError(false);
  };

  const handleLockedLessonClick = (lesson: Lesson) => {
    toast.push(
      `Bài “${lesson.title}” yêu cầu đăng ký khoá học. Bạn có thể xem trước các bài Học thử miễn phí hoặc bấm “Đăng ký ngay”.`,
      'info'
    );
  };

  const handleGeneratePath = async (formData: any) => {
    try {
      const createdPath = await generatePathMutation.mutateAsync(formData);
      toast.push(
        `Google Gemini (${createdPath.modelName}) đã tạo lộ trình thích ứng thành công!`,
        'success'
      );
    } catch (err: any) {
      toast.push(err.message || 'Lỗi khi tạo lộ trình học tập', 'error');
    }
  };

  const handleReviewLesson = (lesson: { lessonId: string; title: string }) => {
    const normalizedTarget = lesson.title.trim().toLowerCase();
    const matched =
      allLessons.find((l) => l.id === lesson.lessonId) ??
      allLessons.find((l) => l.title.trim().toLowerCase() === normalizedTarget) ??
      allLessons.find((l) => l.title.trim().toLowerCase().includes(normalizedTarget)) ??
      allLessons[0];

    if (matched) {
      setHighlightedLessonId(matched.id);
      if (isEnrolled || canPreviewAll || Boolean(matched.isFreePreview ?? matched.free)) {
        setSelectedLessonId(matched.id);
      }
      requestAnimationFrame(() => {
        const el =
          document.getElementById(`lesson-item-${matched.id}`) ??
          document.getElementById('course-syllabus');
        if (el && typeof el.scrollIntoView === 'function') {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      });
    } else {
      document.getElementById('course-syllabus')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }
    toast.push(`Đang mở lại bài học cần ôn tập: ${lesson.title}`, 'info');
  };

  const handleToggleLessonComplete = async (lesson: Lesson, nextDone: boolean) => {
    if (!user) {
      nav('/login', { state: { redirect: `/courses/${c.id}` } });
      return;
    }
    setCompletingLessonId(lesson.id);
    try {
      const res = await completeLessonMut.mutateAsync({
        lessonId: lesson.id,
        completed: nextDone,
      });
      if (res.certificate) {
        setActiveCertCode(res.certificate.code);
        setCertModalOpen(true);
        toast.push(
          `Chúc mừng! Bạn đã hoàn thành 100% khoá học — Chứng nhận ${res.certificate.code} đã được cấp!`
        );
      } else {
        toast.push(
          nextDone
            ? `Đã đánh dấu hoàn thành “${lesson.title}” (${res.enrollment.progress}%)`
            : `Đã bỏ đánh dấu hoàn thành “${lesson.title}”`
        );
      }
    } catch (err: any) {
      toast.push(err?.message || 'Không thể cập nhật tiến độ bài học', 'error');
    } finally {
      setCompletingLessonId(null);
    }
  };

  const handleBuyCourse = async () => {
    if (!user) {
      nav('/login', { state: { redirect: `/courses/${c.id}` } });
      toast.push('Bạn cần đăng nhập để mua khoá học', 'info');
      return;
    }
    try {
      const order = await createOrderMut.mutateAsync({
        courseId: c.id,
        provider: 'MOCK_GATEWAY',
      });
      if (order.status === 'PAID') {
        toast.push('Đăng ký khoá học miễn phí thành công! Bạn có thể bắt đầu học ngay.');
        return;
      }
      toast.push(`Đã khởi tạo đơn hàng ${order.orderCode} (PENDING) — Chuyển sang trang thanh toán`);
      nav(`/checkout/${order.orderId}`, { state: { order } });
    } catch (err: any) {
      toast.push(err?.message || 'Không thể tạo đơn hàng cho khoá học này', 'error');
    }
  };

  const handleSubmitReview = async () => {
    try {
      await rateCourseMut.mutateAsync({
        rating: ratingStars,
        comment: ratingComment.trim() || undefined,
      });
      setRatingComment('');
      toast.push('Cảm ơn bạn đã gửi đánh giá khoá học!');
    } catch (err: any) {
      toast.push(err?.message || 'Không thể gửi đánh giá khoá học', 'error');
    }
  };

  const selectedLessonMeta = allLessons.find((l) => l.id === selectedLessonId) ?? null;
  const isSelectedDone = selectedLessonMeta
    ? completedLessonIds
      ? completedLessonIds.includes(selectedLessonMeta.id)
      : Boolean(lessonDetail?.done ?? selectedLessonMeta.done)
    : false;

  return (
    <div className="space-y-4">
      <PageHeader
        title={c.title}
        subtitle={`${c.instructor} · ${c.instructorRole} · ★ ${c.rating} (${c.ratingCount.toLocaleString(
          'vi-VN'
        )} đánh giá) · ${c.students.toLocaleString('vi-VN')} học viên`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {allLessons.length > 0 && (
              <Link to={`/courses/${c.id}/learn`}>
                <Button>
                  {isEnrolled ? '▶ Vào không gian học tập' : '▶ Học thử bài đầu'}
                </Button>
              </Link>
            )}
            {isEnrolled && (
              <Button
                className="bg-indigo-600 hover:bg-indigo-700"
                onClick={() => setIsGenerateModalOpen(true)}
              >
                ✨ {learningPath ? 'Tạo lại lộ trình AI' : 'Tạo lộ trình AI cá nhân hoá'}
              </Button>
            )}
          </div>
        }
      />

      {/* Course Overview Hero Banner */}
      <Card className="overflow-hidden border-border bg-white p-0">
        <div className="grid gap-6 p-5 md:grid-cols-12 md:p-6">
          <div className="md:col-span-4">
            <div className="aspect-[16/10] w-full overflow-hidden rounded-lg border border-border bg-slate-900">
              <CourseThumbnail
                src={c.thumbnailUrl}
                alt={c.title}
                category={c.category}
                emptyHint={c.title}
                subtitle={`GV: ${c.instructor}`}
                className="h-full w-full"
              />
            </div>
          </div>

          <div className="flex flex-col justify-between md:col-span-8">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge color="navy">{c.category}</Badge>
                <Badge>{c.level}</Badge>
                {c.certificate && <Badge color="green">🎓 Có chứng nhận</Badge>}
              </div>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-700">{c.description}</p>

              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-md border border-border bg-surface px-3 py-2">
                  <p className="text-[11px] text-slate-500">Số chương</p>
                  <p className="text-sm font-bold text-ink">{c.sections.length} chương</p>
                </div>
                <div className="rounded-md border border-border bg-surface px-3 py-2">
                  <p className="text-[11px] text-slate-500">Bài học</p>
                  <p className="text-sm font-bold text-ink">{c.lessonsCount} bài</p>
                </div>
                <div className="rounded-md border border-border bg-surface px-3 py-2">
                  <p className="text-[11px] text-slate-500">Thời lượng</p>
                  <p className="text-sm font-bold text-ink">{c.hours} giờ</p>
                </div>
                <div className="rounded-md border border-border bg-surface px-3 py-2">
                  <p className="text-[11px] text-slate-500">Thực hành</p>
                  <p className="text-sm font-bold text-ink">{c.labs} bài lab</p>
                </div>
              </div>
            </div>

            {isEnrolled && enrollment && (
              <div className="mt-4 space-y-1.5 rounded-md border border-emerald-200 bg-emerald-50/50 p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-emerald-900">
                    Tiến độ hoàn thành: {enrollment.completedLessons}/{enrollment.totalLessons} bài
                  </span>
                  <span className="font-bold text-emerald-700">{enrollment.progress}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-emerald-200/70">
                  <div
                    className="h-full bg-emerald-600 transition-all duration-300"
                    style={{ width: `${enrollment.progress}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {/* AI Learning Path Banner / Timeline if exists */}
          {learningPath ? (
            <LearningPathTimeline
              path={learningPath}
              courseId={c.id}
              sections={c.sections}
              onReviewLesson={handleReviewLesson}
            />
          ) : isEnrolled ? (
            <Card className="p-5 border-dashed border-indigo-300 bg-indigo-50/40 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-indigo-700">
                    Trợ lý Học tập Thông minh
                  </span>
                  <Badge color="navy">Google Gemini AI</Badge>
                </div>
                <h4 className="font-bold text-slate-900 text-sm mt-0.5">
                  Bạn chưa tạo Lộ trình học tập thích ứng cho khoá học này
                </h4>
                <p className="text-xs text-slate-600 mt-1">
                  AI sẽ phân tích đề cương khoá học và hồ sơ năng lực của bạn để tự động chia chặng và kiểm tra xét duyệt.
                </p>
              </div>
              <Button
                className="bg-indigo-600 hover:bg-indigo-700 shrink-0 px-3 py-1.5 text-xs"
                onClick={() => setIsGenerateModalOpen(true)}
              >
                Tạo lộ trình ngay
              </Button>
            </Card>
          ) : null}

          {/* Course Description */}
          <Card className="p-5">
            <div className="flex flex-wrap gap-2">
              <Badge color="navy">{c.category}</Badge>
              <Badge>{c.level}</Badge>
              {c.status && c.status !== 'PUBLISHED' && (
                <Badge color="amber">Trạng thái: {c.status}</Badge>
              )}
            </div>
            <p className="mt-3 text-sm leading-relaxed text-slate-700">{c.description}</p>
            <div className="mt-3 flex flex-wrap gap-4 text-sm text-slate-600">
              <span>{c.hours} giờ video</span>
              <span>{c.lessonsCount} bài học</span>
              <span>{c.labs} lab Sandbox</span>
              <span>
                {c.certificate ? 'Cấp chứng nhận khi hoàn thành 100%' : 'Không cấp chứng nhận'}
              </span>
            </div>
          </Card>

          {/* Lesson Player (S3 Presigned URL + Markdown Content) */}
          {selectedLessonId && (
            <Card className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold text-ink">
                      {lessonDetail?.title || selectedLessonMeta?.title || 'Nội dung bài giảng'}
                    </h3>
                    {(lessonDetail?.isFreePreview ?? selectedLessonMeta?.free) && (
                      <Badge color="green">Học thử miễn phí</Badge>
                    )}
                  </div>
                  {lessonDetail?.durationMin && (
                    <p className="mt-0.5 text-xs text-slate-500">
                      Thời lượng dự kiến: {lessonDetail.durationMin} phút
                    </p>
                  )}
                </div>

                {isEnrolled && selectedLessonMeta && (
                  <Button
                    variant={isSelectedDone ? 'outline' : 'primary'}
                    disabled={completingLessonId === selectedLessonMeta.id}
                    onClick={() =>
                      handleToggleLessonComplete(selectedLessonMeta, !isSelectedDone)
                    }
                  >
                    {completingLessonId === selectedLessonMeta.id
                      ? 'Đang lưu tiến độ…'
                      : isSelectedDone
                        ? 'Đã hoàn thành ✓ (Nhấn để bỏ)'
                        : 'Đánh dấu hoàn thành bài học'}
                  </Button>
                )}
              </div>

              {loadingLesson ? (
                <p className="mt-4 text-sm text-slate-500">
                  Đang tải nội dung bài giảng &amp; liên kết video bảo mật…
                </p>
              ) : lessonError ? (
                <div className="mt-4 rounded border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                  <p>{(lessonError as any)?.message || 'Bạn cần đăng ký khoá học để xem bài này.'}</p>
                  <Button
                    variant="outline"
                    className="mt-2"
                    onClick={() => refetchLesson()}
                  >
                    Thử tải lại
                  </Button>
                </div>
              ) : lessonDetail ? (
                <div className="mt-4 space-y-4">
                  {lessonDetail.videoUrl && !videoLoadError ? (
                    <div className="overflow-hidden rounded-lg bg-slate-950">
                      <video
                        key={lessonDetail.videoUrl}
                        controls
                        className="aspect-video w-full"
                        src={lessonDetail.videoUrl}
                        onError={() => setVideoLoadError(true)}
                      />
                    </div>
                  ) : lessonDetail.videoUrl && videoLoadError ? (
                    <div className="rounded border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                      <p>Phiên phát video bảo mật đã hết hạn hoặc không thể tải luồng video.</p>
                      <Button
                        variant="outline"
                        className="mt-2"
                        onClick={() => {
                          setVideoLoadError(false);
                          refetchLesson();
                        }}
                      >
                        Tải lại phiên phát video
                      </Button>
                    </div>
                  ) : null}

                  {lessonDetail.contentMarkdown ? (
                    <div className="whitespace-pre-wrap rounded border border-border bg-surface p-4 text-sm leading-relaxed text-slate-700">
                      {lessonDetail.contentMarkdown}
                    </div>
                  ) : (
                    !lessonDetail.videoUrl && (
                      <p className="text-sm text-slate-500">
                        Bài giảng này chưa có nội dung video hoặc tài liệu đính kèm.
                      </p>
                    )
                  )}

                  {lessonDetail.attachmentUrl && (
                    <div className="flex items-center justify-between rounded border border-border bg-white px-3 py-2 text-sm">
                      <span className="text-slate-700">Tài liệu đính kèm bài giảng</span>
                      <a
                        href={lessonDetail.attachmentUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold text-primary hover:underline"
                      >
                        Tải tài liệu →
                      </a>
                    </div>
                  )}
                </div>
              ) : null}
            </Card>
          )}

          {/* Syllabus Accordion (compatible with LearningPathTimeline highlightedLessonId) */}
          <SyllabusAccordion
            sections={c.sections}
            isEnrolled={isEnrolled}
            canPreviewAll={canPreviewAll}
            activeLessonId={selectedLessonId}
            highlightedLessonId={highlightedLessonId}
            completedLessonIds={completedLessonIds}
            completingLessonId={completingLessonId}
            onSelectLesson={handleSelectLesson}
            onToggleComplete={handleToggleLessonComplete}
            onLockedLessonClick={handleLockedLessonClick}
          />

          {/* Progress Bar & Certificate Card */}
          {enrollment && (
            <Card className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">
                  Tiến độ của bạn: {enrollment.progress}% ({enrollment.completedLessons}/
                  {enrollment.totalLessons} bài)
                </h3>
                {enrollment.certificateIssued && (
                  <Badge color="green">Đã hoàn thành 100%</Badge>
                )}
              </div>
              <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full bg-tertiary transition-all"
                  style={{ width: `${enrollment.progress}%` }}
                />
              </div>
              {enrollment.certificateIssued ? (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-emerald-700">
                    Chúc mừng! Bạn đã hoàn thành 100% — Chứng nhận{' '}
                    {currentCertCode ? `(${currentCertCode})` : ''} đã được cấp.
                  </p>
                  {currentCertCode && (
                    <Button
                      variant="outline"
                      onClick={() => {
                        setActiveCertCode(currentCertCode);
                        setCertModalOpen(true);
                      }}
                    >
                      Xem chứng nhận
                    </Button>
                  )}
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-500">
                  Hoàn thành đủ 100% các bài học trong đề cương để hệ thống tự động cấp chứng nhận
                  kèm mã tra cứu công khai.
                </p>
              )}
            </Card>
          )}

          {/* Ratings & Reviews Section */}
          <Card className="p-5">
            <h3 className="font-semibold">
              Đánh giá &amp; Nhận xét ({reviews.length})
            </h3>

            {isEnrolled && (
              <div className="mt-3 space-y-3 rounded border border-border bg-surface p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-slate-700">Đánh giá của bạn:</span>
                  <div className="flex gap-1">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setRatingStars(star)}
                        aria-label={`Đánh giá ${star} sao`}
                        className={`text-lg transition-transform hover:scale-110 ${
                          star <= ratingStars ? 'text-amber-500' : 'text-slate-300'
                        }`}
                      >
                        ★
                      </button>
                    ))}
                  </div>
                  <span className="text-xs text-slate-500">({ratingStars}/5 sao)</span>
                </div>
                <Field label="Nhận xét về nội dung khoá học (tuỳ chọn)">
                  <Textarea
                    rows={3}
                    value={ratingComment}
                    onChange={(e) => setRatingComment(e.target.value)}
                    placeholder="Chia sẻ trải nghiệm học tập, chất lượng bài giảng và bài tập thực hành…"
                  />
                </Field>
                <div className="flex justify-end">
                  <Button onClick={handleSubmitReview} disabled={rateCourseMut.isPending}>
                    {rateCourseMut.isPending ? 'Đang gửi…' : 'Gửi đánh giá'}
                  </Button>
                </div>
              </div>
            )}

            {reviews.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">
                Chưa có nhận xét nào cho khoá học này.
              </p>
            ) : (
              <ul className="mt-4 space-y-3">
                {reviews.map((rev) => (
                  <li
                    key={rev.id}
                    className="border-t border-border pt-3 first:border-0 first:pt-0"
                  >
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="font-semibold text-ink">{rev.author}</span>
                      <span className="text-amber-500">
                        {'★'.repeat(rev.rating)}
                        <span className="text-slate-300">{'★'.repeat(5 - rev.rating)}</span>
                      </span>
                    </div>
                    {rev.comment && (
                      <p className="mt-1 text-sm text-slate-600">{rev.comment}</p>
                    )}
                    <p className="mt-1 text-xs text-slate-400">
                      {new Date(rev.createdAt).toLocaleDateString('vi-VN')}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        {/* Sticky Purchase / Enrollment Card */}
        <Card className="h-fit p-5">
          {!isEnrolled && (
            <>
              <p>
                <span className="text-2xl font-bold text-primary">
                  {c.price === 0 ? 'Miễn phí' : formatVND(c.price)}
                </span>{' '}
                {c.originalPrice > c.price && (
                  <span className="text-slate-400 line-through">{formatVND(c.originalPrice)}</span>
                )}
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Hỗ trợ SV 60% · Học thử các bài mở miễn phí trước khi đăng ký
              </p>
            </>
          )}

          {c.status && c.status !== 'PUBLISHED' ? (
            <div className="mt-4 space-y-2 rounded border border-amber-200 bg-amber-50 p-3">
              <Badge color="amber">Trạng thái: {c.status}</Badge>
              <p className="text-xs text-amber-900">
                Khoá học chưa được xuất bản nên học viên chưa thể đăng ký.
              </p>
              {canPreviewAll && (
                <Link to="/admin" className="inline-block text-xs font-semibold text-primary hover:underline">
                  Quay lại trang Kiểm duyệt →
                </Link>
              )}
            </div>
          ) : isEnrolled ? (
            <div className="space-y-3">
              <Badge color="green">Đã đăng ký — Enrollment đang hoạt động</Badge>
              <p className="text-sm text-slate-600">
                Bạn có quyền truy cập toàn bộ bài giảng video, tài liệu, theo dõi tiến độ và tạo lộ trình học tập thích ứng cho khoá học này.
              </p>
              <Link to="/my-courses">
                <Button className="w-full" variant="outline">
                  Về Khoá học của tôi
                </Button>
              </Link>
            </div>
          ) : isOwner ? (
            <div className="mt-4 space-y-2">
              <Badge color="blue">Bạn là giảng viên của khoá học này</Badge>
              <p className="text-xs text-slate-600">
                Bạn có thể xem trước toàn bộ bài giảng và quản lý nội dung khoá học.
              </p>
            </div>
          ) : canPreviewAll ? (
            <div className="mt-4 space-y-2 rounded border border-blue-200 bg-blue-50 p-3">
              <Badge color="blue">Quyền xem trước ({user?.role})</Badge>
              <p className="text-xs text-slate-600">
                Tài khoản {user?.role} được phép xem trước toàn bộ nội dung bài giảng để kiểm duyệt và quản trị.
              </p>
            </div>
          ) : (
            <Button
              className="mt-4 w-full"
              disabled={createOrderMut.isPending}
              onClick={handleBuyCourse}
            >
              {createOrderMut.isPending
                ? 'Đang tạo đơn hàng…'
                : c.price === 0
                  ? 'Đăng ký học miễn phí'
                  : 'Đăng ký ngay — Mua lẻ'}
            </Button>
          )}
        </Card>
      </div>

      <GeneratePathFormModal
        open={isGenerateModalOpen}
        onClose={() => setIsGenerateModalOpen(false)}
        onSubmit={handleGeneratePath}
        isPending={generatePathMutation.isPending}
        courseTitle={c.title}
      />

      <CertificateModal
        open={certModalOpen}
        onClose={() => setCertModalOpen(false)}
        certificateCode={currentCertCode}
        fallbackCourseTitle={c.title}
        fallbackRecipientName={user?.displayName}
        fallbackInstructorName={c.instructor}
      />
    </div>
  );
}
