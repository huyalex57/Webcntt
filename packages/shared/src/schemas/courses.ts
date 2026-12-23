import { z } from 'zod';

export const CourseStatusSchema = z.enum(['DRAFT', 'PENDING', 'PUBLISHED', 'REJECTED']);
export type CourseStatus = z.infer<typeof CourseStatusSchema>;

export const COURSE_STATUS_LABELS: Record<CourseStatus, string> = {
  DRAFT: 'Bản nháp',
  PENDING: 'Chờ duyệt',
  PUBLISHED: 'Đã xuất bản',
  REJECTED: 'Bị từ chối',
};

export const CourseLevelSchema = z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']);
export type CourseLevel = z.infer<typeof CourseLevelSchema>;

export const COURSE_LEVEL_LABELS: Record<CourseLevel, string> = {
  BEGINNER: 'Cơ bản',
  INTERMEDIATE: 'Trung cấp',
  ADVANCED: 'Nâng cao',
};

export const COURSE_CATEGORIES = [
  'Backend & Microservices',
  'Frontend & Fullstack',
  'Data Science & AI',
  'DevOps & Cloud',
  'Thuật toán & ICPC',
] as const;

export const LessonSchema = z.object({
  id: z.string(),
  sectionId: z.string().optional(),
  title: z.string(),
  description: z.string().nullable().optional(),
  durationMin: z.number(),
  orderIndex: z.number().optional(),
  free: z.boolean().default(false),
  isFreePreview: z.boolean().optional(),
  done: z.boolean().default(false),
  hasVideo: z.boolean().optional(),
  hasAttachment: z.boolean().optional(),
});
export type Lesson = z.infer<typeof LessonSchema>;

export const LessonDetailSchema = LessonSchema.extend({
  courseId: z.string(),
  contentMarkdown: z.string().nullable().optional(),
  videoUrl: z.string().nullable().optional(),
  attachmentUrl: z.string().nullable().optional(),
  presignedExpiresIn: z.number().nullable().optional(),
});
export type LessonDetail = z.infer<typeof LessonDetailSchema>;

export const SectionSchema = z.object({
  id: z.string(),
  courseId: z.string().optional(),
  title: z.string(),
  orderIndex: z.number().optional(),
  lessons: z.array(LessonSchema),
});
export type Section = z.infer<typeof SectionSchema>;

export const CourseReviewItemSchema = z.object({
  id: z.string(),
  courseId: z.string(),
  userId: z.string(),
  author: z.string(),
  rating: z.number().min(1).max(5),
  comment: z.string().nullable().optional(),
  createdAt: z.string(),
});
export type CourseReviewItem = z.infer<typeof CourseReviewItemSchema>;

export const CourseSchema = z.object({
  id: z.string(),
  slug: z.string().optional(),
  title: z.string(),
  description: z.string(),
  instructor: z.string(),
  instructorId: z.string().optional(),
  instructorRole: z.string(),
  category: z.string(),
  price: z.number(),
  originalPrice: z.number(),
  rating: z.number(),
  ratingCount: z.number(),
  students: z.number(),
  hours: z.number(),
  lessonsCount: z.number(),
  labs: z.number(),
  level: z.union([CourseLevelSchema, z.enum(['Cơ bản', 'Trung cấp', 'Nâng cao'])]),
  levelCode: CourseLevelSchema.optional(),
  status: CourseStatusSchema.optional(),
  rejectionReason: z.string().nullable().optional(),
  thumbnailUrl: z.string().nullable().optional(),
  tags: z.array(z.string()),
  sections: z.array(SectionSchema),
  certificate: z.boolean().default(true),
  isEnrolled: z.boolean().optional(),
  createdAt: z.string().optional(),
});
export type Course = z.infer<typeof CourseSchema>;

export const CertificateSchema = z.object({
  id: z.string(),
  code: z.string(),
  userId: z.string(),
  courseId: z.string(),
  recipientName: z.string(),
  courseTitle: z.string(),
  instructorName: z.string(),
  issuedAt: z.string(),
});
export type Certificate = z.infer<typeof CertificateSchema>;

export const EnrollmentSchema = z.object({
  id: z.string().optional(),
  courseId: z.string(),
  orderId: z.string().nullable().optional(),
  progress: z.number().min(0).max(100),
  completedLessons: z.number(),
  totalLessons: z.number(),
  completedLessonIds: z.array(z.string()).optional(),
  certificateIssued: z.boolean().default(false),
  certificateCode: z.string().nullable().optional(),
  enrolledAt: z.string().optional(),
  completedAt: z.string().nullable().optional(),
  course: CourseSchema.optional(),
});
export type Enrollment = z.infer<typeof EnrollmentSchema>;

export const CreateCourseLessonInputSchema = z.object({
  title: z.string().trim().min(2, 'Tên bài học tối thiểu 2 ký tự').max(200),
  durationMin: z.coerce.number().int().min(1).max(600).default(15),
  free: z.boolean().default(false),
});
export type CreateCourseLessonInput = z.infer<typeof CreateCourseLessonInputSchema>;

export const CreateCourseSectionInputSchema = z.object({
  title: z.string().trim().min(2, 'Tên chương tối thiểu 2 ký tự').max(200),
  lessons: z
    .array(CreateCourseLessonInputSchema)
    .min(1, 'Mỗi chương cần ít nhất 1 bài học')
    .max(30),
});
export type CreateCourseSectionInput = z.infer<typeof CreateCourseSectionInputSchema>;

