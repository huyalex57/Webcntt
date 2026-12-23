import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import {
  COURSE_CATEGORIES,
  CreateAdminCourseBodySchema,
  type Course,
  type CreateAdminCourseBody,
  type CreateCourseSectionInput,
  type CurriculumItemType,
} from '@devstudy/shared';
import { Button, Field, Input, Modal, Select, Textarea } from '../../../components/ui';
import { useAuth } from '../../auth/AuthContext';
import { useToast } from '../../../lib/toast';
import { useCreateAdminCourse, useUpdateAdminCourse } from '../api';
import { CourseThumbnail } from './CourseThumbnail';
import { LessonFileDropzone } from './LessonFileDropzone';

export { COURSE_CATEGORIES };

const COURSE_LEVELS: CreateAdminCourseBody['level'][] = ['Cơ bản', 'Trung cấp', 'Nâng cao'];
const ALLOWED_THUMBNAIL_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
const ALLOWED_THUMBNAIL_EXTS = ['.jpg', '.jpeg', '.png', '.webp'];
const MAX_THUMBNAIL_BYTES = 5 * 1024 * 1024; // 5MB
const MAX_THUMBNAIL_WIDTH = 1280;
const MAX_THUMBNAIL_DATA_URL_LENGTH = 1_400_000; // Keep well under express.json 2mb limit

function isValidThumbnailFile(file: File): { ok: true } | { ok: false; message: string } {
  const lowerName = file.name.toLowerCase();
  const hasAllowedType = (ALLOWED_THUMBNAIL_TYPES as readonly string[]).includes(file.type);
  const hasAllowedExt = ALLOWED_THUMBNAIL_EXTS.some((ext) => lowerName.endsWith(ext));

  if (!hasAllowedType && !hasAllowedExt) {
    return {
      ok: false,
      message: 'Định dạng ảnh không hợp lệ. Chỉ chấp nhận JPG, PNG hoặc WEBP.',
    };
  }
  if (file.size <= 0) {
    return { ok: false, message: 'Tệp ảnh bị rỗng (0 byte).' };
  }
  if (file.size > MAX_THUMBNAIL_BYTES) {
    return {
      ok: false,
      message: 'Dung lượng ảnh vượt quá giới hạn tối đa 5MB.',
    };
  }
  return { ok: true };
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Không thể đọc dữ liệu ảnh.'));
    };
    reader.onerror = () => reject(new Error('Không thể đọc tệp ảnh đã chọn.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Tệp ảnh bị lỗi hoặc trình duyệt không thể giải mã.'));
    img.src = src;
  });
}

async function fileToThumbnailDataUrl(file: File): Promise<string> {
  const rawDataUrl = await readFileAsDataUrl(file);
  if (rawDataUrl.length <= MAX_THUMBNAIL_DATA_URL_LENGTH && file.size <= 400 * 1024) {
    return rawDataUrl;
  }

  const img = await loadImageElement(rawDataUrl);
  const scale = Math.min(1, MAX_THUMBNAIL_WIDTH / (img.naturalWidth || MAX_THUMBNAIL_WIDTH));
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return rawDataUrl;

  ctx.drawImage(img, 0, 0, width, height);

  let compressed = canvas.toDataURL('image/webp', 0.82);
  if (!compressed.startsWith('data:image/webp') || compressed.length > MAX_THUMBNAIL_DATA_URL_LENGTH) {
    compressed = canvas.toDataURL('image/jpeg', 0.8);
  }
  if (compressed.length > MAX_THUMBNAIL_DATA_URL_LENGTH) {
    compressed = canvas.toDataURL('image/jpeg', 0.65);
  }
  if (compressed.length > MAX_THUMBNAIL_DATA_URL_LENGTH) {
    throw new Error('Ảnh sau khi nén vẫn quá lớn để gửi lên API hiện tại (tối đa ~1.4MB payload). Hãy chọn ảnh nhẹ hơn.');
  }
  return compressed;
}

export interface CreateCourseModalProps {
  open: boolean;
  onClose: () => void;
  initialCourse?: Course | null;
  onCreated?: (course: Course) => void;
  onUpdated?: (course: Course) => void;
}

