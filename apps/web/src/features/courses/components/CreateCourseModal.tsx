import { useState, type FormEvent } from 'react';
import {
  CreateCourseBodySchema,
  type Course,
  type CreateCourseSectionInput,
} from '@devstudy/shared';
import { Button, Field, Input, Modal, Select, Textarea } from '../../../components/ui';
import { useAuth } from '../../auth/AuthContext';
import { useToast } from '../../../lib/toast';
import { useCreateCourse } from '../api';

export const COURSE_CATEGORIES = [
  'Backend & Microservices',
  'Frontend & Fullstack',
  'Data Science & AI',
  'DevOps & Cloud',
  'Thuật toán & ICPC',
] as const;

const COURSE_LEVELS: Course['level'][] = ['Cơ bản', 'Trung cấp', 'Nâng cao'];

export interface CreateCourseModalProps {
  open: boolean;
  onClose: () => void;
  onCreated?: (course: Course) => void;
}

function createInitialSections(): CreateCourseSectionInput[] {
  return [
    {
      title: 'Chương 1: Kiến thức nền tảng & Thiết lập môi trường',
      lessons: [
        { title: '[Video] Giới thiệu tổng quan khoá học', durationMin: 20, free: true },
        { title: '[Lab Code] Thực hành bài tập đầu tiên', durationMin: 35, free: false },
      ],
    },
  ];
}

