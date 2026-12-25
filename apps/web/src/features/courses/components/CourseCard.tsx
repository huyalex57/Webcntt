import { Link } from 'react-router-dom';
import type { Course, Enrollment } from '@devstudy/shared';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { formatVND } from '../../../lib/utils';
import { CourseThumbnail } from './CourseThumbnail';

export interface CourseCardProps {
  course: Course;
  enrollment?: Enrollment | null;
  onEdit?: (course: Course) => void;
}

export function CourseCard({ course: c, enrollment, onEdit }: CourseCardProps) {
  const isEnrolled = Boolean(c.isEnrolled || enrollment);
  const progress = enrollment?.progress ?? 0;
  const sectionsCount = c.sections?.length ?? 0;

  return (
    <Card className="group flex flex-col overflow-hidden transition-shadow hover:shadow-md">
      {/* Course Cover Thumbnail */}
      <Link
        to={isEnrolled ? `/courses/${c.id}/learn` : `/courses/${c.id}`}
        className="relative block aspect-[16/9] w-full overflow-hidden border-b border-border bg-slate-100"
      >
        <CourseThumbnail
          src={c.thumbnailUrl}
          alt={c.title}
          category={c.category}
          subtitle={`${sectionsCount} chương · ${c.lessonsCount} bài học · ${c.hours} giờ`}
          className="h-full w-full"
          imgClassName="transition-transform duration-300 group-hover:scale-[1.02]"
        />

        {/* Top-right status pill & admin edit button */}
        <div className="absolute right-2.5 top-2.5 z-10 flex items-center gap-1.5">
          {isEnrolled ? (
            <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-semibold text-white shadow-sm">
              {progress >= 100 ? '✓ Hoàn thành' : `Đang học ${progress}%`}
            </span>
          ) : c.price === 0 ? (
            <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-semibold text-white shadow-sm">
              Miễn phí
            </span>
          ) : null}
          {onEdit && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onEdit(c);
              }}
              title="Chỉnh sửa khoá học"
              aria-label={`Chỉnh sửa khoá học ${c.title}`}
              data-testid={`edit-course-btn-${c.id}`}
              className="flex h-7 w-7 items-center justify-center rounded-full bg-white/95 text-slate-700 shadow-sm ring-1 ring-slate-900/10 transition hover:bg-white hover:text-primary focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <svg
                viewBox="0 0 20 20"
                fill="currentColor"
                className="h-3.5 w-3.5"
                aria-hidden="true"
              >
                <path d="M13.586 3.586a2 2 0 112.828 2.828l-.793.793-2.828-2.828.793-.793zM11.379 5.793L3 14.172V17h2.828l8.38-8.379-2.83-2.828z" />
              </svg>
            </button>
          )}
        </div>
      </Link>

      {/* Card Body */}
      <div className="flex flex-1 flex-col p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge color="navy">{c.category}</Badge>
          <Badge>{c.level}</Badge>
        </div>

        <h3 className="mt-2 line-clamp-2 text-base font-bold leading-snug text-ink">
          <Link to={`/courses/${c.id}`} className="hover:text-primary transition-colors">
            {c.title}
          </Link>
        </h3>

        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
          {c.description}
        </p>

        <p className="mt-2 text-xs font-medium text-slate-700">
          GV: {c.instructor}
        </p>

        {/* Course Metrics Row */}
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
          <span>📚 {sectionsCount} chương</span>
          <span>📝 {c.lessonsCount} bài học</span>
          <span>⏱ {c.hours} giờ</span>
          <span>★ {c.rating}</span>
        </div>

        {/* Progress Bar when enrolled */}
        {isEnrolled && (
          <div className="mt-3 space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-slate-600">Tiến độ học tập</span>
              <span className="font-semibold text-emerald-700">{progress}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full bg-emerald-500 transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}

        {/* Footer Price & CTA */}
        <div className="mt-auto pt-4">
          <div className="flex flex-col gap-2.5 border-t border-border pt-3">
            {/* Row 1: Price */}
            <div>
              {c.price === 0 ? (
                <span className="text-sm font-bold text-emerald-700">Miễn phí</span>
              ) : (
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="text-base font-bold text-primary whitespace-nowrap">
                    {formatVND(c.price)}
                  </span>
                  {c.originalPrice > c.price && (
                    <span className="text-xs text-slate-400 line-through whitespace-nowrap">
                      {formatVND(c.originalPrice)}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Row 2: Actions */}
            <div className="flex items-center gap-2">
              {isEnrolled ? (
                <>
                  <Link to={`/courses/${c.id}`} className="shrink-0">
                    <Button variant="outline" className="whitespace-nowrap">
                      Chi tiết
                    </Button>
                  </Link>
                  <Link to={`/courses/${c.id}/learn`} className="min-w-0 flex-1">
                    <Button className="w-full whitespace-nowrap">Tiếp tục học</Button>
                  </Link>
                </>
              ) : (
                <Link to={`/courses/${c.id}`} className="w-full">
                  <Button className="w-full whitespace-nowrap">Xem chi tiết</Button>
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}
