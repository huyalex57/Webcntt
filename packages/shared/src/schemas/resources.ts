import { z } from 'zod';
import {
  TopicSchema,
  type Topic,
  TOPIC_LABELS,
  LevelSchema,
  type Level,
} from './common.js';

export const ResourceStatusSchema = z.enum(['PENDING', 'PUBLISHED', 'REJECTED']);
export type ResourceStatus = z.infer<typeof ResourceStatusSchema>;

export const ResourceTypeSchema = z.enum(['SLIDE', 'TEXTBOOK', 'EXAM', 'EXERCISE', 'CHEATSHEET', 'VIDEO', 'SOURCE']);
export type ResourceType = z.infer<typeof ResourceTypeSchema>;

export const SourceTypeSchema = z.enum(['OFFICIAL', 'COMMUNITY', 'LECTURER']);
export type SourceType = z.infer<typeof SourceTypeSchema>;

export const RESOURCE_TYPE_LABELS: Record<ResourceType, string> = {
  SLIDE: 'Slide bài giảng',
  TEXTBOOK: 'Giáo trình & Sách',
  EXAM: 'Đề thi & Đáp án',
  EXERCISE: 'Bài tập',
  CHEATSHEET: 'Cheat-sheet',
  VIDEO: 'Video',
  SOURCE: 'Đồ án & Source code',
};

export const ResourceSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  topic: TopicSchema,
  type: ResourceTypeSchema,
  language: z.string(),
  author: z.string(),
  source: SourceTypeSchema,
  status: ResourceStatusSchema,
  downloads: z.number(),
  rating: z.number(),
  ratingCount: z.number(),
  fileSize: z.string(),
  fileUrl: z.string().optional(),
  tags: z.array(z.string()),
  uploaderId: z.string().optional(),
  createdAt: z.string().datetime().or(z.string()),
});
export type Resource = z.infer<typeof ResourceSchema>;

export const PresignUploadInputSchema = z.object({
  fileName: z.string().min(1, 'Tên file không được để trống'),
  fileType: z.string().min(1, 'Định dạng file không được để trống'),
  fileSize: z.number().int().positive().max(50 * 1024 * 1024, 'Dung lượng file tối đa là 50MB'),
  topic: TopicSchema.optional().default('CTDL'),
});
export type PresignUploadInput = z.infer<typeof PresignUploadInputSchema>;

export const CreateResourceSchema = z.object({
  title: z.string().min(5, 'Tiêu đề tài liệu tối thiểu 5 ký tự'),
  description: z.string().min(10, 'Mô tả chi tiết tài liệu tối thiểu 10 ký tự'),
  topic: TopicSchema,
  level: LevelSchema.default('CO_BAN'),
  format: ResourceTypeSchema,
  sourceType: SourceTypeSchema.default('COMMUNITY'),
  url: z.string().url('URL không hợp lệ').optional().or(z.literal('')),
  fileKey: z.string().optional(),
  fileSize: z.number().int().positive().optional(),
  fileHash: z.string().optional(),
  tags: z.union([z.array(z.string().min(1)), z.string().min(1)]).transform((v) => {
    if (Array.isArray(v)) return v.map((s) => s.trim()).filter(Boolean);
    return v.split(',').map((s) => s.trim()).filter(Boolean);
  }),
}).refine((d) => d.url || d.fileKey, {
  message: 'Cần cung cấp file tải lên hoặc đường dẫn tài liệu',
  path: ['fileKey'],
});
export type CreateResourceInput = z.infer<typeof CreateResourceSchema>;

export const ResourceQuerySchema = z.object({
  q: z.string().optional(),
  topic: TopicSchema.optional(),
  level: LevelSchema.optional(),
  format: ResourceTypeSchema.optional(),
  sourceType: SourceTypeSchema.optional(),
  cursor: z.string().optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});
export type ResourceQuery = z.infer<typeof ResourceQuerySchema>;

export const CreateReviewSchema = z.object({
  rating: z.number().int().min(1, 'Đánh giá tối thiểu 1 sao').max(5, 'Đánh giá tối đa 5 sao'),
  comment: z.string().max(1000, 'Bình luận tối đa 1000 ký tự').optional(),
});
export type CreateReviewInput = z.infer<typeof CreateReviewSchema>;

export const ReportResourceSchema = z.object({
  reason: z.enum(['BAN_QUYEN', 'SAI_LECH', 'DOC_HAI', 'KHONG_PHU_HOP']),
  detail: z.string().min(10, 'Mô tả chi tiết vi phạm tối thiểu 10 ký tự'),
});
export type ReportResourceInput = z.infer<typeof ReportResourceSchema>;

export const RejectResourceSchema = z.object({
  reason: z.string().min(5, 'Lý do từ chối tối thiểu 5 ký tự'),
});
export type RejectResourceInput = z.infer<typeof RejectResourceSchema>;

export const ReportSchema = z.object({
  resourceId: z.string(),
  reason: z.enum(['BAN_QUYEN', 'SAI_LECH', 'DOC_HAI', 'KHONG_PHU_HOP']),
  detail: z.string().min(10, 'Mô tả tối thiểu 10 ký tự'),
});
export type ReportInput = z.infer<typeof ReportSchema>;

export const ContributeResourceSchema = z.object({
  title: z.string().min(5, 'Tiêu đề tài liệu tối thiểu 5 ký tự'),
  description: z.string().min(10, 'Mô tả chi tiết tài liệu tối thiểu 10 ký tự'),
  topic: TopicSchema,
  type: ResourceTypeSchema,
  language: z.string().min(1, 'Chọn ngôn ngữ / định dạng'),
  fileUrl: z.string().min(3, 'Nhập link Google Drive/OneDrive hoặc tên file tải lên'),
  tags: z.string().min(1, 'Nhập ít nhất 1 tag (cách nhau bởi dấu phẩy)'),
});
export type ContributeResourceInput = z.infer<typeof ContributeResourceSchema>;

export interface ResourceComment {
  id: string;
  resourceId: string;
  author: string;
  userRole?: string;
  content: string;
  rating?: number;
  createdAt: string;
  replies?: ResourceComment[];
}
