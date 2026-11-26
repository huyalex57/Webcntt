import { useState, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  ContributeResourceSchema,
  RESOURCE_TYPE_LABELS,
  TOPIC_LABELS,
  type ContributeResourceInput,
  type ResourceType,
  type Topic,
} from '@devstudy/shared';
import { useContributeResource } from '../api';
import { useAuth } from '../../auth/AuthContext';
import { useToast } from '../../../lib/toast';
import { Button } from '../../../components/ui/Button';
import { Field } from '../../../components/ui/Field';
import { Input } from '../../../components/ui/Input';
import { Modal } from '../../../components/ui/Modal';
import { Select } from '../../../components/ui/Select';
import { Textarea } from '../../../components/ui/Textarea';

export interface ContributeResourceModalProps {
  open: boolean;
  onClose: () => void;
}

const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB
const ALLOWED_EXTENSIONS = ['.pdf', '.docx', '.zip'];

export function ContributeResourceModal({ open, onClose }: ContributeResourceModalProps) {
  const { user } = useAuth();
  const toast = useToast();
  const contributeMutation = useContributeResource();

  const [uploadSource, setUploadSource] = useState<'file' | 'link'>('file');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ContributeResourceInput>({
    resolver: zodResolver(ContributeResourceSchema),
    defaultValues: {
      topic: 'CTDL',
      type: 'SLIDE',
      language: 'Tiếng Việt',
      fileUrl: '',
      tags: '',
    },
  });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setFileError(null);

    if (!file) {
      setSelectedFile(null);
      return;
    }

    // Kiểm tra định dạng đuôi file
    const ext = '.' + file.name.split('.').pop()?.toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      setFileError('Chỉ hỗ trợ tải lên file tài liệu định dạng PDF, DOCX hoặc ZIP');
      setSelectedFile(null);
      return;
    }

    // Kiểm tra kích thước <= 50MB
    if (file.size > MAX_FILE_SIZE) {
      setFileError('Dung lượng tệp vượt quá 50MB. Vui lòng chọn tệp nhỏ hơn hoặc nén lại');
      setSelectedFile(null);
      return;
    }

    setSelectedFile(file);
  };

  const handleClose = () => {
    if (isSubmitting || uploadProgress > 0) return;
    setSelectedFile(null);
    setFileError(null);
    setUploadProgress(0);
    reset();
    onClose();
  };

  const onSubmit = async (data: ContributeResourceInput) => {
    setFileError(null);

    if (uploadSource === 'file' && !selectedFile) {
      setFileError('Vui lòng chọn tệp tài liệu từ máy tính để tải lên');
      return;
    }

    if (uploadSource === 'link' && !data.fileUrl?.trim()) {
      setFileError('Vui lòng nhập đường dẫn liên kết tải tài liệu');
      return;
    }

    try {
      await contributeMutation.mutateAsync({
        title: data.title,
        description: data.description,
        topic: data.topic,
        type: data.type,
        file: uploadSource === 'file' ? selectedFile : null,
        fileUrl: uploadSource === 'link' ? data.fileUrl : undefined,
        tags: data.tags,
        onProgress: (percent) => setUploadProgress(percent),
      });

      toast.push(
        'Đã gửi đóng góp tài liệu thành công! Tài liệu đang ở trạng thái PENDING chờ kiểm duyệt viên phê duyệt.'
      );
      setSelectedFile(null);
      setUploadProgress(0);
      reset();
      onClose();
    } catch (err: any) {
      toast.push(err?.message || 'Lỗi gửi tài liệu, vui lòng kiểm tra lại.', 'error');
      setUploadProgress(0);
    }
  };

  return (
    <Modal open={open} onClose={handleClose} title="Đóng góp tài liệu học tập CNTT" maxWidth="xl">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <p className="text-xs text-slate-500">
          Tài liệu bạn chia sẻ sẽ được kiểm duyệt bởi Giảng viên &amp; Kiểm duyệt viên trước khi xuất bản công khai.
        </p>

        <Field label="Tiêu đề tài liệu *">
          <Input
            placeholder="VD: Tổng hợp đề thi cuối kỳ Mạng máy tính 2024 có đáp án"
            {...register('title')}
            aria-invalid={!!errors.title}
            disabled={isSubmitting || uploadProgress > 0}
          />
          {errors.title && <p className="mt-1 text-xs text-red-600">{errors.title.message}</p>}
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Môn học *">
            <Select {...register('topic')} disabled={isSubmitting || uploadProgress > 0}>
              {(Object.keys(TOPIC_LABELS) as Topic[]).map((t) => (
                <option key={t} value={t}>
                  {TOPIC_LABELS[t]}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Loại tài liệu *">
            <Select {...register('type')} disabled={isSubmitting || uploadProgress > 0}>
              {(Object.keys(RESOURCE_TYPE_LABELS) as ResourceType[]).map((t) => (
                <option key={t} value={t}>
                  {RESOURCE_TYPE_LABELS[t]}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        {/* Nguồn tải lên: Tải file trực tiếp S3 hoặc Nhập link */}
        <div className="space-y-2">
          <label className="block text-sm font-medium text-ink">Nguồn tài liệu *</label>
          <div className="flex gap-4 text-sm">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="uploadSource"
                checked={uploadSource === 'file'}
                onChange={() => {
                  setUploadSource('file');
                  setFileError(null);
                }}
                disabled={isSubmitting || uploadProgress > 0}
              />
              <span>Tải file trực tiếp (Khuyên dùng — tối đa 50MB)</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="uploadSource"
                checked={uploadSource === 'link'}
                onChange={() => {
                  setUploadSource('link');
                  setFileError(null);
                }}
                disabled={isSubmitting || uploadProgress > 0}
              />
              <span>Dán liên kết (Google Drive / OneDrive)</span>
            </label>
          </div>

          {uploadSource === 'file' ? (
            <div className="mt-2 rounded-lg border border-dashed border-border-strong p-4 text-center bg-slate-50/50">
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.zip,application/pdf,application/zip,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                onChange={handleFileChange}
                className="hidden"
                disabled={isSubmitting || uploadProgress > 0}
              />
              {selectedFile ? (
                <div className="space-y-2">
                  <p className="text-sm font-medium text-emerald-800">
                    📄 {selectedFile.name} ({(selectedFile.size / (1024 * 1024)).toFixed(2)} MB)
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    className="text-xs"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isSubmitting || uploadProgress > 0}
                  >
                    Chọn tệp khác
                  </Button>
                </div>
              ) : (
                <div className="space-y-1">
                  <p className="text-sm text-slate-600">Nhấp để chọn tệp tài liệu từ thiết bị của bạn</p>
                  <p className="text-xs text-slate-400">Định dạng hỗ trợ: PDF, DOCX, ZIP (Tối đa 50MB)</p>
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-2 text-xs"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isSubmitting || uploadProgress > 0}
                  >
                    Duyệt tệp...
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <Input
              placeholder="https://drive.google.com/file/d/..."
              {...register('fileUrl')}
              disabled={isSubmitting || uploadProgress > 0}
            />
          )}

          {fileError && <p className="text-xs text-red-600 font-medium">{fileError}</p>}
        </div>

        {/* Thanh tiến trình upload */}
        {uploadProgress > 0 && (
          <div className="space-y-1.5 rounded-md border border-blue-200 bg-blue-50/60 p-3">
            <div className="flex justify-between text-xs font-medium text-blue-900">
              <span>
                {uploadProgress < 100
                  ? 'Đang truyền tệp tin lên kho lưu trữ MinIO/S3...'
                  : 'Đã tải xong tệp tin! Đang lưu thông tin tài liệu...'}
              </span>
              <span>{uploadProgress}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-blue-200">
              <div
                className="h-full bg-primary transition-all duration-200 ease-out"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}

        <Field label="Thẻ tag (phân cách bằng dấu phẩy) *">
          <Input
            placeholder="VD: Giữa kỳ, K22, Bách Khoa, Bài tập lớn"
            {...register('tags')}
            disabled={isSubmitting || uploadProgress > 0}
          />
          {errors.tags && <p className="mt-1 text-xs text-red-600">{errors.tags.message}</p>}
        </Field>

        <Field label="Mô tả chi tiết nội dung tài liệu *">
          <Textarea
            rows={3}
            placeholder="Mô tả tóm tắt nội dung tài liệu gồm những phần nào, phù hợp cho đối tượng nào…"
            {...register('description')}
            disabled={isSubmitting || uploadProgress > 0}
          />
          {errors.description && <p className="mt-1 text-xs text-red-600">{errors.description.message}</p>}
        </Field>

        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={handleClose}
            disabled={isSubmitting || uploadProgress > 0}
          >
            Huỷ
          </Button>
          <Button type="submit" disabled={isSubmitting || uploadProgress > 0}>
            {isSubmitting || uploadProgress > 0 ? 'Đang xử lý...' : 'Gửi tài liệu phê duyệt'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
