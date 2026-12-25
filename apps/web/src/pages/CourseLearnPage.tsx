import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { LESSON_TYPE_LABELS, type Lesson, type LessonType } from '@devstudy/shared';
import {
  useCompleteLesson,
  useCourse,
  useEnrollments,
  useLessonAccess,
  useRunLessonCode,
  useSubmitLessonCode,
  useSubmitLessonQuiz,
} from '../features/courses/api';
import {
  CourseLearnSidebar,
  EmbeddedCodePlayground,
  LESSON_TYPE_ICON,
  LessonCodingWorkspace,
  LessonDocumentViewer,
  LessonQuizPanel,
} from '../features/courses/components/learn';
import { CertificateModal } from '../features/courses/components';
import { resolveStorageUrl } from '../lib/api-client';
import { useAuth } from '../features/auth/AuthContext';
import { useToast } from '../lib/toast';
import { Badge, Button, Card, EmptyState } from '../components/ui';

function isYouTubeUrl(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname.includes('youtube.com')) {
      const v = u.searchParams.get('v');
      return v ? `https://www.youtube.com/embed/${v}` : null;
    }
    if (u.hostname === 'youtu.be') {
      const id = u.pathname.replace('/', '');
      return id ? `https://www.youtube.com/embed/${id}` : null;
    }
  } catch {
    return null;
  }
  return null;
}

const VIDEO_SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;