export const CreateAdminCourseBodySchema = z.object({
  title: z.string().trim().min(5, 'Tên khoá học tối thiểu 5 ký tự').max(200),
  description: z.string().trim().min(10, 'Mô tả khoá học tối thiểu 10 ký tự').max(4000),
  instructor: z.string().trim().min(2, 'Tên giảng viên tối thiểu 2 ký tự').max(120),
  instructorRole: z.string().trim().min(2).max(120).default('Giảng viên CNTT'),
  category: z.string().trim().min(2, 'Vui lòng chọn danh mục').max(100),
  price: z.coerce.number().int().min(0).max(50_000_000).default(0),
  originalPrice: z.coerce.number().int().min(0).max(50_000_000).optional(),
  hours: z.coerce.number().int().min(0).max(500).optional(),
  labs: z.coerce.number().int().min(0).max(500).default(0),
  level: z.enum(['Cơ bản', 'Trung cấp', 'Nâng cao']).default('Cơ bản'),
  tags: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
  certificate: z.boolean().default(true),
  sections: z
    .array(CreateCourseSectionInputSchema)
    .min(1, 'Khoá học cần ít nhất 1 chương')
    .max(20),
});
export type CreateAdminCourseBody = z.infer<typeof CreateAdminCourseBodySchema>;

// ==========================================
// Request Body Schemas (FE/BE Shared Validation)
// ==========================================

export const CreateCourseBodySchema = z.object({
  title: z.string().trim().min(5, 'Tên khoá học tối thiểu 5 ký tự').max(200),
  description: z.string().trim().min(20, 'Mô tả khoá học tối thiểu 20 ký tự').max(5000),
  category: z.string().trim().min(2, 'Chọn danh mục khoá học').max(100),
  price: z.number().int().min(0, 'Giá không được âm').max(50_000_000),
  originalPrice: z.number().int().min(0).max(50_000_000).optional(),
  level: CourseLevelSchema.default('INTERMEDIATE'),
  hours: z.number().min(0).max(500).default(10),
  labsCount: z.number().int().min(0).max(500).default(0),
  certificate: z.boolean().default(true),
  instructorRole: z.string().trim().max(120).optional(),
  thumbnailUrl: z.string().trim().optional(),
  tags: z.union([z.array(z.string().trim().min(1)), z.string()]).optional(),
});
export type CreateCourseBody = z.infer<typeof CreateCourseBodySchema>;

export const UpdateCourseBodySchema = CreateCourseBodySchema.partial();
export type UpdateCourseBody = z.infer<typeof UpdateCourseBodySchema>;

export const CreateSectionBodySchema = z.object({
  title: z.string().trim().min(3, 'Tên chương tối thiểu 3 ký tự').max(200),
  orderIndex: z.number().int().min(0).optional(),
});
export type CreateSectionBody = z.infer<typeof CreateSectionBodySchema>;

export const UpdateSectionBodySchema = CreateSectionBodySchema.partial();
export type UpdateSectionBody = z.infer<typeof UpdateSectionBodySchema>;

export const CreateLessonBodySchema = z.object({
  title: z.string().trim().min(3, 'Tên bài học tối thiểu 3 ký tự').max(200),
  description: z.string().trim().max(2000).optional(),
  durationMin: z.number().int().min(1, 'Thời lượng tối thiểu 1 phút').max(600).default(15),
  orderIndex: z.number().int().min(0).optional(),
  isFreePreview: z.boolean().default(false),
  videoKey: z.string().trim().optional(),
  videoUrl: z.string().trim().optional(),
  attachmentKey: z.string().trim().optional(),
  contentMarkdown: z.string().max(20000).optional(),
});
export type CreateLessonBody = z.infer<typeof CreateLessonBodySchema>;

export const UpdateLessonBodySchema = CreateLessonBodySchema.partial();
export type UpdateLessonBody = z.infer<typeof UpdateLessonBodySchema>;

export const LessonPresignUploadBodySchema = z.object({
  fileName: z.string().trim().min(1).max(255),
  contentType: z.enum([
    'video/mp4',
    'video/webm',
    'application/pdf',
    'application/zip',
    'application/x-zip-compressed',
  ]),
  fileSize: z
    .number()
    .int()
    .positive()
    .max(500 * 1024 * 1024, 'Dung lượng video/tài liệu tối đa 500MB'),
});
export type LessonPresignUploadBody = z.infer<typeof LessonPresignUploadBodySchema>;

export const UpdateLessonProgressBodySchema = z.object({
  completed: z.boolean().default(true),
});
export type UpdateLessonProgressBody = z.infer<typeof UpdateLessonProgressBodySchema>;

export const CourseRatingBodySchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(2000).optional(),
});
export type CourseRatingBody = z.infer<typeof CourseRatingBodySchema>;

// Backwards-compatible aliases
export const CreateCourseRatingBodySchema = CourseRatingBodySchema;
export type CreateCourseRatingBody = CourseRatingBody;

export const RejectCourseBodySchema = z.object({
  reason: z.string().trim().min(5, 'Lý do từ chối tối thiểu 5 ký tự').max(1000),
});
export type RejectCourseBody = z.infer<typeof RejectCourseBodySchema>;
