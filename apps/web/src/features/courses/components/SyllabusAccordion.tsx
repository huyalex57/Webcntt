import { useState } from 'react';
import {
  LESSON_TYPE_LABELS,
  type Lesson,
  type LessonType,
  type Section,
} from '@devstudy/shared';
import { Badge } from '../../../components/ui/Badge';
import { Card } from '../../../components/ui/Card';

const LESSON_ICON: Record<LessonType, string> = {
  THEORY: '📖',
  VIDEO: '🎬',
  DOCUMENT: '📄',
  SLIDE: '📊',
  QUIZ: '❓',
  CODING: '💻',
};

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
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const toggleSection = (sectionId: string) => {
    setCollapsed((prev) => ({ ...prev, [sectionId]: !prev[sectionId] }));
  };

  const totalLessons = sections.reduce((sum, s) => sum + s.lessons.length, 0);

  return (
    <Card className="p-5" id="course-syllabus">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div>
          <h3 className="text-base font-bold text-ink">Nội dung &amp; Đề cương khoá học</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            {sections.length} chương · {totalLessons} bài học ·{' '}
            {isEnrolled
              ? 'Nhấp vào bất kỳ bài học nào để mở nội dung'
              : canPreviewAll
                ? 'Chế độ xem trước nội bộ (Giảng viên / Kiểm duyệt)'
                : 'Các bài Học thử miễn phí mở sẵn · Đăng ký để học toàn bộ khoá'}
          </p>
        </div>
      </div>

      {sections.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">Khoá học chưa có chương/bài học nào.</p>
      ) : (
        <div className="mt-4 space-y-3">
          {sections.map((s, sIdx) => {
            const isCollapsed = Boolean(collapsed[s.id]);
            const doneCount = s.lessons.filter((l) =>
              completedSet ? completedSet.has(l.id) : Boolean(l.done)
            ).length;
            const secPct =
              s.lessons.length > 0 ? Math.round((doneCount / s.lessons.length) * 100) : 0;

            return (
              <div
                key={s.id}
                className="overflow-hidden rounded-lg border border-border bg-white"
              >
                <button
                  type="button"
                  onClick={() => toggleSection(s.id)}
                  className="flex w-full items-center justify-between gap-3 bg-surface/80 px-4 py-3 text-left hover:bg-surface transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-400">{isCollapsed ? '▸' : '▾'}</span>
                      <p className="font-semibold text-sm text-ink truncate">
                        {s.title || `Chương ${sIdx + 1}`}
                      </p>
                    </div>
                    <div className="mt-1.5 flex items-center gap-3 pl-5">
                      <span className="text-xs text-slate-500">
                        {doneCount}/{s.lessons.length} bài hoàn thành
                      </span>
                      {isEnrolled && s.lessons.length > 0 && (
                        <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-200">
                          <div
                            className="h-full bg-emerald-500 transition-all"
                            style={{ width: `${secPct}%` }}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                  <span className="shrink-0 text-xs font-medium text-slate-500">
                    {s.lessons.reduce((sum, l) => sum + l.durationMin, 0)} phút
                  </span>
                </button>

                {!isCollapsed && (
                  <ul className="divide-y divide-slate-100">
                    {s.lessons.map((l) => {
                      const isFree = Boolean(l.isFreePreview ?? l.free);
                      const canAccess = isEnrolled || canPreviewAll || isFree;
                      const isDone = completedSet ? completedSet.has(l.id) : Boolean(l.done);
                      const isActive = activeLessonId === l.id;
                      const isHighlighted = highlightedLessonId === l.id;
                      const isBusy = completingLessonId === l.id;
                      const lType: LessonType = l.lessonType || 'THEORY';

                      return (
                        <li
                          key={l.id}
                          id={`lesson-item-${l.id}`}
                          data-lesson-id={l.id}
                          className={`flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm transition-colors ${
                            isActive
                              ? 'bg-primary/5'
                              : isHighlighted
                                ? 'bg-indigo-50/70'
                                : 'hover:bg-slate-50'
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
                            className={`flex min-w-0 flex-1 items-center gap-2.5 text-left ${
                              canAccess
                                ? 'cursor-pointer text-ink'
                                : 'cursor-not-allowed text-slate-500'
                            }`}
                          >
                            <span
                              className="shrink-0 text-sm"
                              title={LESSON_TYPE_LABELS[lType]}
                              aria-hidden="true"
                            >
                              {isDone ? '✅' : canAccess ? LESSON_ICON[lType] : '🔒'}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p
                                className={`truncate ${
                                  isActive ? 'font-semibold text-primary' : 'font-medium'
                                }`}
                              >
                                {l.title}
                              </p>
                              <p className="text-[11px] text-slate-400">
                                {LESSON_TYPE_LABELS[lType]}
                              </p>
                            </div>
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
                )}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
