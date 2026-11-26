import { z } from 'zod';

// ==========================================
// Chuyên ngành / Chủ đề học tập (Topic)
// ==========================================
export const TopicSchema = z.enum([
  'CTDL',
  'OOP',
  'CSDL',
  'MANG',
  'HDH',
  'AI_DS',
  'WEB_CLOUD',
]);
export type Topic = z.infer<typeof TopicSchema>;

export const TOPIC_LABELS: Record<Topic, string> = {
  CTDL: 'Cấu trúc dữ liệu & Giải thuật',
  OOP: 'Lập trình hướng đối tượng',
  CSDL: 'Cơ sở dữ liệu & SQL',
  MANG: 'Mạng máy tính & An toàn thông tin',
  HDH: 'Hệ điều hành',
  AI_DS: 'Trí tuệ nhân tạo & Data Science',
  WEB_CLOUD: 'Công nghệ Web & Cloud',
};

// ==========================================
// Cấp độ / Độ khó (Level)
// ==========================================
export const LevelSchema = z.enum(['CO_BAN', 'TRUNG_BINH', 'NANG_CAO']);
export type Level = z.infer<typeof LevelSchema>;

export const LEVEL_LABELS: Record<Level, string> = {
  CO_BAN: 'Cơ bản',
  TRUNG_BINH: 'Trung bình — Khá',
  NANG_CAO: 'Nâng cao',
};

// ==========================================
// Cấu trúc phản hồi API chung (API Responses)
// ==========================================
export const ApiErrorSchema = z.object({
  message: z.string(),
  code: z.string().optional(),
  status: z.number().optional(),
  details: z.any().optional(),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

export const ApiResponseMetaSchema = z.object({
  page: z.number().optional(),
  limit: z.number().optional(),
  total: z.number().optional(),
  cursor: z.string().optional(),
  hasNext: z.boolean().optional(),
});
export type ApiResponseMeta = z.infer<typeof ApiResponseMetaSchema>;

export type ApiResponse<T> = {
  data: T;
  error?: null;
  meta?: ApiResponseMeta;
};

export type ApiErrorResponse = {
  data?: null;
  error: ApiError;
  meta?: ApiResponseMeta;
};
