import type { Lesson, Section } from '@devstudy/shared';
import { Badge } from '../../../components/ui/Badge';
import { Card } from '../../../components/ui/Card';

export interface SyllabusAccordionProps {
  sections: Section[];
  isEnrolled?: boolean;
  canPreviewAll?: boolean;
  activeLessonId?: string | null;
  highlightedLessonId?: string | null;
  completedLessonIds?: string[];
  completingLessonId?: string | null;
  onSelectLesson?: (lesson: Lesson) => void;
  onToggleComplete?: (lesson: Lesson, nextDone: boolean) => void;
  onLockedLessonClick?: (lesson: Lesson) => void;
}

export function SyllabusAccordion({
  sections,
  isEnrolled = false,
  canPreviewAll = false,
  activeLessonId = null,
  highlightedLessonId = null,
  completedLessonIds,
  completingLessonId = null,
  onSelectLesson,
  onToggleComplete,
  onLockedLessonClick,
}: SyllabusAccordionProps) {
  const completedSet = completedLessonIds ? new Set(completedLessonIds) : null;

  return (
    <Card className="p-5" id="course-syllabus">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Đề cương khoá học</h3>
        <span className="text-xs text-slate-500">
          {isEnrolled
            ? 'Nhấp vào bài học để mở nội dung hoặc đánh dấu hoàn thành'
            : canPreviewAll
              ? 'Chế độ xem trước nội bộ (Giảng viên / Kiểm duyệt)'
              : 'Mở khoá ngay các bài Học thử miễn phí · Bài trả phí yêu cầu đăng ký'}
        </span>
      </div>

      {sections.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">Khoá học chưa có chương/bài học nào.</p>
      ) : (
        sections.map((s, sIdx) => (
          <div key={s.id} className="mt-4">
            <p className="font-medium text-ink">
              {s.title || `Chương ${sIdx + 1}`}{' '}
              <span className="text-xs font-normal text-slate-500">
                ({s.lessons.length} bài)
              </span>
            </p>
            <ul className="mt-1.5 space-y-1.5">
              {s.lessons.map((l) => {
                const isFree = Boolean(l.isFreePreview ?? l.free);
                const canAccess = isEnrolled || canPreviewAll || isFree;
                const isDone = completedSet ? completedSet.has(l.id) : Boolean(l.done);
                const isActive = activeLessonId === l.id;
                const isHighlighted = highlightedLessonId === l.id;
                const isBusy = completingLessonId === l.id;

                return (
                  <li
                    key={l.id}
                    id={`lesson-item-${l.id}`}
                    data-lesson-id={l.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded border px-3 py-2 text-sm transition-colors ${
                      isActive
                        ? 'border-primary bg-primary/5 ring-1 ring-primary/30'
                        : isHighlighted
                          ? 'border-indigo-400 bg-indigo-50/60 ring-1 ring-indigo-300'
                          : 'border-border bg-surface hover:bg-white'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (canAccess) {
                          onSelectLesson?.(l);
                        } else {
                          onLockedLessonClick?.(l);
                        }
                      }}
                      className={`flex min-w-0 flex-1 items-center gap-2 text-left ${
                        canAccess ? 'cursor-pointer text-ink' : 'cursor-not-allowed text-slate-500'
                      }`}
                    >
                      <span
                        className="shrink-0 text-xs"
                        aria-hidden="true"
                      >
                        {isDone ? '✓' : canAccess ? '▶' : '🔒'}
                      </span>
                      <span className={`truncate ${isActive ? 'font-semibold text-primary' : ''}`}>
                        {l.title}
                      </span>
                      <span className="flex shrink-0 flex-wrap items-center gap-1">
                        {isFree && <Badge color="green">Học thử miễn phí</Badge>}
                        {!isFree && !isEnrolled && !canPreviewAll && (
                          <Badge color="amber">Yêu cầu đăng ký</Badge>
                        )}
                        {isDone && <Badge color="blue">Đã hoàn thành</Badge>}
                        {isHighlighted && <Badge color="amber">Cần ôn lại</Badge>}
                      </span>
                    </button>

                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-xs text-slate-500">{l.durationMin} phút</span>
                      {isEnrolled && onToggleComplete && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleComplete(l, !isDone);
                          }}
                          className={`rounded border px-2 py-0.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                            isDone
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                              : 'border-border-strong bg-white text-slate-700 hover:border-primary hover:text-primary'
                          }`}
                        >
                          {isBusy ? 'Đang lưu…' : isDone ? 'Đã xong ✓' : 'Đánh dấu xong'}
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        ))
      )}
    </Card>
  );
}
