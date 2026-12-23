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

export const LessonTypeSchema = z.enum([
  'THEORY',
  'VIDEO',
  'DOCUMENT',
  'SLIDE',
  'QUIZ',
  'CODING',
]);
export type LessonType = z.infer<typeof LessonTypeSchema>;

export const LESSON_TYPE_LABELS: Record<LessonType, string> = {
  THEORY: 'Lý thuyết',
  VIDEO: 'Video bài giảng',
  DOCUMENT: 'Giáo trình / Tài liệu',
  SLIDE: 'Slide bài giảng',
  QUIZ: 'Bài tập trắc nghiệm',
  CODING: 'Thực hành Code',
};

export const CodingModeSchema = z.enum(['ALGORITHM', 'WEB']);
export type CodingMode = z.infer<typeof CodingModeSchema>;

export const LessonAttachmentSchema = z.object({
  id: z.string(),
  title: z.string(),
  fileType: z.string(),
  fileSize: z.number().default(0),
  fileUrl: z.string().nullable().optional(),
  hasStorageKey: z.boolean().default(false),
  orderIndex: z.number().default(0),
});
export type LessonAttachment = z.infer<typeof LessonAttachmentSchema>;

export const LessonQuizQuestionPublicSchema = z.object({
  id: z.string(),
  orderIndex: z.number(),
  prompt: z.string(),
  codeSnippet: z.string().nullable().optional(),
  options: z.array(z.string()),
});
export type LessonQuizQuestionPublic = z.infer<typeof LessonQuizQuestionPublicSchema>;

export const LessonCodingTestCasePublicSchema = z.object({
  id: z.string(),
  input: z.string(),
  expectedOutput: z.string(),
  description: z.string().optional(),
});
export type LessonCodingTestCasePublic = z.infer<typeof LessonCodingTestCasePublicSchema>;

export const LessonCodingExercisePublicSchema = z.object({
  id: z.string(),
  mode: CodingModeSchema,
  problemMarkdown: z.string(),
  allowedLanguages: z.array(z.string()),
  starterCodeByLang: z.record(z.string(), z.string()),
  publicTestCases: z.array(LessonCodingTestCasePublicSchema),
  hiddenTestCount: z.number().default(0),
  hints: z.array(z.string()).default([]),
  timeLimitSec: z.number().default(2),
  memoryLimitKb: z.number().default(262144),
});
export type LessonCodingExercisePublic = z.infer<typeof LessonCodingExercisePublicSchema>;

export const LessonSubmissionSummarySchema = z.object({
  id: z.string(),
  kind: z.enum(['QUIZ', 'CODING']),
  language: z.string().nullable().optional(),
  sourceCode: z.string().nullable().optional(),
  passedTests: z.number(),
  totalTests: z.number(),
  score: z.number(),
  passed: z.boolean(),
  createdAt: z.string(),
});
export type LessonSubmissionSummary = z.infer<typeof LessonSubmissionSummarySchema>;

export const LessonFileMetaSchema = z.object({
  fileKey: z.string().trim().min(1).nullable().optional(),
  fileUrl: z.string().trim().min(1).nullable().optional(),
  fileName: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().max(150).nullable().optional(),
  fileSize: z.coerce
    .number()
    .int()
    .nonnegative()
    .max(500 * 1024 * 1024)
    .default(0),
  attachmentId: z.string().trim().optional(),
});
export type LessonFileMeta = z.infer<typeof LessonFileMetaSchema>;

export const AdminLessonFilePresignBodySchema = z.object({
  fileName: z.string().trim().min(1, 'Tên file không được để trống').max(255),
  contentType: z.string().trim().min(1).max(150),
  fileSize: z
    .number()
    .int()
    .positive('Dung lượng file không hợp lệ')
    .max(500 * 1024 * 1024, 'Dung lượng file tối đa là 500MB'),
  courseId: z.string().trim().min(1).optional(),
});
export type AdminLessonFilePresignBody = z.infer<typeof AdminLessonFilePresignBodySchema>;

export const CurriculumItemTypeSchema = z.enum(['theory', 'practice']);
export type CurriculumItemType = z.infer<typeof CurriculumItemTypeSchema>;

export const LessonSchema = z.object({
  id: z.string(),
  sectionId: z.string().optional(),
  title: z.string(),
  description: z.string().nullable().optional(),
  contentMarkdown: z.string().nullable().optional(),
  lessonType: LessonTypeSchema.optional(),
  type: CurriculumItemTypeSchema.optional(),
  durationMin: z.number(),
  orderIndex: z.number().optional(),
  free: z.boolean().default(false),
  isFreePreview: z.boolean().optional(),
  done: z.boolean().default(false),
  hasVideo: z.boolean().optional(),
  hasAttachment: z.boolean().optional(),
  hasSlide: z.boolean().optional(),
  file: LessonFileMetaSchema.nullable().optional(),
});
export type Lesson = z.infer<typeof LessonSchema>;

