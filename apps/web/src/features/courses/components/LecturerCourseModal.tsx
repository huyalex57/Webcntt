import { useEffect, useState, type ChangeEvent } from 'react';
import {
  COURSE_CATEGORIES,
  COURSE_LEVEL_LABELS,
  COURSE_STATUS_LABELS,
  type Course,
  type CourseLevel,
  type CourseStatus,
} from '@devstudy/shared';
import {
  uploadCourseAssetToPresignedUrl,
  useAddCourseLesson,
  useAddCourseSection,
  useCourse,
  useCreateCourse,
  useDeleteCourseLesson,
  useDeleteCourseSection,
  usePresignCourseVideo,
  useSubmitCourse,
  useUpdateCourse,
} from '../api';
import { useAuth } from '../../auth/AuthContext';
import { useToast } from '../../../lib/toast';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Field } from '../../../components/ui/Field';
import { Input } from '../../../components/ui/Input';
import { Modal } from '../../../components/ui/Modal';
import { Select } from '../../../components/ui/Select';
import { Tabs } from '../../../components/ui/Tabs';
import { Textarea } from '../../../components/ui/Textarea';
import { CourseThumbnail } from './CourseThumbnail';

const ALLOWED_ASSET_MIMES = [
  'video/mp4',
  'video/webm',
  'application/pdf',
  'application/zip',
  'application/x-zip-compressed',
] as const;
type AllowedAssetMime = (typeof ALLOWED_ASSET_MIMES)[number];

const MAX_COURSE_ASSET_BYTES = 500 * 1024 * 1024;

function resolveAssetMime(file: File): AllowedAssetMime | null {
  if (ALLOWED_ASSET_MIMES.includes(file.type as AllowedAssetMime)) {
    return file.type as AllowedAssetMime;
  }
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.zip')) return 'application/zip';
  return null;
}

export interface LecturerCourseModalProps {
  open: boolean;
  onClose: () => void;
  initialCourse?: Course | null;
}

