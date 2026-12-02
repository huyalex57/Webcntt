import { z } from 'zod';

export const LessonSchema = z.object({
  id: z.string(),
  title: z.string(),
  durationMin: z.number(),
  free: z.boolean().default(false),
  done: z.boolean().default(false),
});
export type Lesson = z.infer<typeof LessonSchema>;

export const SectionSchema = z.object({
  id: z.string(),
  title: z.string(),
  lessons: z.array(LessonSchema),
});
export type Section = z.infer<typeof SectionSchema>;

export const CourseSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  instructor: z.string(),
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
  level: z.enum(['Cơ bản', 'Trung cấp', 'Nâng cao']),
  tags: z.array(z.string()),
  sections: z.array(SectionSchema),
  certificate: z.boolean().default(true),
});
export type Course = z.infer<typeof CourseSchema>;

export const EnrollmentSchema = z.object({
  courseId: z.string(),
  progress: z.number().min(0).max(100),
  completedLessons: z.number(),
  totalLessons: z.number(),
  certificateIssued: z.boolean().default(false),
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

export const CreateCourseBodySchema = z.object({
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
export type CreateCourseBody = z.infer<typeof CreateCourseBodySchema>;