export const LessonDetailSchema = LessonSchema.extend({
  courseId: z.string(),
  contentMarkdown: z.string().nullable().optional(),
  videoUrl: z.string().nullable().optional(),
  attachmentUrl: z.string().nullable().optional(),
  slideUrl: z.string().nullable().optional(),
  presignedExpiresIn: z.number().nullable().optional(),
  attachments: z.array(LessonAttachmentSchema).optional(),
  quizQuestions: z.array(LessonQuizQuestionPublicSchema).optional(),
  codingExercise: LessonCodingExercisePublicSchema.nullable().optional(),
  lastSubmission: LessonSubmissionSummarySchema.nullable().optional(),
});
export type LessonDetail = z.infer<typeof LessonDetailSchema>;

export const SubmitLessonQuizBodySchema = z.object({
  answers: z.record(z.string(), z.number().int().min(0)),
});
export type SubmitLessonQuizBody = z.infer<typeof SubmitLessonQuizBodySchema>;

export const LessonQuizItemResultSchema = z.object({
  questionId: z.string(),
  selectedIndex: z.number().int().nullable(),
  correctIndex: z.number().int(),
  isCorrect: z.boolean(),
  explanation: z.string().nullable().optional(),
});
export type LessonQuizItemResult = z.infer<typeof LessonQuizItemResultSchema>;

export const SubmitLessonQuizResponseSchema = z.object({
  submissionId: z.string(),
  score: z.number(),
  correctCount: z.number(),
  totalQuestions: z.number(),
  passed: z.boolean(),
  lessonCompleted: z.boolean(),
  results: z.array(LessonQuizItemResultSchema),
});
export type SubmitLessonQuizResponse = z.infer<typeof SubmitLessonQuizResponseSchema>;

export const RunLessonCodeBodySchema = z.object({
  language: z.string().trim().min(1).max(30),
  sourceCode: z.string().min(1, 'Mã nguồn không được để trống').max(65536),
  customStdin: z.string().max(16384).optional(),
});
export type RunLessonCodeBody = z.infer<typeof RunLessonCodeBodySchema>;

export const SubmitLessonCodeBodySchema = z.object({
  language: z.string().trim().min(1).max(30),
  sourceCode: z.string().min(1, 'Mã nguồn không được để trống').max(65536),
  webFiles: z
    .object({
      html: z.string().max(65536).optional(),
      css: z.string().max(65536).optional(),
      js: z.string().max(65536).optional(),
    })
    .optional(),
});
export type SubmitLessonCodeBody = z.infer<typeof SubmitLessonCodeBodySchema>;

export const LessonCodeTestResultSchema = z.object({
  testId: z.string(),
  index: z.number(),
  isHidden: z.boolean(),
  description: z.string().optional(),
  input: z.string().optional(),
  expectedOutput: z.string().optional(),
  actualOutput: z.string().optional(),
  stderr: z.string().optional(),
  compileOutput: z.string().optional(),
  status: z.string(),
  passed: z.boolean(),
  timeMs: z.number().default(0),
  memoryKb: z.number().default(0),
});
export type LessonCodeTestResult = z.infer<typeof LessonCodeTestResultSchema>;

export const LessonCodeExecutionResponseSchema = z.object({
  submissionId: z.string().optional(),
  mode: CodingModeSchema,
  passedTests: z.number(),
  totalTests: z.number(),
  score: z.number(),
  passed: z.boolean(),
  lessonCompleted: z.boolean().optional(),
  results: z.array(LessonCodeTestResultSchema),
});
export type LessonCodeExecutionResponse = z.infer<typeof LessonCodeExecutionResponseSchema>;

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
  id: z.string().trim().min(1).optional(),
  title: z.string().trim().min(2, 'Tên bài học tối thiểu 2 ký tự').max(200),
  type: CurriculumItemTypeSchema.default('theory'),
  contentMarkdown: z.string().max(20000).nullable().optional(),
  durationMin: z.coerce.number().int().min(1).max(600).default(15),
  free: z.boolean().default(false),
  file: LessonFileMetaSchema.nullable().optional(),
});
export type CreateCourseLessonInput = z.infer<typeof CreateCourseLessonInputSchema>;

export const CreateCourseSectionInputSchema = z.object({
  id: z.string().trim().min(1).optional(),
  title: z.string().trim().min(2, 'Tên chương tối thiểu 2 ký tự').max(200),
  type: CurriculumItemTypeSchema.default('theory'),
  lessons: z
    .array(CreateCourseLessonInputSchema)
    .min(1, 'Mỗi chương cần ít nhất 1 bài học')
    .max(30),
});
export type CreateCourseSectionInput = z.infer<typeof CreateCourseSectionInputSchema>;

export const CreateAdminCourseBodySchema = z.object({
  title: z.string().trim().min(1, 'Vui lòng nhập tên khoá học').max(200),
  description: z.string().trim().optional().default(''),
  thumbnailUrl: z.string().trim().nullable().optional(),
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

export const UpdateAdminCourseBodySchema = CreateAdminCourseBodySchema;
export type UpdateAdminCourseBody = z.infer<typeof UpdateAdminCourseBodySchema>;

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