export function LecturerCourseModal({
  open,
  onClose,
  initialCourse = null,
}: LecturerCourseModalProps) {
  const { user } = useAuth();
  const toast = useToast();

  const [courseId, setCourseId] = useState<string>(initialCourse?.id ?? '');
  const [activeTab, setActiveTab] = useState<'info' | 'curriculum'>('info');

  // Course metadata form state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [category, setCategory] = useState<string>(COURSE_CATEGORIES[0]);
  const [level, setLevel] = useState<CourseLevel>('INTERMEDIATE');
  const [price, setPrice] = useState('299000');
  const [originalPrice, setOriginalPrice] = useState('499000');
  const [hours, setHours] = useState('12');
  const [labsCount, setLabsCount] = useState('4');
  const [tags, setTags] = useState('');
  const [certificate, setCertificate] = useState(true);

  // Section & Lesson creation state
  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [targetSectionId, setTargetSectionId] = useState('');
  const [lessonTitle, setLessonTitle] = useState('');
  const [lessonDuration, setLessonDuration] = useState('15');
  const [lessonFree, setLessonFree] = useState(true);
  const [lessonMarkdown, setLessonMarkdown] = useState('');
  const [lessonFile, setLessonFile] = useState<File | null>(null);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [uploadingAsset, setUploadingAsset] = useState(false);

  const { data: liveCourse } = useCourse(courseId, open && Boolean(courseId));
  const currentCourse = liveCourse ?? initialCourse;

  const createCourseMut = useCreateCourse();
  const updateCourseMut = useUpdateCourse();
  const addSectionMut = useAddCourseSection(courseId);
  const deleteSectionMut = useDeleteCourseSection(courseId);
  const addLessonMut = useAddCourseLesson(courseId);
  const deleteLessonMut = useDeleteCourseLesson(courseId);
  const presignVideoMut = usePresignCourseVideo(courseId);
  const submitCourseMut = useSubmitCourse();

  useEffect(() => {
    if (!open) return;
    if (initialCourse) {
      setCourseId(initialCourse.id);
      setTitle(initialCourse.title);
      setDescription(initialCourse.description);
      setThumbnailUrl(initialCourse.thumbnailUrl ?? '');
      setCategory(initialCourse.category || COURSE_CATEGORIES[0]);
      setLevel(initialCourse.levelCode || 'INTERMEDIATE');
      setPrice(String(initialCourse.price ?? 0));
      setOriginalPrice(String(initialCourse.originalPrice ?? initialCourse.price ?? 0));
      setHours(String(initialCourse.hours ?? 10));
      setLabsCount(String(initialCourse.labs ?? 0));
      setTags((initialCourse.tags ?? []).join(', '));
      setCertificate(Boolean(initialCourse.certificate ?? true));
      setActiveTab('info');
    } else {
      setCourseId('');
      setTitle('');
      setDescription('');
      setThumbnailUrl('');
      setCategory(COURSE_CATEGORIES[0]);
      setLevel('INTERMEDIATE');
      setPrice('299000');
      setOriginalPrice('499000');
      setHours('12');
      setLabsCount('4');
      setTags('');
      setCertificate(true);
      setActiveTab('info');
    }
    setNewSectionTitle('');
    setLessonTitle('');
    setLessonDuration('15');
    setLessonFree(true);
    setLessonMarkdown('');
    setLessonFile(null);
    setUploadPercent(0);
  }, [open, initialCourse]);

  useEffect(() => {
    const sections = currentCourse?.sections ?? [];
    if (sections.length > 0 && !sections.some((s) => s.id === targetSectionId)) {
      setTargetSectionId(sections[0].id);
    }
  }, [currentCourse?.sections, targetSectionId]);

  const status = (currentCourse?.status ?? 'DRAFT') as CourseStatus;
  const isLockedForReview = status === 'PENDING' && user?.role !== 'ADMIN';
  const sections = currentCourse?.sections ?? [];
  const totalLessons = sections.reduce((sum, s) => sum + s.lessons.length, 0);

  const handleSaveCourse = async () => {
    if (title.trim().length < 5) {
      toast.push('Tên khoá học cần tối thiểu 5 ký tự', 'error');
      return;
    }
    if (description.trim().length < 20) {
      toast.push('Mô tả khoá học cần tối thiểu 20 ký tự', 'error');
      return;
    }

    const parsedPrice = Math.max(0, parseInt(price, 10) || 0);
    const parsedOriginal = Math.max(parsedPrice, parseInt(originalPrice, 10) || parsedPrice);
    const trimmedThumbnail = thumbnailUrl.trim();
    const payload = {
      title: title.trim(),
      description: description.trim(),
      ...(courseId
        ? { thumbnailUrl: trimmedThumbnail }
        : trimmedThumbnail
          ? { thumbnailUrl: trimmedThumbnail }
          : {}),
      category,
      level,
      price: parsedPrice,
      originalPrice: parsedOriginal,
      hours: Math.max(0, Number(hours) || 0),
      labsCount: Math.max(0, parseInt(labsCount, 10) || 0),
      certificate,
      tags: tags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
    };

    try {
      if (!courseId) {
        const created = await createCourseMut.mutateAsync(payload);
        setCourseId(created.id);
        setActiveTab('curriculum');
        toast.push('Đã tạo bản nháp khoá học (DRAFT). Tiếp tục thêm chương & bài giảng!');
      } else {
        await updateCourseMut.mutateAsync({ courseId, body: payload });
        toast.push('Đã lưu thay đổi thông tin khoá học');
      }
    } catch (err: any) {
      toast.push(err?.message || 'Không thể lưu khoá học', 'error');
    }
  };

  const handleAddSection = async () => {
    if (!courseId) return;
    if (newSectionTitle.trim().length < 3) {
      toast.push('Tên chương tối thiểu 3 ký tự', 'error');
      return;
    }
    try {
      const sec = await addSectionMut.mutateAsync({ title: newSectionTitle.trim() });
      setNewSectionTitle('');
      setTargetSectionId(sec.id);
      toast.push('Đã thêm chương mới');
    } catch (err: any) {
      toast.push(err?.message || 'Không thể thêm chương', 'error');
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setLessonFile(null);
      return;
    }
    const mime = resolveAssetMime(file);
    if (!mime) {
      toast.push('Chỉ hỗ trợ tệp video MP4/WEBM hoặc tài liệu PDF/ZIP', 'error');
      e.target.value = '';
      setLessonFile(null);
      return;
    }
    if (file.size > MAX_COURSE_ASSET_BYTES) {
      toast.push('Dung lượng tệp vượt quá giới hạn tối đa 500MB', 'error');
      e.target.value = '';
      setLessonFile(null);
      return;
    }
    setLessonFile(file);
  };

  const handleAddLesson = async () => {
    if (!courseId || !targetSectionId) {
      toast.push('Hãy tạo ít nhất 1 chương trước khi thêm bài giảng', 'error');
      return;
    }
    if (lessonTitle.trim().length < 3) {
      toast.push('Tên bài học tối thiểu 3 ký tự', 'error');
      return;
    }

    let videoKey: string | undefined;
    let attachmentKey: string | undefined;

    try {
      if (lessonFile) {
        const contentType = resolveAssetMime(lessonFile);
        if (!contentType) {
          toast.push('Định dạng tệp không hợp lệ', 'error');
          return;
        }
        setUploadingAsset(true);
        setUploadPercent(5);
        const presign = await presignVideoMut.mutateAsync({
          fileName: lessonFile.name,
          contentType,
          fileSize: lessonFile.size,
        });
        await uploadCourseAssetToPresignedUrl(presign.uploadUrl, lessonFile, setUploadPercent);
        if (contentType.startsWith('video/')) {
          videoKey = presign.fileKey;
        } else {
          attachmentKey = presign.fileKey;
        }
      }

      await addLessonMut.mutateAsync({
        sectionId: targetSectionId,
        body: {
          title: lessonTitle.trim(),
          durationMin: Math.max(1, parseInt(lessonDuration, 10) || 15),
          isFreePreview: lessonFree,
          contentMarkdown: lessonMarkdown.trim() || undefined,
          videoKey,
          attachmentKey,
        },
      });

      setLessonTitle('');
      setLessonDuration('15');
      setLessonMarkdown('');
      setLessonFile(null);
      setUploadPercent(0);
      toast.push('Đã thêm bài giảng mới vào đề cương');
    } catch (err: any) {
      toast.push(err?.message || 'Không thể thêm bài giảng', 'error');
    } finally {
      setUploadingAsset(false);
    }
  };

  const handleSubmitForReview = async () => {
    if (!courseId) return;
    if (sections.length === 0 || totalLessons === 0) {
      toast.push('Khoá học cần ít nhất 1 chương và 1 bài học trước khi gửi duyệt', 'error');
      setActiveTab('curriculum');
      return;
    }
    try {
      await submitCourseMut.mutateAsync(courseId);
      toast.push('Đã gửi khoá học vào hàng đợi kiểm duyệt (PENDING)');
      onClose();
    } catch (err: any) {
      toast.push(err?.message || 'Không thể gửi duyệt khoá học', 'error');
    }
  };

  const handleSafeClose = () => {
    if (uploadingAsset) {
      toast.push('Đang tải video bài giảng lên S3, vui lòng đợi hoàn tất trước khi đóng', 'info');
      return;
    }
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={handleSafeClose}
      title={courseId ? 'Quản lý & Biên tập khoá học' : 'Tạo khoá học mới (Bản nháp)'}
      maxWidth="2xl"
    >
      <div className="space-y-4">
        {currentCourse && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-border bg-surface px-3 py-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="text-slate-500">Trạng thái:</span>
              <Badge
                color={
                  status === 'PUBLISHED'
                    ? 'green'
                    : status === 'PENDING'
                      ? 'amber'
                      : status === 'REJECTED'
                        ? 'red'
                        : 'slate'
                }
              >
                {COURSE_STATUS_LABELS[status] ?? status}
              </Badge>
              <span className="text-slate-500">
                · {sections.length} chương · {totalLessons} bài học
              </span>
            </div>
            {status !== 'PUBLISHED' && status !== 'PENDING' && (
              <Button
                onClick={handleSubmitForReview}
                disabled={submitCourseMut.isPending || totalLessons === 0}
              >
                {submitCourseMut.isPending ? 'Đang gửi…' : 'Gửi kiểm duyệt (PENDING)'}
              </Button>
            )}
          </div>
        )}

        {status === 'REJECTED' && currentCourse?.rejectionReason && (
          <div className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            <strong>Lý do bị từ chối:</strong> {currentCourse.rejectionReason}
          </div>
        )}

        {isLockedForReview && (
          <div className="rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            Khoá học đang trong hàng đợi kiểm duyệt (PENDING). Bạn không thể chỉnh sửa cho tới khi
            Moderator xử lý.
          </div>
        )}

        <Tabs
          tabs={[
            { id: 'info', label: '1. Thông tin khoá học' },
            {
              id: 'curriculum',
              label: '2. Đề cương & Video bài giảng',
              count: totalLessons,
            },
          ]}
          activeId={activeTab}
          onChange={(tab) => {
            if (tab === 'curriculum' && !courseId) {
              toast.push('Vui lòng lưu thông tin khoá học (bước 1) trước khi thêm đề cương', 'info');
              return;
            }
            setActiveTab(tab as 'info' | 'curriculum');
          }}
        />

        {activeTab === 'info' ? (
          <div className="space-y-3">
            <Field label="Tên khoá học *">
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={isLockedForReview}
                placeholder="VD: Kiến trúc Microservices & Distributed Systems với Node.js"
              />
            </Field>
            <Field label="Mô tả chi tiết *">
              <Textarea
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={isLockedForReview}
                placeholder="Mô tả mục tiêu đầu ra, công nghệ sử dụng và đối tượng sinh viên phù hợp…"
              />
            </Field>
            <Field label="Ảnh đại diện khoá học">
              <Input
                name="thumbnailUrl"
                type="url"
                value={thumbnailUrl}
                onChange={(e) => setThumbnailUrl(e.target.value)}
                disabled={isLockedForReview}
                placeholder="https://example.com/course-thumbnail.jpg (để trống để dùng ảnh mặc định)"
              />
              <div className="mt-2 aspect-video w-full overflow-hidden rounded-lg border border-border bg-slate-100">
                <CourseThumbnail
                  src={thumbnailUrl}
                  alt={title.trim() || 'Xem trước ảnh đại diện khoá học'}
                  category={category}
                  emptyHint="Chưa nhập ảnh đại diện — sẽ hiển thị ảnh dự phòng 16:9"
                  errorHint="Không tải được ảnh từ liên kết này — đang hiển thị ảnh dự phòng"
                  subtitle={title.trim() || 'Khung xem trước tỷ lệ 16:9'}
                  className="h-full w-full"
                />
              </div>
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Danh mục">
                <Select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  disabled={isLockedForReview}
                >
                  {COURSE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Trình độ">
                <Select
                  value={level}
                  onChange={(e) => setLevel(e.target.value as CourseLevel)}
                  disabled={isLockedForReview}
                >
                  {(['BEGINNER', 'INTERMEDIATE', 'ADVANCED'] as CourseLevel[]).map((lv) => (
                    <option key={lv} value={lv}>
                      {COURSE_LEVEL_LABELS[lv]}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-4">
              <Field label="Học phí (VND)">
                <Input
                  type="number"
                  min={0}
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  disabled={isLockedForReview}
                />
              </Field>
              <Field label="Giá gốc (VND)">
                <Input
                  type="number"
                  min={0}
                  value={originalPrice}
                  onChange={(e) => setOriginalPrice(e.target.value)}
                  disabled={isLockedForReview}
                />
              </Field>
              <Field label="Số giờ video">
                <Input
                  type="number"
                  min={0}
                  value={hours}
                  onChange={(e) => setHours(e.target.value)}
                  disabled={isLockedForReview}
                />
              </Field>
              <Field label="Số bài Lab">
                <Input
                  type="number"
                  min={0}
                  value={labsCount}
                  onChange={(e) => setLabsCount(e.target.value)}
                  disabled={isLockedForReview}
                />
              </Field>
            </div>
            <Field label="Thẻ (tags, ngăn cách bằng dấu phẩy)">
              <Input
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                disabled={isLockedForReview}
                placeholder="Node.js, PostgreSQL, Docker"
              />
            </Field>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={certificate}
                onChange={(e) => setCertificate(e.target.checked)}
                disabled={isLockedForReview}
              />
              Tự động cấp chứng nhận khi học viên hoàn thành 100% khoá học
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={handleSafeClose} disabled={uploadingAsset}>
                Đóng
              </Button>
              {!isLockedForReview && (
                <Button
                  onClick={handleSaveCourse}
                  disabled={createCourseMut.isPending || updateCourseMut.isPending}
                >
                  {createCourseMut.isPending || updateCourseMut.isPending
                    ? 'Đang lưu…'
                    : courseId
                      ? 'Lưu thay đổi'
                      : 'Tạo khoá học (DRAFT)'}
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Existing Sections & Lessons */}
            <div className="space-y-2">
              <h4 className="text-sm font-semibold text-ink">Đề cương hiện tại</h4>
              {sections.length === 0 ? (
                <p className="text-sm text-slate-500">Chưa có chương nào. Hãy thêm chương đầu tiên bên dưới.</p>
              ) : (
                sections.map((sec) => (
                  <div key={sec.id} className="rounded border border-border bg-surface p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold">{sec.title}</p>
                      {!isLockedForReview && (
                        <button
                          type="button"
                          className="text-xs text-red-600 hover:underline"
                          onClick={async () => {
                            try {
                              await deleteSectionMut.mutateAsync(sec.id);
                              toast.push('Đã xoá chương');
                            } catch (err: any) {
                              toast.push(err?.message || 'Không thể xoá chương', 'error');
                            }
                          }}
                        >
                          Xoá chương
                        </button>
                      )}
                    </div>
                    {sec.lessons.length === 0 ? (
                      <p className="mt-1 text-xs text-slate-500">Chưa có bài học trong chương này.</p>
                    ) : (
                      <ul className="mt-2 space-y-1">
                        {sec.lessons.map((les) => (
                          <li
                            key={les.id}
                            className="flex items-center justify-between gap-2 rounded bg-white px-2.5 py-1.5 text-xs border border-border"
                          >
                            <span className="truncate">
                              {les.title}{' '}
                              {(les.isFreePreview ?? les.free) && (
                                <Badge color="green">Học thử</Badge>
                              )}{' '}
                              {les.hasVideo && <Badge color="blue">Video S3</Badge>}
                            </span>
                            <div className="flex shrink-0 items-center gap-2">
                              <span className="text-slate-500">{les.durationMin}p</span>
                              {!isLockedForReview && (
                                <button
                                  type="button"
                                  className="text-red-600 hover:underline"
                                  onClick={async () => {
                                    try {
                                      await deleteLessonMut.mutateAsync(les.id);
                                      toast.push('Đã xoá bài giảng');
                                    } catch (err: any) {
                                      toast.push(err?.message || 'Không thể xoá bài giảng', 'error');
                                    }
                                  }}
                                >
                                  Xoá
                                </button>
                              )}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))
              )}
            </div>

            {!isLockedForReview && (
              <>
                {/* Add Section */}
                <div className="rounded border border-border bg-white p-3">
                  <h5 className="text-sm font-semibold">Thêm chương mới</h5>
                  <div className="mt-2 flex gap-2">
                    <Input
                      value={newSectionTitle}
                      onChange={(e) => setNewSectionTitle(e.target.value)}
                      placeholder="VD: Chương 1 — Kiến trúc tổng quan & Thiết lập môi trường"
                    />
                    <Button
                      variant="outline"
                      onClick={handleAddSection}
                      disabled={addSectionMut.isPending}
                    >
                      {addSectionMut.isPending ? 'Đang thêm…' : '+ Thêm chương'}
                    </Button>
                  </div>
                </div>

                {/* Add Lesson + S3 Presigned Upload */}
                {sections.length > 0 && (
                  <div className="space-y-3 rounded border border-border bg-white p-3">
                    <h5 className="text-sm font-semibold">Thêm bài giảng & Tải video qua S3</h5>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <Field label="Thuộc chương">
                        <Select
                          value={targetSectionId}
                          onChange={(e) => setTargetSectionId(e.target.value)}
                        >
                          {sections.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.title}
                            </option>
                          ))}
                        </Select>
                      </Field>
                      <Field label="Tên bài giảng *">
                        <Input
                          value={lessonTitle}
                          onChange={(e) => setLessonTitle(e.target.value)}
                          placeholder="VD: Bài 1.1 — Giới thiệu lộ trình"
                        />
                      </Field>
                      <Field label="Thời lượng (phút)">
                        <Input
                          type="number"
                          min={1}
                          value={lessonDuration}
                          onChange={(e) => setLessonDuration(e.target.value)}
                        />
                      </Field>
                    </div>

                    <Field label="Nội dung bài học (Markdown / tóm tắt)">
                      <Textarea
                        rows={3}
                        value={lessonMarkdown}
                        onChange={(e) => setLessonMarkdown(e.target.value)}
                        placeholder="Ghi chú bài giảng, lệnh thực hành hoặc tài liệu tham khảo…"
                      />
                    </Field>

                    <Field label="Video bài giảng (.mp4, .webm) hoặc Tài liệu đính kèm (.pdf, .zip) — tuỳ chọn">
                      <input
                        type="file"
                        accept=".mp4,.webm,.pdf,.zip"
                        onChange={handleFileChange}
                        className="block w-full text-xs text-slate-600 file:mr-3 file:rounded file:border file:border-border file:bg-surface file:px-3 file:py-1.5 file:text-xs file:font-medium"
                      />
                      {lessonFile && (
                        <p className="mt-1 text-xs text-slate-500">
                          Đã chọn: <strong>{lessonFile.name}</strong> (
                          {(lessonFile.size / (1024 * 1024)).toFixed(2)} MB)
                        </p>
                      )}
                      {uploadingAsset && (
                        <div className="mt-2">
                          <div className="h-1.5 overflow-hidden rounded-full bg-slate-200">
                            <div
                              className="h-full bg-primary transition-all"
                              style={{ width: `${uploadPercent}%` }}
                            />
                          </div>
                          <p className="mt-1 text-xs text-primary">
                            Đang tải lên S3 Presigned URL… {uploadPercent}%
                          </p>
                        </div>
                      )}
                    </Field>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-sm text-slate-700">
                        <input
                          type="checkbox"
                          checked={lessonFree}
                          onChange={(e) => setLessonFree(e.target.checked)}
                        />
                        Cho phép Học thử miễn phí (isFreePreview)
                      </label>
                      <Button
                        onClick={handleAddLesson}
                        disabled={addLessonMut.isPending || uploadingAsset}
                      >
                        {uploadingAsset
                          ? 'Đang tải video…'
                          : addLessonMut.isPending
                            ? 'Đang thêm…'
                            : '+ Thêm bài giảng'}
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={handleSafeClose} disabled={uploadingAsset}>
                Đóng
              </Button>
              {status !== 'PUBLISHED' && status !== 'PENDING' && (
                <Button
                  onClick={handleSubmitForReview}
                  disabled={submitCourseMut.isPending || totalLessons === 0}
                >
                  {submitCourseMut.isPending ? 'Đang gửi…' : 'Gửi kiểm duyệt (PENDING)'}
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
