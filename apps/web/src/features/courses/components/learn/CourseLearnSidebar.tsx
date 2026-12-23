import { useState } from 'react';
import { LESSON_TYPE_LABELS, type Lesson, type LessonType, type Section } from '@devstudy/shared';

export const LESSON_TYPE_ICON: Record<LessonType, string> = {
  THEORY: '📖',
  VIDEO: '🎬',
  DOCUMENT: '📄',
  SLIDE: '📊',
  QUIZ: '❓',
  CODING: '💻',
};

export interface CourseLearnSidebarProps {
  sections: Section[];
  activeLessonId: string | null;
  completedIds: Set<string>;
  canAccessAll: boolean;
  onSelectLesson: (lesson: Lesson) => void;
}

export function CourseLearnSidebar({
  sections,
  activeLessonId,
  completedIds,
  canAccessAll,
  onSelectLesson,
}: CourseLearnSidebarProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const toggleSection = (sectionId: string) => {
    setCollapsed((prev) => ({ ...prev, [sectionId]: !prev[sectionId] }));
  };

  const allLessons = sections.flatMap((s) => s.lessons);
  const totalLessons = allLessons.length;
  const totalDone = allLessons.filter((l) => completedIds.has(l.id) || l.done).length;
  const overallPct = totalLessons > 0 ? Math.round((totalDone / totalLessons) * 100) : 0;

  return (
    <aside className="flex h-full flex-col border-r border-border bg-white">
      {/* Overall Course Progress */}
      <div className="border-b border-border bg-surface/70 px-4 py-3.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold uppercase tracking-wide text-slate-600">
            Tiến độ khoá học
          </span>
          <span className="font-bold text-emerald-700">{overallPct}%</span>
        </div>
        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
          <div
            className="h-full bg-emerald-500 transition-all duration-300"
            style={{ width: `${overallPct}%` }}
          />
        </div>
        <p className="mt-1.5 text-[11px] text-slate-500">
          Đã hoàn thành <strong>{totalDone}</strong>/{totalLessons} bài · {sections.length} chương
        </p>
      </div>

      {/* Chapters & Lessons List */}
      <div className="flex-1 overflow-y-auto divide-y divide-border">
        {sections.map((sec, sIdx) => {
          const doneInSection = sec.lessons.filter(
            (l) => completedIds.has(l.id) || l.done
          ).length;
          const secPct =
            sec.lessons.length > 0
              ? Math.round((doneInSection / sec.lessons.length) * 100)
              : 0;
          const isCollapsed = Boolean(collapsed[sec.id]);

          return (
            <div key={sec.id}>
              <button
                type="button"
                onClick={() => toggleSection(sec.id)}
                className="flex w-full items-start justify-between gap-2 bg-slate-50/90 px-4 py-3 text-left hover:bg-slate-100/80 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-ink line-clamp-2">
                    {sec.title || `Chương ${sIdx + 1}`}
                  </p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full bg-emerald-500 transition-all duration-300"
                        style={{ width: `${secPct}%` }}
                      />
                    </div>
                    <span className="shrink-0 text-[10px] font-semibold text-slate-500">
                      {doneInSection}/{sec.lessons.length}
                    </span>
                  </div>
                </div>
                <span className="mt-0.5 shrink-0 text-xs text-slate-400">
                  {isCollapsed ? '▸' : '▾'}
                </span>
              </button>

              {!isCollapsed && (
                <ul className="divide-y divide-slate-100">
                  {sec.lessons.map((lesson) => {
                    const isDone = completedIds.has(lesson.id) || lesson.done;
                    const isActive = activeLessonId === lesson.id;
                    const locked = !canAccessAll && !lesson.free && !lesson.isFreePreview;
                    const type: LessonType = lesson.lessonType || 'THEORY';

                    return (
                      <li key={lesson.id}>
                        <button
                          type="button"
                          onClick={() => onSelectLesson(lesson)}
                          className={`flex w-full items-start gap-2.5 px-4 py-2.5 text-left text-xs transition-colors ${
                            isActive
                              ? 'border-l-[3px] border-primary bg-primary/10 text-primary font-semibold'
                              : isDone
                                ? 'border-l-[3px] border-emerald-500/70 bg-emerald-50/20 text-slate-700 hover:bg-slate-50'
                                : 'border-l-[3px] border-transparent text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span
                            className="mt-0.5 shrink-0 text-sm leading-none"
                            title={LESSON_TYPE_LABELS[type]}
                          >
                            {isDone ? '✅' : locked ? '🔒' : LESSON_TYPE_ICON[type]}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="leading-snug line-clamp-2">{lesson.title}</p>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] font-normal">
                              <span className="text-slate-400">
                                {LESSON_TYPE_LABELS[type]} · {lesson.durationMin} phút
                              </span>
                              {isActive && (
                                <span className="rounded bg-primary/15 px-1.5 py-0.5 font-semibold text-primary">
                                  Đang học
                                </span>
                              )}
                              {!isActive && isDone && (
                                <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-semibold text-emerald-700">
                                  Hoàn thành
                                </span>
                              )}
                              {!isActive && !isDone && !locked && (
                                <span className="text-slate-400">Chưa học</span>
                              )}
                            </div>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