export default function CourseLearnPage() {
  const { id = '', lessonId: routeLessonId } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const nav = useNavigate();

  const { data: c, isLoading } = useCourse(id);
  const { data: enrollments = [] } = useEnrollments(Boolean(user));
  const courseId = c?.id ?? id;

  const completeLessonMut = useCompleteLesson(courseId);
  const submitQuizMut = useSubmitLessonQuiz(courseId);
  const runCodeMut = useRunLessonCode(courseId);
  const submitCodeMut = useSubmitLessonCode(courseId);

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [selectedAttachmentIdx, setSelectedAttachmentIdx] = useState(0);
  const [certModalOpen, setCertModalOpen] = useState(false);
  const [activeCertCode, setActiveCertCode] = useState<string | null>(null);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [videoReloadTick, setVideoReloadTick] = useState(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const enrollment = useMemo(() => {
    if (c?.enrollment) return c.enrollment;
    if (!c) return null;
    return enrollments.find((e) => e.courseId === c.id) ?? null;
  }, [c, enrollments]);

  const isEnrolled = Boolean(c?.isEnrolled || enrollment);
  const isOwner = Boolean(user && c?.instructorId && user.id === c.instructorId);
  const canAccessAll = Boolean(
    isEnrolled || (user && (user.role === 'ADMIN' || user.role === 'MODERATOR' || isOwner))
  );

  const allLessons = useMemo(
    () => (c?.sections ?? []).flatMap((s) => s.lessons),
    [c?.sections]
  );

  const completedIds = useMemo(() => {
    const set = new Set<string>(enrollment?.completedLessonIds ?? []);
    for (const l of allLessons) {
      if (l.done) set.add(l.id);
    }
    return set;
  }, [enrollment?.completedLessonIds, allLessons]);

  const activeLesson = useMemo(() => {
    if (allLessons.length === 0) return null;
    if (routeLessonId) {
      const found = allLessons.find((l) => l.id === routeLessonId);
      if (found) return found;
    }
    if (canAccessAll) {
      return allLessons.find((l) => !completedIds.has(l.id)) ?? allLessons[0];
    }
    return allLessons.find((l) => l.free || l.isFreePreview) ?? allLessons[0];
  }, [allLessons, routeLessonId, canAccessAll, completedIds]);

  useEffect(() => {
    setSelectedAttachmentIdx(0);
    setVideoError(null);
    return () => {
      const el = videoRef.current;
      if (el) {
        try {
          el.pause();
          el.currentTime = 0;
        } catch {
          // ignore media reset errors
        }
      }
    };
  }, [activeLesson?.id]);

  const activeIndex = activeLesson
    ? allLessons.findIndex((l) => l.id === activeLesson.id)
    : -1;
  const prevLesson = activeIndex > 0 ? allLessons[activeIndex - 1] : null;
  const nextLesson =
    activeIndex >= 0 && activeIndex < allLessons.length - 1
      ? allLessons[activeIndex + 1]
      : null;

  const isLocked = Boolean(
    activeLesson && !canAccessAll && !activeLesson.free && !activeLesson.isFreePreview
  );

  const {
    data: lessonDetail,
    isLoading: lessonLoading,
    error: lessonError,
  } = useLessonAccess(
    courseId,
    activeLesson?.id ?? null,
    Boolean(c && activeLesson && !isLocked)
  );

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-surface">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  if (!c) {
    return (
      <div className="p-8">
        <EmptyState
          title="Không tìm thấy khoá học"
          action={
            <Link to="/courses">
              <Button>Về danh sách khoá học</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const totalCount = allLessons.length;
  const completedCount = completedIds.size;
  const progressPct =
    enrollment?.progress ??
    (totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0);

  const activeType: LessonType =
    lessonDetail?.lessonType || activeLesson?.lessonType || 'THEORY';
  const isPracticeLesson =
    activeType === 'CODING' ||
    lessonDetail?.type === 'practice' ||
    activeLesson?.type === 'practice';
  const hasCodingExercise = Boolean(lessonDetail?.codingExercise);
  const isSimplePractice = isPracticeLesson && !hasCodingExercise;
  const isDone = Boolean(activeLesson && completedIds.has(activeLesson.id));

  const goToLesson = (lesson: Lesson) => {
    nav(`/courses/${c.id}/learn/${lesson.id}`);
  };

  const handleMarkComplete = async () => {
    if (!activeLesson) return;
    if (!user) {
      toast.push('Bạn cần đăng nhập để lưu tiến độ học tập', 'info');
      nav('/login', { state: { redirect: `/courses/${c.id}/learn/${activeLesson.id}` } });
      return;
    }
    try {
      const res = await completeLessonMut.mutateAsync({
        lessonId: activeLesson.id,
        completed: !isDone,
      });
      if (res.certificate) {
        setActiveCertCode(res.certificate.code);
        setCertModalOpen(true);
        toast.push(
          `Chúc mừng! Bạn đã hoàn thành 100% khoá học — Chứng nhận ${res.certificate.code} đã được cấp!`
        );
      } else {
        toast.push(
          !isDone
            ? `Đã hoàn thành “${activeLesson.title}” (${res.enrollment.progress}%)`
            : `Đã bỏ đánh dấu hoàn thành “${activeLesson.title}”`
        );
      }
    } catch (err: any) {
      toast.push(err?.message || 'Không thể cập nhật tiến độ bài học', 'error');
    }
  };

  const attachments = lessonDetail?.attachments ?? [];
  const currentAttachment = attachments[selectedAttachmentIdx] ?? null;
  const ytEmbed = lessonDetail?.videoUrl ? isYouTubeUrl(lessonDetail.videoUrl) : null;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-surface">
      {/* Top CodeLearn Header Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-white px-4">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => setSidebarOpen((o) => !o)}
            className="rounded border border-border px-2 py-1 text-xs font-medium text-slate-600 hover:bg-surface"
            title="Ẩn/hiện danh sách chương"
          >
            ☰
          </button>
          <Link
            to={`/courses/${c.id}`}
            className="shrink-0 text-xs font-semibold text-slate-500 hover:text-primary"
          >
            ← Khoá học
          </Link>
          <span className="hidden text-slate-300 sm:inline">|</span>
          <h1 className="truncate text-sm font-bold text-ink">{c.title}</h1>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          {/* Progress pill */}
          <div className="hidden items-center gap-2 md:flex">
            <div className="h-2 w-28 overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full bg-emerald-500 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <span className="text-xs font-semibold text-slate-700">
              {completedCount}/{totalCount} ({progressPct}%)
            </span>
          </div>

          {enrollment?.certificateCode && (
            <Button
              variant="outline"
              onClick={() => {
                setActiveCertCode(enrollment.certificateCode!);
                setCertModalOpen(true);
              }}
            >
              🎓 Chứng nhận
            </Button>
          )}

          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              disabled={!prevLesson}
              onClick={() => prevLesson && goToLesson(prevLesson)}
            >
              ← Trước
            </Button>
            <Button
              disabled={!nextLesson}
              onClick={() => nextLesson && goToLesson(nextLesson)}
            >
              Tiếp →
            </Button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {sidebarOpen && (
          <div className="w-72 shrink-0 overflow-hidden">
            <CourseLearnSidebar
              sections={c.sections}
              activeLessonId={activeLesson?.id ?? null}
              completedIds={completedIds}
              canAccessAll={canAccessAll}
              onSelectLesson={goToLesson}
            />
          </div>
        )}

        <main className="min-w-0 flex-1 overflow-y-auto p-4 lg:p-6">
          {!activeLesson ? (
            <EmptyState title="Khoá học chưa có bài học nào" />
          ) : isLocked ? (
            <Card className="mx-auto max-w-lg p-8 text-center space-y-3">
              <p className="text-3xl">🔒</p>
              <h2 className="text-lg font-bold text-ink">Bài học dành cho học viên đã ghi danh</h2>
              <p className="text-sm text-slate-600">
                Hãy đăng ký khoá học để mở khoá toàn bộ giáo trình, video, slide, bài tập trắc nghiệm và thực hành lập trình.
              </p>
              <Link to={`/courses/${c.id}`}>
                <Button>Quay lại trang khoá học để đăng ký</Button>
              </Link>
            </Card>
          ) : lessonLoading ? (
            <div className="flex min-h-[300px] items-center justify-center">
              <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
            </div>
          ) : lessonError || !lessonDetail ? (
            <Card className="mx-auto max-w-lg border-red-200 bg-red-50 p-6 text-center text-sm text-red-700">
              {(lessonError as any)?.message || 'Không thể tải nội dung bài học lúc này.'}
            </Card>
          ) : (
            <div
              className={
                isPracticeLesson
                  ? 'mx-auto max-w-[1600px] space-y-4'
                  : 'mx-auto max-w-4xl space-y-4'
              }
            >
              {/* Lesson Title Header */}
              <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border bg-white p-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge color="blue">
                      {LESSON_TYPE_ICON[activeType]} {LESSON_TYPE_LABELS[activeType]}
                    </Badge>
                    <span className="text-xs text-slate-500">
                      {lessonDetail.durationMin} phút
                    </span>
                    {isDone && <Badge color="green">✓ Đã hoàn thành</Badge>}
                  </div>
                  <h2 className="mt-1.5 text-lg font-bold text-ink">{lessonDetail.title}</h2>
                  {lessonDetail.description && (
                    <p className="mt-1 text-xs text-slate-600">{lessonDetail.description}</p>
                  )}
                </div>

                {/* Manual complete toggle for non-auto-graded lessons (including simple practice without Judge0 tests) */}
                {activeType !== 'QUIZ' && !(isPracticeLesson && hasCodingExercise) && canAccessAll && (
                  <Button
                    variant={isDone ? 'outline' : 'primary'}
                    onClick={handleMarkComplete}
                    disabled={completeLessonMut.isPending}
                  >
                    {completeLessonMut.isPending
                      ? 'Đang lưu…'
                      : isDone
                        ? '✓ Đã hoàn thành'
                        : '✓ Đánh dấu hoàn thành'}
                  </Button>
                )}
              </div>

              {/* VIDEO player with speed, seek, and resume position */}
              {activeType === 'VIDEO' && (
                <Card className="overflow-hidden p-4 space-y-3">
                  {ytEmbed ? (
                    <iframe
                      src={ytEmbed}
                      title={lessonDetail.title}
                      allowFullScreen
                      className="aspect-video w-full rounded-lg border border-border"
                    />
                  ) : lessonDetail.videoUrl ? (
                    <>
                      <video
                        ref={videoRef}
                        key={`${lessonDetail.id}-${videoReloadTick}`}
                        src={resolveStorageUrl(lessonDetail.videoUrl)}
                        controls
                        playsInline
                        preload="metadata"
                        onLoadedMetadata={(e) => {
                          setVideoError(null);
                          const el = e.currentTarget;
                          el.playbackRate = playbackRate;
                          try {
                            const saved = Number(
                              localStorage.getItem(`devstudy_video_pos:${lessonDetail.id}`) || '0'
                            );
                            if (saved > 3 && saved < el.duration - 2) {
                              el.currentTime = saved;
                            }
                          } catch {
                            // ignore storage error
                          }
                        }}
                        onError={() => {
                          setVideoError(
                            'Không thể phát video bài giảng (kiểm tra kết nối, CORS hoặc định dạng/Content-Type từ server).'
                          );
                        }}
                        onTimeUpdate={(e) => {
                          try {
                            localStorage.setItem(
                              `devstudy_video_pos:${lessonDetail.id}`,
                              String(Math.floor(e.currentTarget.currentTime))
                            );
                          } catch {
                            // ignore storage error
                          }
                        }}
                        className="aspect-video w-full rounded-lg bg-black"
                      />
                      {videoError && (
                        <div
                          role="alert"
                          className="flex flex-wrap items-center justify-between gap-2 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
                        >
                          <span>{videoError}</span>
                          <Button
                            variant="outline"
                            onClick={() => {
                              setVideoError(null);
                              setVideoReloadTick((t) => t + 1);
                            }}
                          >
                            Thử lại
                          </Button>
                        </div>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface px-3 py-2 text-xs">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              if (videoRef.current) {
                                videoRef.current.currentTime = Math.max(
                                  0,
                                  videoRef.current.currentTime - 10
                                );
                              }
                            }}
                            className="rounded border border-border bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                          >
                            ↺ −10s
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (videoRef.current) {
                                videoRef.current.currentTime = Math.min(
                                  videoRef.current.duration || Infinity,
                                  videoRef.current.currentTime + 10
                                );
                              }
                            }}
                            className="rounded border border-border bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                          >
                            +10s ↻
                          </button>
                        </div>
                        <div className="flex items-center gap-1">
                          <span className="mr-1 text-slate-500">Tốc độ:</span>
                          {VIDEO_SPEEDS.map((spd) => (
                            <button
                              key={spd}
                              type="button"
                              onClick={() => {
                                setPlaybackRate(spd);
                                if (videoRef.current) videoRef.current.playbackRate = spd;
                              }}
                              className={`rounded px-2 py-0.5 font-mono transition-colors ${playbackRate === spd
                                  ? 'bg-primary text-white font-semibold'
                                  : 'border border-border bg-white text-slate-700 hover:bg-slate-50'
                                }`}
                            >
                              {spd}x
                            </button>
                          ))}
                        </div>
                      </div>
                    </>
                  ) : (
                    <p className="py-12 text-center text-sm text-slate-500">
                      Bài học này chưa có video bài giảng.
                    </p>
                  )}
                </Card>
              )}

              {/* DOCUMENT / SLIDE inline viewer */}
              {(activeType === 'DOCUMENT' || activeType === 'SLIDE') && (
                <Card className="p-4 space-y-3">
                  {attachments.length > 1 && (
                    <div className="flex flex-wrap gap-2 border-b border-border pb-2">
                      {attachments.map((att, idx) => (
                        <button
                          key={att.id}
                          type="button"
                          onClick={() => setSelectedAttachmentIdx(idx)}
                          className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${idx === selectedAttachmentIdx
                              ? 'bg-primary text-white'
                              : 'bg-surface text-slate-700 hover:bg-slate-200'
                            }`}
                        >
                          📄 {att.title}
                        </button>
                      ))}
                    </div>
                  )}

                  <LessonDocumentViewer
                    key={`${lessonDetail.id}-${currentAttachment?.id ?? activeType}`}
                    courseId={courseId}
                    lessonId={lessonDetail.id}
                    mode={activeType === 'SLIDE' ? 'slide' : 'attachment'}
                    attachment={currentAttachment}
                    fallbackUrl={
                      activeType === 'SLIDE'
                        ? lessonDetail.slideUrl
                        : lessonDetail.attachmentUrl
                    }
                    title={currentAttachment?.title || lessonDetail.title}
                  />
                </Card>
              )}

              {/* Simple PRACTICE lesson (no Judge0 codingExercise): always show Code Playground alongside prompt/attachments */}
              {isSimplePractice &&
                (lessonDetail.contentMarkdown || attachments.length > 0 ? (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
                    <div className="min-w-0 space-y-4">
                      {lessonDetail.contentMarkdown && (
                        <Card className="p-5">
                          <h3 className="mb-2 text-sm font-bold text-emerald-700">
                            Đề bài / Hướng dẫn thực hành
                          </h3>
                          <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                            {lessonDetail.contentMarkdown}
                          </div>
                        </Card>
                      )}

                      {attachments.length > 0 && (
                        <Card className="p-4 space-y-3">
                          <h3 className="text-sm font-bold text-ink">
                            Tệp bài tập / lab đính kèm ({attachments.length})
                          </h3>
                          {attachments.length > 1 && (
                            <div className="flex flex-wrap gap-2">
                              {attachments.map((att, idx) => (
                                <button
                                  key={att.id}
                                  type="button"
                                  onClick={() => setSelectedAttachmentIdx(idx)}
                                  className={`rounded-md px-3 py-1.5 text-xs font-medium ${idx === selectedAttachmentIdx
                                      ? 'bg-primary text-white'
                                      : 'bg-surface text-slate-700 hover:bg-slate-200'
                                    }`}
                                >
                                  📄 {att.title}
                                </button>
                              ))}
                            </div>
                          )}
                          {currentAttachment && (
                            <LessonDocumentViewer
                              key={`${lessonDetail.id}-practice-${currentAttachment.id}`}
                              courseId={courseId}
                              lessonId={lessonDetail.id}
                              mode="attachment"
                              attachment={currentAttachment}
                              title={currentAttachment.title}
                            />
                          )}
                        </Card>
                      )}
                    </div>

                    <div className="min-w-0 lg:sticky lg:top-4">
                      <EmbeddedCodePlayground
                        key={lessonDetail.id}
                        lessonId={lessonDetail.id}
                        lessonTitle={lessonDetail.title}
                        redirectPath={`/courses/${c.id}/learn/${lessonDetail.id}`}
                      />
                    </div>
                  </div>
                ) : (
                  <EmbeddedCodePlayground
                    key={lessonDetail.id}
                    lessonId={lessonDetail.id}
                    lessonTitle={lessonDetail.title}
                    redirectPath={`/courses/${c.id}/learn/${lessonDetail.id}`}
                    editorHeight="440px"
                  />
                ))}

              {/* THEORY / non-practice lesson notes */}
              {lessonDetail.contentMarkdown && !isPracticeLesson && (
                <Card className="p-6">
                  <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                    {lessonDetail.contentMarkdown}
                  </div>
                </Card>
              )}

              {/* Supplementary attachments on THEORY / VIDEO lessons */}
              {!isPracticeLesson &&
                (activeType === 'THEORY' || activeType === 'VIDEO') &&
                attachments.length > 0 && (
                  <Card className="p-4 space-y-3">
                    <h3 className="text-sm font-bold text-ink">
                      Tài liệu đính kèm ({attachments.length})
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {attachments.map((att, idx) => (
                        <button
                          key={att.id}
                          type="button"
                          onClick={() => setSelectedAttachmentIdx(idx)}
                          className={`rounded-md px-3 py-1.5 text-xs font-medium ${idx === selectedAttachmentIdx
                              ? 'bg-primary text-white'
                              : 'bg-surface text-slate-700 hover:bg-slate-200'
                            }`}
                        >
                          📄 {att.title}
                        </button>
                      ))}
                    </div>
                    {currentAttachment && (
                      <LessonDocumentViewer
                        key={`${lessonDetail.id}-supp-${currentAttachment.id}`}
                        courseId={courseId}
                        lessonId={lessonDetail.id}
                        mode="attachment"
                        attachment={currentAttachment}
                        title={currentAttachment.title}
                      />
                    )}
                  </Card>
                )}

              {/* QUIZ Panel */}
              {activeType === 'QUIZ' && (
                <LessonQuizPanel
                  questions={lessonDetail.quizQuestions ?? []}
                  isSubmitting={submitQuizMut.isPending}
                  onSubmit={async (answers) => {
                    if (!user) {
                      toast.push('Vui lòng đăng nhập để nộp bài trắc nghiệm', 'info');
                      nav('/login', {
                        state: { redirect: `/courses/${c.id}/learn/${lessonDetail.id}` },
                      });
                      throw new Error('Yêu cầu đăng nhập');
                    }
                    const res = await submitQuizMut.mutateAsync({
                      lessonId: lessonDetail.id,
                      body: { answers },
                    });
                    if (res.passed) {
                      toast.push(`🎉 Đạt ${res.score}% — Đã hoàn thành bài trắc nghiệm!`);
                    }
                    return res;
                  }}
                />
              )}

              {/* CODING Split-Screen Workspace */}
              {isPracticeLesson && lessonDetail.codingExercise && (
                <LessonCodingWorkspace
                  exercise={lessonDetail.codingExercise}
                  lastSubmission={lessonDetail.lastSubmission}
                  isRunning={runCodeMut.isPending}
                  isSubmitting={submitCodeMut.isPending}
                  onRunCode={async (payload) => {
                    if (!user) {
                      toast.push('Vui lòng đăng nhập để chạy thử code', 'info');
                      nav('/login', {
                        state: { redirect: `/courses/${c.id}/learn/${lessonDetail.id}` },
                      });
                      throw new Error('Yêu cầu đăng nhập');
                    }
                    return runCodeMut.mutateAsync({
                      lessonId: lessonDetail.id,
                      body: payload,
                    });
                  }}
                  onSubmitCode={async (payload) => {
                    if (!user) {
                      toast.push('Vui lòng đăng nhập để nộp bài lập trình', 'info');
                      nav('/login', {
                        state: { redirect: `/courses/${c.id}/learn/${lessonDetail.id}` },
                      });
                      throw new Error('Yêu cầu đăng nhập');
                    }
                    const res = await submitCodeMut.mutateAsync({
                      lessonId: lessonDetail.id,
                      body: payload,
                    });
                    if (res.passed) {
                      toast.push('🎉 Pass 100% test cases — Đã hoàn thành bài thực hành!');
                    }
                    return res;
                  }}
                />
              )}
              {/* Bottom Lesson Navigation Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-white px-4 py-3">
                <Button
                  variant="outline"
                  disabled={!prevLesson}
                  onClick={() => prevLesson && goToLesson(prevLesson)}
                >
                  ← Bài trước
                </Button>

                {activeType !== 'QUIZ' && !(isPracticeLesson && hasCodingExercise) && canAccessAll && (
                  <Button
                    variant={isDone ? 'outline' : 'primary'}
                    onClick={handleMarkComplete}
                    disabled={completeLessonMut.isPending}
                  >
                    {completeLessonMut.isPending
                      ? 'Đang lưu…'
                      : isDone
                        ? '✓ Đã hoàn thành bài này'
                        : '✓ Đánh dấu hoàn thành'}
                  </Button>
                )}

                <Button
                  disabled={!nextLesson}
                  onClick={() => nextLesson && goToLesson(nextLesson)}
                >
                  Bài tiếp theo →
                </Button>
              </div>
            </div>
          )}
        </main>
      </div>

      {activeCertCode && (
        <CertificateModal
          open={certModalOpen}
          onClose={() => setCertModalOpen(false)}
          certificateCode={activeCertCode}
        />
      )}
    </div>
  );
}