function toAdminLevelLabel(course: Course): CreateAdminCourseBody['level'] {
  if (course.levelCode === 'BEGINNER' || course.level === 'Cơ bản' || course.level === 'BEGINNER') {
    return 'Cơ bản';
  }
  if (course.levelCode === 'ADVANCED' || course.level === 'Nâng cao' || course.level === 'ADVANCED') {
    return 'Nâng cao';
  }
  return 'Trung cấp';
}

type EditableLessonInput = Omit<
  CreateCourseSectionInput['lessons'][number],
  'durationMin' | 'type'
> & {
  type: CurriculumItemType;
  contentMarkdown?: string | null;
  durationMin: number | '';
};

type EditableSectionInput = Omit<CreateCourseSectionInput, 'lessons' | 'type'> & {
  type: CurriculumItemType;
  lessons: EditableLessonInput[];
};

function mapCourseSections(course: Course): EditableSectionInput[] {
  if (!course.sections || course.sections.length === 0) {
    return createInitialSections();
  }
  return course.sections.map((sec) => {
    const mappedLessons: EditableLessonInput[] =
      sec.lessons && sec.lessons.length > 0
        ? sec.lessons.map((les) => ({
            id: les.id,
            title: les.title,
            type:
              les.type === 'practice' || les.lessonType === 'CODING'
                ? 'practice'
                : 'theory',
            contentMarkdown: les.contentMarkdown ?? '',
            durationMin: Math.max(1, Number(les.durationMin) || 15),
            free: Boolean(les.free ?? les.isFreePreview),
            file: les.file ?? undefined,
          }))
        : [{ title: 'Bài học mới', type: 'theory', contentMarkdown: '', durationMin: 15, free: false }];

    const sectionType: CurriculumItemType =
      mappedLessons.length > 0 && mappedLessons.every((l) => l.type === 'practice')
        ? 'practice'
        : 'theory';

    return {
      id: sec.id,
      title: sec.title,
      type: sectionType,
      lessons: mappedLessons,
    };
  });
}

function createInitialSections(): EditableSectionInput[] {
  return [
    {
      title: 'Chương 1: Kiến thức nền tảng & Thiết lập môi trường',
      type: 'theory',
      lessons: [
        {
          title: '[Video] Giới thiệu tổng quan khoá học',
          type: 'theory',
          contentMarkdown: '',
          durationMin: 20,
          free: true,
        },
        {
          title: '[Lab Code] Thực hành bài tập đầu tiên',
          type: 'practice',
          contentMarkdown: '',
          durationMin: 35,
          free: false,
        },
      ],
    },
  ];
}