export function CreateCourseModal({ open, onClose, onCreated }: CreateCourseModalProps) {
  const { user } = useAuth();
  const toast = useToast();
  const createMutation = useCreateCourse();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<string>(COURSE_CATEGORIES[0]);
  const [level, setLevel] = useState<Course['level']>('Trung cấp');
  const [instructor, setInstructor] = useState(user?.displayName || 'Quản Trị Viên Hệ Thống');
  const [instructorRole, setInstructorRole] = useState('Quản trị viên · Giảng viên CNTT');
  const [price, setPrice] = useState('299000');
  const [originalPrice, setOriginalPrice] = useState('699000');
  const [labs, setLabs] = useState('10');
  const [tagsInput, setTagsInput] = useState('Backend, Docker, PostgreSQL');
  const [certificate, setCertificate] = useState(true);
  const [sections, setSections] = useState<CreateCourseSectionInput[]>(createInitialSections);
  const [formError, setFormError] = useState<string | null>(null);

  const resetForm = () => {
    setTitle('');
    setDescription('');
    setCategory(COURSE_CATEGORIES[0]);
    setLevel('Trung cấp');
    setInstructor(user?.displayName || 'Quản Trị Viên Hệ Thống');
    setInstructorRole('Quản trị viên · Giảng viên CNTT');
    setPrice('299000');
    setOriginalPrice('699000');
    setLabs('10');
    setTagsInput('Backend, Docker, PostgreSQL');
    setCertificate(true);
    setSections(createInitialSections());
    setFormError(null);
  };

  const handleClose = () => {
    if (createMutation.isPending) return;
    setFormError(null);
    onClose();
  };

  const updateSectionTitle = (secIdx: number, nextTitle: string) => {
    setSections((prev) =>
      prev.map((sec, idx) => (idx === secIdx ? { ...sec, title: nextTitle } : sec))
    );
  };

  const addSection = () => {
    setSections((prev) => [
      ...prev,
      {
        title: `Chương ${prev.length + 1}: Nội dung chuyên sâu`,
        lessons: [{ title: 'Bài học mới', durationMin: 25, free: false }],
      },
    ]);
  };

  const removeSection = (secIdx: number) => {
    setSections((prev) => (prev.length <= 1 ? prev : prev.filter((_, idx) => idx !== secIdx)));
  };

  const addLesson = (secIdx: number) => {
    setSections((prev) =>
      prev.map((sec, idx) =>
        idx === secIdx
          ? {
              ...sec,
              lessons: [
                ...sec.lessons,
                { title: `Bài ${sec.lessons.length + 1}: Thực hành`, durationMin: 25, free: false },
              ],
            }
          : sec
      )
    );
  };

  const removeLesson = (secIdx: number, lessonIdx: number) => {
    setSections((prev) =>
      prev.map((sec, idx) => {
        if (idx !== secIdx || sec.lessons.length <= 1) return sec;
        return { ...sec, lessons: sec.lessons.filter((_, lIdx) => lIdx !== lessonIdx) };
      })
    );
  };

  const updateLesson = (
    secIdx: number,
    lessonIdx: number,
    patch: Partial<CreateCourseSectionInput['lessons'][number]>
  ) => {
    setSections((prev) =>
      prev.map((sec, idx) =>
        idx === secIdx
          ? {
              ...sec,
              lessons: sec.lessons.map((les, lIdx) =>
                lIdx === lessonIdx ? { ...les, ...patch } : les
              ),
            }
          : sec
      )
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsedTags = tagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    const parsed = CreateCourseBodySchema.safeParse({
      title,
      description,
      instructor,
      instructorRole,
      category,
      price: price === '' ? 0 : Number(price),
      originalPrice: originalPrice === '' ? undefined : Number(originalPrice),
      labs: labs === '' ? 0 : Number(labs),
      level,
      tags: parsedTags,
      certificate,
      sections,
    });

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      const msg = firstIssue?.message || 'Vui lòng kiểm tra lại thông tin khoá học.';
      setFormError(msg);
      toast.push(msg, 'error');
      return;
    }

    try {
      const created = await createMutation.mutateAsync(parsed.data);
      toast.push(`Đã tạo khoá học trực tuyến “${created.title}”`, 'success');
      resetForm();
      onClose();
      onCreated?.(created);
    } catch (err: any) {
      const msg = err?.message || 'Không thể tạo khoá học trực tuyến';
      setFormError(msg);
      toast.push(msg, 'error');
    }
  };

  return (
    <Modal open={open} onClose={handleClose} title="Tạo khoá học trực tuyến mới (ADMIN)" maxWidth="2xl">
      <form onSubmit={handleSubmit} className="space-y-4" data-testid="create-course-form">
        {formError && (
          <div
            role="alert"
            className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"
          >
            {formError}
          </div>
        )}

        <Field label="Tên khoá học *">
          <Input
            name="title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="VD: Thiết kế hệ thống Backend hiệu năng cao với Go & Redis"
            required
          />
        </Field>

        <Field label="Mô tả khoá học *">
          <Textarea
            name="description"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Mục tiêu học tập, công nghệ sử dụng, kết quả đầu ra và bài tập thực hành..."
            required
          />
        </Field>

        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Danh mục *">
            <Select name="category" value={category} onChange={(e) => setCategory(e.target.value)}>
              {COURSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Trình độ *">
            <Select
              name="level"
              value={level}
              onChange={(e) => setLevel(e.target.value as Course['level'])}
            >
              {COURSE_LEVELS.map((lv) => (
                <option key={lv} value={lv}>
                  {lv}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Giảng viên phụ trách *">
            <Input
              name="instructor"
              value={instructor}
              onChange={(e) => setInstructor(e.target.value)}
              required
            />
          </Field>
          <Field label="Chức danh / Đơn vị">
            <Input
              name="instructorRole"
              value={instructorRole}
              onChange={(e) => setInstructorRole(e.target.value)}
            />
          </Field>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <Field label="Học phí ưu đãi (VNĐ)">
            <Input
              name="price"
              type="number"
              min={0}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </Field>
          <Field label="Giá gốc (VNĐ)">
            <Input
              name="originalPrice"
              type="number"
              min={0}
              value={originalPrice}
              onChange={(e) => setOriginalPrice(e.target.value)}
            />
          </Field>
          <Field label="Số bài lab Sandbox">
            <Input
              name="labs"
              type="number"
              min={0}
              value={labs}
              onChange={(e) => setLabs(e.target.value)}
            />
          </Field>
        </div>

        <Field label="Thẻ kỹ năng (phân tách bằng dấu phẩy)">
          <Input
            name="tags"
            value={tagsInput}
            onChange={(e) => setTagsInput(e.target.value)}
            placeholder="Docker, Kubernetes, Redis, Microservices"
          />
        </Field>

        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={certificate}
            onChange={(e) => setCertificate(e.target.checked)}
          />
          Cấp chứng nhận hoàn thành 100% khoá học
        </label>

        <div className="space-y-3 rounded-lg border border-border bg-surface p-3">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-sm font-semibold text-ink">Đề cương khoá học ({sections.length} chương)</h4>
              <p className="text-xs text-slate-500">
                Tổng thời lượng giờ học và số bài học sẽ được tự động tính từ đề cương.
              </p>
            </div>
            <Button type="button" variant="outline" onClick={addSection}>
              + Thêm chương
            </Button>
          </div>

          {sections.map((sec, sIdx) => (
            <div key={sIdx} className="space-y-2 rounded border border-border bg-white p-3">
              <div className="flex items-center gap-2">
                <Input
                  value={sec.title}
                  onChange={(e) => updateSectionTitle(sIdx, e.target.value)}
                  placeholder={`Tên chương ${sIdx + 1}`}
                  aria-label={`Tên chương ${sIdx + 1}`}
                />
                {sections.length > 1 && (
                  <Button type="button" variant="ghost" onClick={() => removeSection(sIdx)}>
                    Xoá
                  </Button>
                )}
              </div>

              <div className="space-y-2 pl-2">
                {sec.lessons.map((les, lIdx) => (
                  <div key={lIdx} className="grid gap-2 sm:grid-cols-12 sm:items-center">
                    <div className="sm:col-span-6">
                      <Input
                        value={les.title}
                        onChange={(e) => updateLesson(sIdx, lIdx, { title: e.target.value })}
                        placeholder={`Tên bài học ${lIdx + 1}`}
                        aria-label={`Tên bài học ${sIdx + 1}.${lIdx + 1}`}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Input
                        type="number"
                        min={1}
                        value={les.durationMin}
                        onChange={(e) =>
                          updateLesson(sIdx, lIdx, {
                            durationMin: Math.max(1, Number(e.target.value) || 1),
                          })
                        }
                        aria-label={`Thời lượng bài ${sIdx + 1}.${lIdx + 1}`}
                      />
                    </div>
                    <label className="flex items-center gap-1.5 text-xs text-slate-600 sm:col-span-3">
                      <input
                        type="checkbox"
                        checked={les.free}
                        onChange={(e) => updateLesson(sIdx, lIdx, { free: e.target.checked })}
                      />
                      Học thử miễn phí
                    </label>
                    <div className="sm:col-span-1 text-right">
                      {sec.lessons.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeLesson(sIdx, lIdx)}
                          className="text-xs text-rose-600 hover:underline"
                          aria-label={`Xoá bài học ${lIdx + 1}`}
                        >
                          Xoá
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => addLesson(sIdx)}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  + Thêm bài học vào chương này
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="flex justify-end gap-2 border-t border-border pt-3">
          <Button
            type="button"
            variant="outline"
            onClick={handleClose}
            disabled={createMutation.isPending}
          >
            Huỷ
          </Button>
          <Button
            type="submit"
            disabled={createMutation.isPending}
            data-testid="submit-create-course-btn"
          >
            {createMutation.isPending ? 'Đang tạo khoá học…' : 'Xuất bản khoá học'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
