import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  COURSE_CATEGORIES,
  COURSE_LEVEL_LABELS,
  COURSE_STATUS_LABELS,
  type Course,
  type CourseLevel,
  type CourseStatus,
} from '@devstudy/shared';
import {
  useCoursesPaginated,
  useEnrollments,
  useLecturerCourses,
  useSubmitCourse,
} from '../features/courses/api';
import {
  CourseCard,
  CourseThumbnail,
  CreateCourseModal,
  LecturerCourseModal,
} from '../features/courses/components';
import { useAuth } from '../features/auth/AuthContext';
import { FEATURE_FLAGS } from '../lib/features';
import { canCreateCourse, isAdmin } from '../lib/gating';
import { useToast } from '../lib/toast';
import { formatVND } from '../lib/utils';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  Pagination,
  Select,
  SkeletonCard,
  Tabs,
} from '../components/ui';

const CATS = ['Tất cả', ...COURSE_CATEGORIES];
const PAGE_SIZE = 6;

export default function CoursesPage() {
  const { user } = useAuth();
  const toast = useToast();
  const session = user ? { role: user.role, plan: user.plan } : null;
  const isAdminUser = isAdmin(session);
  const canAuthor = FEATURE_FLAGS.lecturerFlow && canCreateCourse(session);
  const canAdminQuickCreate = !FEATURE_FLAGS.lecturerFlow && isAdminUser;

  const [createOpen, setCreateOpen] = useState(false);
  const [editingAdminCourse, setEditingAdminCourse] = useState<Course | null>(null);

  const [activeTab, setActiveTab] = useState<'all' | 'teaching'>('all');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [cat, setCat] = useState('Tất cả');
  const [level, setLevel] = useState<'ALL' | CourseLevel>('ALL');
  const [sort, setSort] = useState('rating');
  const [page, setPage] = useState(1);

  const [studioOpen, setStudioOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQ(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!canAuthor && activeTab === 'teaching') {
      setActiveTab('all');
    }
  }, [canAuthor, activeTab]);

  const filter = useMemo(
    () => ({
      q: debouncedQ || undefined,
      category: cat !== 'Tất cả' ? cat : undefined,
      level: level !== 'ALL' ? level : undefined,
      sort,
      page,
      limit: PAGE_SIZE,
    }),
    [debouncedQ, cat, level, sort, page]
  );

  const { data, isLoading } = useCoursesPaginated(filter, activeTab === 'all');
  const { data: enrollments = [] } = useEnrollments(Boolean(user));
  const { data: lecturerCourses = [], isLoading: loadingTeaching } = useLecturerCourses(canAuthor);
  const submitCourseMut = useSubmitCourse();

  const enrollmentByCourseId = useMemo(
    () => new Map(enrollments.map((e) => [e.courseId, e])),
    [enrollments]
  );

  const items = data?.items ?? [];
  const totalCount = data?.meta?.total ?? items.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  const openAdminCreateModal = () => {
    setEditingAdminCourse(null);
    setCreateOpen(true);
  };

  const openAdminEditModal = (course: Course) => {
    setEditingAdminCourse(course);
    setCreateOpen(true);
  };

  const closeAdminModal = () => {
    setCreateOpen(false);
    setEditingAdminCourse(null);
  };

  const openCreateModal = () => {
    setEditingCourse(null);
    setStudioOpen(true);
  };

  const openEditModal = (course: Course) => {
    setEditingCourse(course);
    setStudioOpen(true);
  };

  const handleQuickSubmit = async (course: Course) => {
    try {
      await submitCourseMut.mutateAsync(course.id);
      toast.push(`Đã gửi duyệt khoá học “${course.title}” → PENDING`);
    } catch (err: any) {
      toast.push(err?.message || 'Không thể gửi duyệt khoá học', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Khoá học & chuyên đề CNTT chuyên sâu"
        subtitle="Các khoá học thực chiến từ giảng viên Đại học & kỹ sư doanh nghiệp, tích hợp Code Sandbox và tạo lộ trình học tập thích ứng bằng Google Gemini AI."
        actions={
          canAuthor ? (
            <Button onClick={openCreateModal}>+ Tạo khoá học mới</Button>
          ) : canAdminQuickCreate ? (
            <Button onClick={openAdminCreateModal} data-testid="create-course-btn">
              + Tạo khoá học mới
            </Button>
          ) : undefined
        }
      />

      {canAuthor && (
        <Tabs
          tabs={[
            { id: 'all', label: 'Tất cả khoá học', count: totalCount },
            { id: 'teaching', label: 'Khoá học giảng dạy (của tôi)', count: lecturerCourses.length },
          ]}
          activeId={activeTab}
          onChange={(tab) => setActiveTab(tab as 'all' | 'teaching')}
        />
      )}

      {activeTab === 'all' ? (
        <>
          <Card className="p-4">
            <div className="flex flex-wrap gap-2">
              {CATS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    setCat(c);
                    setPage(1);
                  }}
                  className={`rounded border px-3 py-1.5 text-sm font-medium transition-colors ${cat === c
                    ? 'border-primary bg-primary text-white'
                    : 'border-border-strong bg-white hover:bg-surface'
                    }`}
                >
                  {c}
                </button>
              ))}
            </div>
            <div className="mt-3 grid gap-3 md:grid-cols-4">
              <Input
                placeholder="Tìm khoá học theo tên, công nghệ…"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
              <Select
                value={level}
                onChange={(e) => {
                  setLevel(e.target.value as 'ALL' | CourseLevel);
                  setPage(1);
                }}
              >
                <option value="ALL">Tất cả trình độ</option>
                {(['BEGINNER', 'INTERMEDIATE', 'ADVANCED'] as CourseLevel[]).map((lv) => (
                  <option key={lv} value={lv}>
                    {COURSE_LEVEL_LABELS[lv]}
                  </option>
                ))}
              </Select>
              <Select
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value);
                  setPage(1);
                }}
              >
                <option value="rating">Được đánh giá cao nhất</option>
                <option value="students">Học nhiều nhất</option>
                <option value="price-asc">Giá: Thấp đến Cao</option>
                <option value="newest">Mới nhất</option>
              </Select>
              <p className="self-center text-sm text-slate-500">
                {totalCount.toLocaleString('vi-VN')} khoá học đang mở đăng ký
              </p>
            </div>
          </Card>

          {totalCount > 0 && (
            <Card className="border-primary bg-white p-5">
              <Badge color="navy">Chuyên đề tiêu điểm tuần</Badge>
              <h3 className="mt-2 text-lg font-bold">
                Thiết kế kiến trúc Microservices &amp; Distributed Systems với Golang + Docker/K8s
              </h3>
              <p className="mt-1 text-sm text-slate-600">
                TS. Trịnh Quốc Bảo &amp; KTS. Lê Hoàng Việt · ★ 4.9 (1,248 đánh giá) · 42 giờ video ·
                68 bài học · 35 Sandbox lab · Chứng nhận chuẩn Kỹ sư Quốc tế.
              </p>
              <Link to="/courses/c3">
                <Button className="mt-3">Xem khoá học</Button>
              </Link>
            </Card>
          )}

          {isLoading ? (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <SkeletonCard key={i} />
              ))}
            </div>
          ) : items.length === 0 ? (
            !debouncedQ && cat === 'Tất cả' && level === 'ALL' ? (
              <EmptyState
                title="Hiện chưa có khóa học nào."
                hint={
                  canAdminQuickCreate || canAuthor
                    ? 'Bấm "+ Tạo khoá học mới" để tạo khoá học đầu tiên.'
                    : 'Các khóa học trực tuyến sẽ hiển thị tại đây khi được mở đăng ký.'
                }
              />
            ) : (
              <EmptyState
                title="Không tìm thấy khoá học phù hợp"
                hint="Thử thay đổi từ khoá tìm kiếm, danh mục hoặc trình độ."
                action={
                  <Button
                    variant="outline"
                    onClick={() => {
                      setSearchInput('');
                      setDebouncedQ('');
                      setCat('Tất cả');
                      setLevel('ALL');
                      setPage(1);
                    }}
                  >
                    Xoá bộ lọc
                  </Button>
                }
              />
            )
          ) : (
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
              {items.map((c) => (
                <CourseCard
                  key={c.id}
                  course={c}
                  enrollment={enrollmentByCourseId.get(c.id) ?? null}
                  onEdit={isAdminUser ? openAdminEditModal : undefined}
                />
              ))}
            </div>
          )}

          {totalPages > 1 && (
            <div className="flex justify-center pt-2">
              <Pagination page={page} totalPages={totalPages} onPage={setPage} />
            </div>
          )}
        </>
      ) : (
        <div className="space-y-4">
          {loadingTeaching ? (
            <div className="grid gap-4 md:grid-cols-2">
              <SkeletonCard />
              <SkeletonCard />
            </div>
          ) : lecturerCourses.length === 0 ? (
            <EmptyState
              title="Bạn chưa tạo khoá học nào"
              hint="Giảng viên gói FREE và PREMIUM đều có thể tạo khoá học, tải video bài giảng và gửi kiểm duyệt."
              action={<Button onClick={openCreateModal}>+ Tạo khoá học đầu tiên</Button>}
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {lecturerCourses.map((c) => {
                const st = (c.status ?? 'DRAFT') as CourseStatus;
                return (
                  <Card key={c.id} className="flex flex-col overflow-hidden p-0">
                    <Link
                      to={`/courses/${c.id}`}
                      className="block aspect-video w-full overflow-hidden border-b border-border bg-slate-100"
                    >
                      <CourseThumbnail
                        src={c.thumbnailUrl}
                        alt={c.title}
                        category={c.category}
                        subtitle={`${c.sections.length} chương · ${c.lessonsCount} bài học`}
                        className="h-full w-full"
                      />
                    </Link>
                    <div className="flex flex-1 flex-col p-5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge color="navy">{c.category}</Badge>
                        <Badge
                          color={
                            st === 'PUBLISHED'
                              ? 'green'
                              : st === 'PENDING'
                                ? 'amber'
                                : st === 'REJECTED'
                                  ? 'red'
                                  : 'slate'
                          }
                        >
                          {COURSE_STATUS_LABELS[st] ?? st}
                        </Badge>
                      </div>
                      <h3 className="mt-2 font-semibold">{c.title}</h3>
                      <p className="mt-1 line-clamp-2 text-sm text-slate-600">{c.description}</p>
                      <p className="mt-2 text-xs text-slate-500">
                        {formatVND(c.price)} · {c.sections.length} chương · {c.lessonsCount} bài học ·{' '}
                        {c.students.toLocaleString('vi-VN')} học viên
                      </p>
                      {st === 'REJECTED' && c.rejectionReason && (
                        <p className="mt-2 rounded bg-red-50 px-2.5 py-1.5 text-xs text-red-700">
                          Lý do từ chối: {c.rejectionReason}
                        </p>
                      )}
                      <div className="mt-auto flex flex-wrap gap-2 pt-4">
                        <Button variant="outline" onClick={() => openEditModal(c)}>
                          Biên tập đề cương &amp; Video
                        </Button>
                        <Link to={`/courses/${c.id}`}>
                          <Button variant="outline">Xem trang chi tiết</Button>
                        </Link>
                        {(st === 'DRAFT' || st === 'REJECTED') && (
                          <Button
                            disabled={submitCourseMut.isPending || c.lessonsCount === 0}
                            onClick={() => handleQuickSubmit(c)}
                          >
                            Gửi duyệt
                          </Button>
                        )}
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {isAdminUser && (
        <CreateCourseModal
          open={createOpen}
          onClose={closeAdminModal}
          initialCourse={editingAdminCourse}
        />
      )}
      {canAuthor && (
        <LecturerCourseModal
          open={studioOpen}
          onClose={() => setStudioOpen(false)}
          initialCourse={editingCourse}
        />
      )}
    </div>
  );
}