export function CreateCourseModal({
  open,
  onClose,
  initialCourse = null,
  onCreated,
  onUpdated,
}: CreateCourseModalProps) {
  const { user } = useAuth();
  const toast = useToast();
  const createMutation = useCreateAdminCourse();
  const updateMutation = useUpdateAdminCourse();
  const isEditMode = Boolean(initialCourse);
  const isSaving = createMutation.isPending || updateMutation.isPending;

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [thumbnailFileName, setThumbnailFileName] = useState<string | null>(null);
  const [thumbnailFileSize, setThumbnailFileSize] = useState<number | null>(null);
  const [thumbnailError, setThumbnailError] = useState<string | null>(null);
  const [isDraggingThumbnail, setIsDraggingThumbnail] = useState(false);
  const [isProcessingThumbnail, setIsProcessingThumbnail] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [category, setCategory] = useState<string>(COURSE_CATEGORIES[0]);
  const [level, setLevel] = useState<CreateAdminCourseBody['level']>('Trung cấp');
  const [instructor, setInstructor] = useState(user?.displayName || 'Quản Trị Viên Hệ Thống');
  const [instructorRole, setInstructorRole] = useState('Quản trị viên · Giảng viên CNTT');
  const [price, setPrice] = useState('299000');
  const [originalPrice, setOriginalPrice] = useState('699000');
  const [labs, setLabs] = useState('10');
  const [tagsInput, setTagsInput] = useState('Backend, Docker, PostgreSQL');
  const [certificate, setCertificate] = useState(true);
  const [sections, setSections] = useState<EditableSectionInput[]>(createInitialSections);
  const [formError, setFormError] = useState<string | null>(null);
  const [uploadingLessonKeys, setUploadingLessonKeys] = useState<Set<string>>(() => new Set());
  const isUploadingAnyLesson = uploadingLessonKeys.size > 0;

  const setLessonUploading = (key: string, uploading: boolean) => {
    setUploadingLessonKeys((prev) => {
      const next = new Set(prev);
      if (uploading) next.add(key);
      else next.delete(key);
      return next;
    });
  };

  const clearThumbnail = () => {
    setThumbnailUrl('');
    setThumbnailFileName(null);
    setThumbnailFileSize(null);
    setThumbnailError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const resetForm = () => {
    setTitle('');
    setDescription('');
    clearThumbnail();
    setIsDraggingThumbnail(false);
    setIsProcessingThumbnail(false);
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
    setUploadingLessonKeys(new Set());
    setFormError(null);
  };

  useEffect(() => {
    if (!open) {
      resetForm();
      return;
    }

    if (initialCourse) {
      setTitle(initialCourse.title ?? '');
      setDescription(initialCourse.description ?? '');
      setThumbnailUrl(initialCourse.thumbnailUrl ?? '');
      setThumbnailFileName(null);
      setThumbnailFileSize(null);
      setThumbnailError(null);
      setIsDraggingThumbnail(false);
      setIsProcessingThumbnail(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setCategory(initialCourse.category || COURSE_CATEGORIES[0]);
      setLevel(toAdminLevelLabel(initialCourse));
      setInstructor(initialCourse.instructor || user?.displayName || 'Quản Trị Viên Hệ Thống');
      setInstructorRole(initialCourse.instructorRole || 'Quản trị viên · Giảng viên CNTT');
      setPrice(String(initialCourse.price ?? 0));
      setOriginalPrice(String(initialCourse.originalPrice ?? initialCourse.price ?? 0));
      setLabs(String(initialCourse.labs ?? 0));
      setTagsInput((initialCourse.tags ?? []).join(', '));
      setCertificate(Boolean(initialCourse.certificate ?? true));
      setSections(mapCourseSections(initialCourse));
      setUploadingLessonKeys(new Set());
      setFormError(null);
    } else {
      resetForm();
    }
  }, [open, initialCourse]);

  const handleClose = () => {
    if (isSaving || isProcessingThumbnail || isUploadingAnyLesson) return;
    resetForm();
    onClose();
  };

  const handleSelectThumbnailFile = async (file: File | null) => {
    if (!file) return;
    setThumbnailError(null);

    const validation = isValidThumbnailFile(file);
    if (!validation.ok) {
      setThumbnailError(validation.message);
      toast.push(validation.message, 'error');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setIsProcessingThumbnail(true);
    try {
      const dataUrl = await fileToThumbnailDataUrl(file);
      setThumbnailUrl(dataUrl);
      setThumbnailFileName(file.name);
      setThumbnailFileSize(file.size);
    } catch (err: any) {
      const msg = err?.message || 'Không thể xử lý tệp ảnh đã chọn.';
      setThumbnailError(msg);
      toast.push(msg, 'error');
    } finally {
      setIsProcessingThumbnail(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleThumbnailInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    void handleSelectThumbnailFile(file);
  };

  const handleThumbnailDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDraggingThumbnail) setIsDraggingThumbnail(true);
  };

  const handleThumbnailDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsDraggingThumbnail(false);
    }
  };

  const handleThumbnailDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingThumbnail(false);
    const file = e.dataTransfer.files?.[0] ?? null;
    void handleSelectThumbnailFile(file);
  };

  const updateSectionTitle = (secIdx: number, nextTitle: string) => {
    setSections((prev) =>
      prev.map((sec, idx) => (idx === secIdx ? { ...sec, title: nextTitle } : sec))
    );
  };

  const updateSectionType = (secIdx: number, nextType: CurriculumItemType) => {
    setSections((prev) =>
      prev.map((sec, idx) =>
        idx === secIdx
          ? {
              ...sec,
              type: nextType,
              lessons: sec.lessons.map((les) => ({ ...les, type: nextType })),
            }
          : sec
      )
    );
  };

  const addSection = () => {
    setSections((prev) => [
      ...prev,
      {
        title: `Chương ${prev.length + 1}: Nội dung chuyên sâu`,
        type: 'theory',
        lessons: [
          {
            title: 'Bài học mới',
            type: 'theory',
            contentMarkdown: '',
            durationMin: 25,
            free: false,
          },
        ],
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
              {
                title:
                  sec.type === 'practice'
                    ? `Bài ${sec.lessons.length + 1}: Thực hành`
                    : `Bài ${sec.lessons.length + 1}: Lý thuyết`,
                type: sec.type,
                contentMarkdown: '',
                durationMin: 25,
                free: false,
              },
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
    patch: Partial<EditableLessonInput>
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

    const normalizedSections: CreateCourseSectionInput[] = sections.map((sec) => ({
      ...sec,
      type: sec.type === 'practice' ? 'practice' : 'theory',
      lessons: sec.lessons.map((les) => ({
        ...les,
        type: les.type === 'practice' ? 'practice' : 'theory',
        contentMarkdown: les.contentMarkdown ?? '',
        durationMin:
          les.durationMin === '' || !Number.isFinite(Number(les.durationMin)) || Number(les.durationMin) < 1
            ? 1
            : Math.round(Number(les.durationMin)),
      })),
    }));

    const parsed = CreateAdminCourseBodySchema.safeParse({
      title,
      description,
      thumbnailUrl: isEditMode ? (thumbnailUrl.trim() || null) : (thumbnailUrl.trim() || undefined),
      instructor,
      instructorRole,
      category,
      price: price === '' ? 0 : Number(price),
      originalPrice: originalPrice === '' ? undefined : Number(originalPrice),
      labs: labs === '' ? 0 : Number(labs),
      level,
      tags: parsedTags,
      certificate,
      sections: normalizedSections,
    });

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      const msg = firstIssue?.message || 'Vui lòng kiểm tra lại thông tin khoá học.';
      setFormError(msg);
      toast.push(msg, 'error');
      return;
    }

    try {
      if (isEditMode && initialCourse) {
        const updated = await updateMutation.mutateAsync({
          courseId: initialCourse.id,
          payload: parsed.data,
        });
        toast.push(`Đã cập nhật khoá học “${updated.title}”`, 'success');
        resetForm();
        onClose();
        onUpdated?.(updated);
      } else {
        const created = await createMutation.mutateAsync(parsed.data);
        toast.push(`Đã tạo khoá học trực tuyến “${created.title}”`, 'success');
        resetForm();
        onClose();
        onCreated?.(created);
      }
    } catch (err: any) {
      const msg =
        err?.message ||
        (isEditMode ? 'Không thể cập nhật khoá học trực tuyến' : 'Không thể tạo khoá học trực tuyến');
      setFormError(msg);
      toast.push(msg, 'error');
    }
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={
        isEditMode
          ? 'Chỉnh sửa khoá học trực tuyến (ADMIN)'
          : 'Tạo khoá học trực tuyến mới (ADMIN)'
      }
      maxWidth="2xl"
    >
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

        <Field label="Mô tả khoá học">
          <Textarea
            name="description"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Mục tiêu học tập, công nghệ sử dụng, kết quả đầu ra và bài tập thực hành..."
          />
        </Field>

        <Field label="Ảnh đại diện khoá học">
          <div
            data-testid="thumbnail-dropzone"
            onDragOver={handleThumbnailDragOver}
            onDragLeave={handleThumbnailDragLeave}
            onDrop={handleThumbnailDrop}
            className={`rounded-lg border-2 border-dashed p-3 transition-colors ${isDraggingThumbnail
                ? 'border-primary bg-primary/5 ring-2 ring-primary/20'
                : thumbnailError
                  ? 'border-rose-300 bg-rose-50/40'
                  : 'border-border-strong bg-surface hover:border-primary/60'
              }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleThumbnailInputChange}
              className="hidden"
              data-testid="thumbnail-file-input"
            />

            <div className="aspect-video w-full overflow-hidden rounded-md border border-border bg-slate-100">
              <CourseThumbnail
                src={thumbnailUrl}
                alt={title.trim() || 'Xem trước ảnh đại diện khoá học'}
                category={category}
                emptyHint="Kéo - thả ảnh JPG, PNG hoặc WEBP vào đây (tối đa 5MB)"
                errorHint="Không tải được ảnh xem trước — đang hiển thị ảnh dự phòng"
                subtitle={title.trim() || 'Khung xem trước tỷ lệ 16:9'}
                className="h-full w-full"
              />
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 flex-1 text-xs text-slate-600">
                {isProcessingThumbnail ? (
                  <span className="font-medium text-primary">Đang xử lý ảnh xem trước…</span>
                ) : thumbnailFileName ? (
                  <p className="truncate">
                    <span className="font-medium text-ink">{thumbnailFileName}</span>
                    {thumbnailFileSize !== null && (
                      <span className="ml-1.5 text-slate-500">
                        ({formatFileSize(thumbnailFileSize)})
                      </span>
                    )}
                  </p>
                ) : (
                  <p>
                    Hỗ trợ <strong>JPG, PNG, WEBP</strong> · Tối đa <strong>5MB</strong> · Tỷ lệ{' '}
                    <strong>16:9</strong>
                  </p>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={isProcessingThumbnail || isSaving}
                  onClick={() => fileInputRef.current?.click()}
                  data-testid="thumbnail-select-btn"
                >
                  {thumbnailUrl ? 'Đổi ảnh' : 'Chọn ảnh từ máy'}
                </Button>
                {thumbnailUrl && (
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={isProcessingThumbnail || isSaving}
                    onClick={clearThumbnail}
                    data-testid="thumbnail-remove-btn"
                  >
                    Xoá ảnh
                  </Button>
                )}
              </div>
            </div>

            {thumbnailError && (
              <p
                role="alert"
                className="mt-2 rounded border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs text-rose-700"
              >
                {thumbnailError}
              </p>
            )}
          </div>

          <Input
            name="thumbnailUrl"
            type="url"
            value={thumbnailUrl.startsWith('data:') ? '' : thumbnailUrl}
            onChange={(e) => {
              setThumbnailFileName(null);
              setThumbnailFileSize(null);
              setThumbnailError(null);
              setThumbnailUrl(e.target.value);
            }}
            placeholder="Hoặc dán URL ảnh đại diện (tuỳ chọn): https://example.com/thumbnail.jpg"
            className="mt-2"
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
              onChange={(e) => setLevel(e.target.value as CreateAdminCourseBody['level'])}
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

          {sections.map((sec, sIdx) => {
            const theoryCount = sec.lessons.filter((l) => l.type !== 'practice').length;
            const practiceCount = sec.lessons.filter((l) => l.type === 'practice').length;
            return (
            <div key={sIdx} className="space-y-2 rounded border border-border bg-white p-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-[180px] flex-1">
                  <Input
                    value={sec.title}
                    onChange={(e) => updateSectionTitle(sIdx, e.target.value)}
                    placeholder={`Tên chương ${sIdx + 1}`}
                    aria-label={`Tên chương ${sIdx + 1}`}
                  />
                </div>
                <div
                  role="group"
                  aria-label={`Loại hình chương ${sIdx + 1}`}
                  className="inline-flex shrink-0 overflow-hidden rounded-md border border-border-strong bg-surface text-xs"
                >
                  <button
                    type="button"
                    onClick={() => updateSectionType(sIdx, 'theory')}
                    className={`px-2.5 py-1.5 font-medium transition-colors ${
                      sec.type === 'theory'
                        ? 'bg-primary text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Lý thuyết
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSectionType(sIdx, 'practice')}
                    className={`border-l border-border-strong px-2.5 py-1.5 font-medium transition-colors ${
                      sec.type === 'practice'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Thực hành
                  </button>
                </div>
                {sections.length > 1 && (
                  <Button type="button" variant="ghost" onClick={() => removeSection(sIdx)}>
                    Xoá
                  </Button>
                )}
              </div>
              {theoryCount > 0 && practiceCount > 0 && (
                <p className="text-[11px] text-slate-500">
                  Trong chương: <strong className="text-primary">{theoryCount} lý thuyết</strong> ·{' '}
                  <strong className="text-emerald-700">{practiceCount} thực hành</strong>
                </p>
              )}

              <div className="space-y-2.5 pl-2">
                {sec.lessons.map((les, lIdx) => {
                  const uploadKey = `${sIdx}-${lIdx}`;
                  const isPractice = les.type === 'practice';
                  return (
                    <div
                      key={les.id ?? `${sIdx}-${lIdx}`}
                      className={`rounded-md border p-2 ${
                        isPractice
                          ? 'border-emerald-200 bg-emerald-50/30'
                          : 'border-border/70 bg-slate-50/40'
                      }`}
                    >
                      <div className="grid gap-2 sm:grid-cols-12 sm:items-center">
                        <div className="sm:col-span-4">
                          <Input
                            value={les.title}
                            onChange={(e) => updateLesson(sIdx, lIdx, { title: e.target.value })}
                            placeholder={`Tên bài học ${lIdx + 1}`}
                            aria-label={`Tên bài học ${sIdx + 1}.${lIdx + 1}`}
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <Select
                            value={les.type}
                            onChange={(e) =>
                              updateLesson(sIdx, lIdx, {
                                type: e.target.value as CurriculumItemType,
                              })
                            }
                            aria-label={`Loại hình bài ${sIdx + 1}.${lIdx + 1}`}
                            className="px-2 py-2 text-xs"
                          >
                            <option value="theory">Lý thuyết</option>
                            <option value="practice">Thực hành</option>
                          </Select>
                        </div>
                        <div className="sm:col-span-2">
                          <div className="relative">
                            <Input
                              type="number"
                              min={1}
                              value={les.durationMin}
                              onChange={(e) => {
                                const raw = e.target.value;
                                updateLesson(sIdx, lIdx, {
                                  durationMin: raw === '' ? '' : Number(raw),
                                });
                              }}
                              onBlur={() => {
                                const num = Number(les.durationMin);
                                if (les.durationMin === '' || !Number.isFinite(num) || num < 1) {
                                  updateLesson(sIdx, lIdx, { durationMin: 1 });
                                } else if (!Number.isInteger(num)) {
                                  updateLesson(sIdx, lIdx, { durationMin: Math.round(num) });
                                }
                              }}
                              aria-label={`Thời lượng bài ${sIdx + 1}.${lIdx + 1}`}
                              className="pr-12 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                            />
                            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 text-sm pointer-events-none">
                              phút
                            </span>
                          </div>
                        </div>
                        <label className="flex items-center gap-1.5 text-xs text-slate-600 sm:col-span-2">
                          <input
                            type="checkbox"
                            checked={les.free}
                            onChange={(e) => updateLesson(sIdx, lIdx, { free: e.target.checked })}
                          />
                          Học thử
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

                      {isPractice && (
                        <div className="mt-2">
                          <Textarea
                            rows={2}
                            value={les.contentMarkdown ?? ''}
                            onChange={(e) =>
                              updateLesson(sIdx, lIdx, { contentMarkdown: e.target.value })
                            }
                            placeholder="Nhập đề bài / yêu cầu thực hành, hướng dẫn làm bài hoặc tiêu chí chấm lab (tuỳ chọn)..."
                            aria-label={`Đề bài thực hành ${sIdx + 1}.${lIdx + 1}`}
                            className="bg-white text-xs"
                          />
                        </div>
                      )}

                      <LessonFileDropzone
                        courseId={initialCourse?.id}
                        lessonTitle={les.title}
                        modeHint={les.type}
                        value={les.file ?? null}
                        disabled={isSaving}
                        onChange={(nextFile) =>
                          updateLesson(sIdx, lIdx, {
                            file: nextFile === null ? (isEditMode ? null : undefined) : nextFile,
                          })
                        }
                        onSuggestDuration={(minutes) =>
                          updateLesson(sIdx, lIdx, { durationMin: minutes })
                        }
                        onUploadingChange={(busy) => setLessonUploading(uploadKey, busy)}
                      />
                    </div>
                  );
                })}
                <button
                  type="button"
                  onClick={() => addLesson(sIdx)}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  + Thêm bài học vào chương này
                </button>
              </div>
            </div>
            );
          })}
        </div>

        <div className="flex justify-end gap-2 border-t border-border pt-3">
          <Button
            type="button"
            variant="outline"
            onClick={handleClose}
            disabled={isSaving || isProcessingThumbnail || isUploadingAnyLesson}
          >
            Huỷ
          </Button>
          <Button
            type="submit"
            disabled={isSaving || isProcessingThumbnail || isUploadingAnyLesson}
            data-testid="submit-create-course-btn"
          >
            {isUploadingAnyLesson
              ? 'Đang tải file bài học…'
              : isEditMode
                ? isSaving
                  ? 'Đang lưu thay đổi…'
                  : 'Lưu thay đổi'
                : isSaving
                  ? 'Đang tạo khoá học…'
                  : 'Xuất bản khoá học'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
