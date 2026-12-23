import crypto from 'node:crypto';
import { CourseLevel, CourseStatus, LessonType, Prisma, Role } from '@prisma/client';
import {
  COURSE_LEVEL_LABELS,
  type AdminLessonFilePresignBody,
  type ApiResponseMeta,
  type Certificate,
  type Course,
  type CourseRatingBody,
  type CourseReviewItem,
  type CreateAdminCourseBody,
  type CreateCourseBody,
  type CreateLessonBody,
  type CreateSectionBody,
  type Enrollment,
  type LessonFileMeta,
  type LessonPresignUploadBody,
  type UpdateAdminCourseBody,
  type UpdateCourseBody,
  type UpdateLessonBody,
  type UpdateSectionBody,
} from '@devstudy/shared';
import { prisma } from '../../config/prisma.js';
import { redis } from '../../config/redis.js';
import {
  LESSON_FILE_MIME_BY_EXT,
  createPresignedAdminLessonFileUploadUrl,
  createPresignedCourseAssetUploadUrl,
  createPresignedDownloadUrl,
} from '../../config/s3.js';

export const POPULAR_COURSES_CACHE_KEY = 'courses:popular:v1';
const POPULAR_COURSES_CACHE_TTL_SEC = 120;

type CourseWithRelations = Prisma.CourseGetPayload<{
  include: {
    instructor: { select: { id: true; displayName: true; role: true } };
    sections: {
      include: {
        lessons: {
          include: {
            attachments: true;
          };
        };
      };
    };
  };
}>;

export interface ListCoursesQuery {
  q?: string;
  category?: string;
  level?: string;
  sort?: string;
  cursor?: string;
  page?: number;
  limit?: number;
  viewer?: { userId: string; role: Role };
}

export async function invalidateCoursesCache(): Promise<void> {
  try {
    await redis.del(POPULAR_COURSES_CACHE_KEY);
  } catch {
    // Fail open if Redis is temporarily unavailable
  }
}

function slugifyCourse(title: string): string {
  const base = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, (m) => (m === 'đ' ? 'd' : 'D'))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base || 'course'}-${suffix}`;
}

function generateCertificateCode(): string {
  const year = new Date().getFullYear();
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `CERT-${year}-${rand}`;
}

function normalizeTags(tags?: string[] | string): string[] {
  if (!tags) return [];
  if (Array.isArray(tags)) {
    return Array.from(new Set(tags.map((t) => t.trim()).filter(Boolean)));
  }
  return Array.from(
    new Set(
      tags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
    )
  );
}

function validateCourseAssetKeyPrefix(courseId: string, key?: string | null) {
  if (!key) return;
  const trimmed = key.trim();
  if (!trimmed) return;
  if (
    trimmed.includes('..') ||
    trimmed.includes('\\') ||
    !trimmed.startsWith(`courses/${courseId}/`)
  ) {
    throw {
      status: 403,
      code: 'FORBIDDEN_FILE_KEY',
      message: 'Đường dẫn tệp bài giảng (fileKey) không hợp lệ hoặc không thuộc khoá học này',
    };
  }
}

function extractExt(nameOrKey: string): string {
  const base = nameOrKey.split('/').pop() || nameOrKey;
  return base.includes('.') ? base.split('.').pop()!.toLowerCase() : '';
}

function mapLessonFile(
  l: CourseWithRelations['sections'][number]['lessons'][number]
): LessonFileMeta | null {
  const primary = l.attachments && l.attachments.length > 0
    ? [...l.attachments].sort((a, b) => a.orderIndex - b.orderIndex)[0]
    : null;

  if (primary && (primary.fileKey || primary.fileUrl)) {
    const ext = extractExt(primary.title || primary.fileKey || primary.fileUrl || '');
    return {
      fileKey: primary.fileKey,
      fileUrl: primary.fileUrl,
      fileName: primary.title,
      mimeType: LESSON_FILE_MIME_BY_EXT[ext] || primary.fileType || undefined,
      fileSize: primary.fileSize ?? 0,
      attachmentId: primary.id,
    };
  }

  if (l.videoKey || l.videoUrl) {
    const ref = l.videoKey || l.videoUrl || '';
    const fileName = ref.split('/').pop() || `${l.title}.mp4`;
    const ext = extractExt(fileName);
    return {
      fileKey: l.videoKey,
      fileUrl: l.videoUrl,
      fileName,
      mimeType: LESSON_FILE_MIME_BY_EXT[ext] || 'video/mp4',
      fileSize: 0,
    };
  }

  if (l.slideKey || l.slideUrl) {
    const ref = l.slideKey || l.slideUrl || '';
    const fileName = ref.split('/').pop() || `${l.title}.pdf`;
    const ext = extractExt(fileName);
    return {
      fileKey: l.slideKey,
      fileUrl: l.slideUrl,
      fileName,
      mimeType: LESSON_FILE_MIME_BY_EXT[ext] || 'application/pdf',
      fileSize: 0,
    };
  }

  if (l.attachmentKey) {
    const fileName = l.attachmentKey.split('/').pop() || l.title;
    const ext = extractExt(fileName);
    return {
      fileKey: l.attachmentKey,
      fileUrl: null,
      fileName,
      mimeType: LESSON_FILE_MIME_BY_EXT[ext] || undefined,
      fileSize: 0,
    };
  }

  return null;
}

function validateAdminLessonFileKey(fileKey?: string | null) {
  if (!fileKey) return;
  const trimmed = fileKey.trim();
  if (!trimmed) return;
  if (
    trimmed.includes('..') ||
    trimmed.includes('\\') ||
    !trimmed.startsWith('courses/')
  ) {
    throw {
      status: 403,
      code: 'FORBIDDEN_FILE_KEY',
      message: 'Đường dẫn tệp bài học (fileKey) không hợp lệ',
    };
  }
}

function buildLessonFileWriteData(
  file: LessonFileMeta,
  existingLessonType?: LessonType,
  explicitType?: 'theory' | 'practice'
) {
  validateAdminLessonFileKey(file.fileKey);
  const ext = extractExt(file.fileName || file.fileKey || file.fileUrl || '');
  const isVideo = ext === 'mp4' || ext === 'webm' || Boolean(file.mimeType?.startsWith('video/'));
  const isSlide = ext === 'pptx';
  const isCodeLab = ext === 'zip' || ext === 'py' || ext === 'sql' || ext === 'ts';

  const fileKey = file.fileKey?.trim() || null;
  const fileUrl = file.fileUrl?.trim() || null;
  const fileType = (ext || 'FILE').toUpperCase().slice(0, 16);

  const nextLessonType: LessonType =
    explicitType === 'practice'
      ? LessonType.CODING
      : isVideo
        ? LessonType.VIDEO
        : isSlide
          ? LessonType.SLIDE
          : explicitType === 'theory'
            ? LessonType.DOCUMENT
            : existingLessonType && existingLessonType !== LessonType.THEORY
              ? existingLessonType
              : isCodeLab
                ? LessonType.CODING
                : LessonType.DOCUMENT;

  return {
    lessonColumns: {
      lessonType: nextLessonType,
      videoKey: isVideo ? fileKey : null,
      videoUrl: isVideo ? fileUrl : null,
      slideKey: isSlide ? fileKey : null,
      slideUrl: isSlide ? fileUrl : null,
      attachmentKey: !isVideo && !isSlide ? fileKey : null,
    },
    attachment: {
      title: file.fileName.trim().slice(0, 255),
      fileKey,
      fileUrl,
      fileType,
      fileSize: Math.max(0, Math.round(file.fileSize || 0)),
      orderIndex: 0,
    },
  };
}

export async function presignAdminLessonFile(
  userId: string,
  body: AdminLessonFilePresignBody
) {
  return createPresignedAdminLessonFileUploadUrl({
    fileName: body.fileName,
    contentType: body.contentType,
    fileSize: body.fileSize,
    courseId: body.courseId,
    userId,
  });
}

export async function getAdminLessonFileDownloadUrl(
  fileKey: string,
  fileName?: string,
  inline = false
) {
  const trimmed = fileKey.trim();
  if (!trimmed) {
    throw {
      status: 400,
      code: 'MISSING_FILE_KEY',
      message: 'Thiếu tham số fileKey',
    };
  }
  validateAdminLessonFileKey(trimmed);
  return createPresignedDownloadUrl(trimmed, fileName, 300, inline);
}

export function mapCourse(
  c: CourseWithRelations,
  options?: {
    completedLessonIds?: Set<string>;
    isEnrolled?: boolean;
  }
): Course {
  const sortedSections = [...c.sections]
    .sort((a, b) => a.orderIndex - b.orderIndex)
    .map((s) => ({
      id: s.id,
      courseId: s.courseId,
      title: s.title,
      orderIndex: s.orderIndex,
      lessons: [...s.lessons]
        .sort((a, b) => a.orderIndex - b.orderIndex)
        .map((l) => ({
          id: l.id,
          sectionId: l.sectionId,
          title: l.title,
          description: l.description,
          contentMarkdown: l.contentMarkdown ?? null,
          lessonType: l.lessonType,
          type: (l.lessonType === LessonType.CODING ? 'practice' : 'theory') as 'theory' | 'practice',
          durationMin: l.durationMin,
          orderIndex: l.orderIndex,
          free: l.isFreePreview,
          isFreePreview: l.isFreePreview,
          done: options?.completedLessonIds?.has(l.id) ?? false,
          hasVideo: Boolean(l.videoKey || l.videoUrl),
          hasAttachment: Boolean(l.attachmentKey || (l.attachments && l.attachments.length > 0)),
          hasSlide: Boolean(l.slideKey || l.slideUrl),
          file: mapLessonFile(l),
        })),
    }));

  const lessonsCount = sortedSections.reduce((sum, s) => sum + s.lessons.length, 0);

  return {
    id: c.id,
    slug: c.slug,
    title: c.title,
    description: c.description,
    instructor: c.instructorName || c.instructor.displayName,
    instructorId: c.instructorId,
    instructorRole: c.instructorRole,
    category: c.category,
    price: c.price,
    originalPrice: c.originalPrice > c.price ? c.originalPrice : c.price,
    rating: Number(c.rating.toFixed(2)),
    ratingCount: c.ratingCount,
    students: c.studentsCount,
    hours: c.hours,
    lessonsCount,
    labs: c.labsCount,
    level: (COURSE_LEVEL_LABELS[c.level] || 'Trung cấp') as Course['level'],
    levelCode: c.level,
    status: c.status,
    rejectionReason: c.rejectionReason,
    thumbnailUrl: c.thumbnailUrl,
    tags: c.tags,
    sections: sortedSections,
    certificate: c.certificate,
    isEnrolled: options?.isEnrolled ?? false,
    createdAt: c.createdAt.toISOString(),
  };
}

const COURSE_INCLUDE = {
  instructor: { select: { id: true, displayName: true, role: true } },
  sections: {
    orderBy: { orderIndex: 'asc' as const },
    include: {
      lessons: {
        orderBy: { orderIndex: 'asc' as const },
        include: {
          attachments: {
            orderBy: { orderIndex: 'asc' as const },
          },
        },
      },
    },
  },
};

// ==========================================
// Public & Student Course Services
// ==========================================

export async function listCourses(
  query: ListCoursesQuery
): Promise<{ items: Course[]; meta: ApiResponseMeta }> {
  const limit = Math.min(Math.max(query.limit ?? 20, 1), 50);
  const page = Math.max(query.page ?? 1, 1);
  const q = query.q?.trim();
  const category =
    query.category && query.category.trim() && query.category !== 'Tất cả'
      ? query.category.trim()
      : undefined;
  const level =
    query.level && ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'].includes(query.level)
      ? (query.level as CourseLevel)
      : undefined;
  const sort = query.sort || 'popular';

  const isDefaultPopularQuery =
    !q &&
    !category &&
    !level &&
    !query.cursor &&
    page === 1 &&
    (sort === 'popular' || sort === 'students' || sort === 'rating');

  if (isDefaultPopularQuery && sort === 'popular') {
    try {
      const cached = await redis.get(POPULAR_COURSES_CACHE_KEY);
      if (cached) {
        const allCached = JSON.parse(cached) as Course[];
        let enrolledSet = new Set<string>();
        if (query.viewer && allCached.length > 0) {
          const enrollments = await prisma.enrollment.findMany({
            where: {
              userId: query.viewer.userId,
              courseId: { in: allCached.map((c) => c.id) },
            },
            select: { courseId: true },
          });
          enrolledSet = new Set(enrollments.map((e) => e.courseId));
        }
        const hydrated = allCached.map((c) => ({
          ...c,
          isEnrolled: enrolledSet.has(c.id),
        }));
        const hasNext = hydrated.length > limit;
        const sliced = hydrated.slice(0, limit);
        return {
          items: sliced,
          meta: {
            page: 1,
            limit,
            total: hydrated.length,
            hasNext,
            cursor: hasNext && sliced.length > 0 ? sliced[sliced.length - 1].id : undefined,
          },
        };
      }
    } catch {
      // Fallback to PostgreSQL
    }
  }

  const where: Prisma.CourseWhereInput = {
    status: CourseStatus.PUBLISHED,
  };

  if (category) {
    where.category = category;
  }
  if (level) {
    where.level = level;
  }
  if (q) {
    where.OR = [
      { title: { contains: q, mode: 'insensitive' } },
      { description: { contains: q, mode: 'insensitive' } },
      { category: { contains: q, mode: 'insensitive' } },
      { tags: { has: q } },
    ];
  }

  let orderBy: Prisma.CourseOrderByWithRelationInput[] = [
    { studentsCount: 'desc' },
    { rating: 'desc' },
    { id: 'desc' },
  ];
  if (sort === 'rating') {
    orderBy = [{ rating: 'desc' }, { studentsCount: 'desc' }, { id: 'desc' }];
  } else if (sort === 'price-asc') {
    orderBy = [{ price: 'asc' }, { rating: 'desc' }, { id: 'desc' }];
  } else if (sort === 'newest') {
    orderBy = [{ createdAt: 'desc' }, { id: 'desc' }];
  }

  // Populate popular cache when applicable
  if (isDefaultPopularQuery && sort === 'popular') {
    const allPopularRows = await prisma.course.findMany({
      where,
      include: COURSE_INCLUDE,
      orderBy,
      take: 50,
    });
    const baseMapped = allPopularRows.map((c) => mapCourse(c, { isEnrolled: false }));
    try {
      await redis.set(
        POPULAR_COURSES_CACHE_KEY,
        JSON.stringify(baseMapped),
        'EX',
        POPULAR_COURSES_CACHE_TTL_SEC
      );
    } catch {
      // Ignore cache write errors
    }

    let enrolledSet = new Set<string>();
    if (query.viewer && baseMapped.length > 0) {
      const enrollments = await prisma.enrollment.findMany({
        where: {
          userId: query.viewer.userId,
          courseId: { in: baseMapped.map((c) => c.id) },
        },
        select: { courseId: true },
      });
      enrolledSet = new Set(enrollments.map((e) => e.courseId));
    }

    const hydrated = baseMapped.map((c) => ({
      ...c,
      isEnrolled: enrolledSet.has(c.id),
    }));
    const hasNext = hydrated.length > limit;
    const sliced = hydrated.slice(0, limit);
    return {
      items: sliced,
      meta: {
        page: 1,
        limit,
        total: hydrated.length,
        hasNext,
        cursor: hasNext && sliced.length > 0 ? sliced[sliced.length - 1].id : undefined,
      },
    };
  }

  const total = await prisma.course.count({ where });

  const findArgs: Prisma.CourseFindManyArgs = {
    where,
    include: COURSE_INCLUDE,
    orderBy,
    take: limit + 1,
  };

  if (query.cursor) {
    findArgs.cursor = { id: query.cursor };
    findArgs.skip = 1;
  } else if (page > 1) {
    findArgs.skip = (page - 1) * limit;
  }

  const rows = (await prisma.course.findMany(findArgs)) as CourseWithRelations[];
  const hasNext = rows.length > limit;
  const sliced = hasNext ? rows.slice(0, limit) : rows;
  const nextCursor = hasNext && sliced.length > 0 ? sliced[sliced.length - 1].id : undefined;

  let enrolledSet = new Set<string>();
  if (query.viewer && sliced.length > 0) {
    const enrollments = await prisma.enrollment.findMany({
      where: {
        userId: query.viewer.userId,
        courseId: { in: sliced.map((r) => r.id) },
      },
      select: { courseId: true },
    });
    enrolledSet = new Set(enrollments.map((e) => e.courseId));
  }

  return {
    items: sliced.map((c) => mapCourse(c, { isEnrolled: enrolledSet.has(c.id) })),
    meta: {
      page,
      limit,
      total,
      cursor: nextCursor,
      hasNext,
    },
  };
}

export async function getCourseById(
  idOrSlug: string,
  viewer?: { userId: string; role: Role }
) {
  const course = await prisma.course.findFirst({
    where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] },
    include: COURSE_INCLUDE,
  });

  if (!course) {
    throw { status: 404, code: 'COURSE_NOT_FOUND', message: 'Không tìm thấy khoá học' };
  }

  const isPrivileged = Boolean(
    viewer &&
      (viewer.role === Role.ADMIN ||
        viewer.role === Role.MODERATOR ||
        viewer.userId === course.instructorId)
  );

  if (course.status !== CourseStatus.PUBLISHED && !isPrivileged) {
    throw {
      status: 404,
      code: 'COURSE_NOT_FOUND',
      message: 'Khoá học không tồn tại hoặc chưa được xuất bản',
    };
  }

  let isEnrolled = false;
  let completedLessonIds = new Set<string>();
  let enrollmentSummary: Omit<Enrollment, 'course'> | null = null;

  if (viewer) {
    const [enrollment, progresses, cert] = await Promise.all([
      prisma.enrollment.findUnique({
        where: { userId_courseId: { userId: viewer.userId, courseId: course.id } },
      }),
      prisma.lessonProgress.findMany({
        where: { userId: viewer.userId, courseId: course.id },
        select: { lessonId: true },
      }),
      prisma.certificate.findUnique({
        where: { userId_courseId: { userId: viewer.userId, courseId: course.id } },
        select: { code: true },
      }),
    ]);

    isEnrolled = Boolean(enrollment);
    completedLessonIds = new Set(progresses.map((p) => p.lessonId));

    if (enrollment) {
      enrollmentSummary = {
        id: enrollment.id,
        courseId: enrollment.courseId,
        orderId: enrollment.orderId,
        progress: enrollment.progress,
        completedLessons: enrollment.completedLessons,
        totalLessons: enrollment.totalLessons,
        completedLessonIds: Array.from(completedLessonIds),
        certificateIssued: enrollment.certificateIssued || Boolean(cert),
        certificateCode: cert?.code ?? null,
        enrolledAt: enrollment.enrolledAt.toISOString(),
        completedAt: enrollment.completedAt?.toISOString() ?? null,
      };
    }
  }

  const mapped = mapCourse(course, { isEnrolled, completedLessonIds });
  return {
    ...mapped,
    enrollment: enrollmentSummary,
  };
}

export async function getLessonAccess(
  courseId: string,
  lessonId: string,
  viewerUserId?: string,
  isEnrolled = false
) {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    include: {
      section: { select: { courseId: true } },
      attachments: { orderBy: { orderIndex: 'asc' } },
      quizQuestions: { orderBy: { orderIndex: 'asc' } },
      codingExercise: true,
    },
  });

  if (!lesson || lesson.section.courseId !== courseId) {
    throw { status: 404, code: 'LESSON_NOT_FOUND', message: 'Không tìm thấy bài học' };
  }

  let videoUrl: string | null = lesson.videoUrl;
  let attachmentUrl: string | null = null;
  let slideUrl: string | null = lesson.slideUrl;
  let presignedExpiresIn: number | null = null;

  if (lesson.videoKey) {
    // Stream inline without attachment Content-Disposition, valid for 15 minutes
    const signed = await createPresignedDownloadUrl(lesson.videoKey, undefined, 900);
    videoUrl = signed.downloadUrl;
    presignedExpiresIn = signed.expiresIn;
  }

  if (lesson.attachmentKey) {
    const ext = lesson.attachmentKey.split('.').pop() || 'pdf';
    const signedAttachment = await createPresignedDownloadUrl(
      lesson.attachmentKey,
      `${lesson.title.slice(0, 50)}.${ext}`,
      900
    );
    attachmentUrl = signedAttachment.downloadUrl;
    presignedExpiresIn = presignedExpiresIn ?? signedAttachment.expiresIn;
  }

  if (lesson.slideKey) {
    const signedSlide = await createPresignedDownloadUrl(lesson.slideKey, undefined, 900);
    slideUrl = signedSlide.downloadUrl;
    presignedExpiresIn = presignedExpiresIn ?? signedSlide.expiresIn;
  }

  let done = false;
  let lastSubmission = null;
  if (viewerUserId) {
    const [prog, sub] = await Promise.all([
      prisma.lessonProgress.findUnique({
        where: { userId_lessonId: { userId: viewerUserId, lessonId } },
        select: { id: true },
      }),
      prisma.lessonSubmission.findFirst({
        where: { userId: viewerUserId, lessonId },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    done = Boolean(prog);
    if (sub) {
      lastSubmission = {
        id: sub.id,
        kind: sub.kind,
        language: sub.language,
        sourceCode: sub.sourceCode,
        passedTests: sub.passedTests,
        totalTests: sub.totalTests,
        score: sub.score,
        passed: sub.passed,
        createdAt: sub.createdAt.toISOString(),
      };
    }
  }

  // Strip correctIndex from quizQuestions before returning to client
  const quizQuestions = lesson.quizQuestions.map((q) => ({
    id: q.id,
    orderIndex: q.orderIndex,
    prompt: q.prompt,
    codeSnippet: q.codeSnippet,
    options: Array.isArray(q.options) ? (q.options as string[]) : [],
  }));

  // Strip hidden test cases from codingExercise before returning to client
  let codingExercise = null;
  if (lesson.codingExercise) {
    const rawCases = Array.isArray(lesson.codingExercise.testCases)
      ? (lesson.codingExercise.testCases as any[])
      : [];
    const publicTestCases = rawCases
      .filter((tc) => !tc?.isHidden)
      .map((tc, idx) => ({
        id: typeof tc?.id === 'string' ? tc.id : `tc-${idx + 1}`,
        input: typeof tc?.input === 'string' ? tc.input : '',
        expectedOutput: typeof tc?.expectedOutput === 'string' ? tc.expectedOutput : '',
        description: typeof tc?.description === 'string' ? tc.description : undefined,
      }));
    const hiddenTestCount = rawCases.filter((tc) => Boolean(tc?.isHidden)).length;

    codingExercise = {
      id: lesson.codingExercise.id,
      mode: lesson.codingExercise.mode,
      problemMarkdown: lesson.codingExercise.problemMarkdown,
      allowedLanguages: lesson.codingExercise.allowedLanguages,
      starterCodeByLang:
        (lesson.codingExercise.starterCodeByLang as Record<string, string>) || {},
      publicTestCases,
      hiddenTestCount,
      hints: lesson.codingExercise.hints,
      timeLimitSec: lesson.codingExercise.timeLimitSec,
      memoryLimitKb: lesson.codingExercise.memoryLimitKb,
    };
  }

  const attachments = lesson.attachments.map((att) => ({
    id: att.id,
    title: att.title,
    fileType: att.fileType,
    fileSize: att.fileSize,
    fileUrl: att.fileUrl,
    hasStorageKey: Boolean(att.fileKey),
    orderIndex: att.orderIndex,
  }));

  return {
    id: lesson.id,
    sectionId: lesson.sectionId,
    courseId,
    title: lesson.title,
    description: lesson.description,
    lessonType: lesson.lessonType,
    durationMin: lesson.durationMin,
    orderIndex: lesson.orderIndex,
    free: lesson.isFreePreview,
    isFreePreview: lesson.isFreePreview,
    done,
    isEnrolled,
    hasVideo: Boolean(lesson.videoKey || lesson.videoUrl),
    hasAttachment: Boolean(lesson.attachmentKey || attachments.length > 0),
    hasSlide: Boolean(lesson.slideKey || lesson.slideUrl),
    contentMarkdown: lesson.contentMarkdown,
    videoUrl,
    attachmentUrl,
    slideUrl,
    presignedExpiresIn,
    attachments,
    quizQuestions,
    codingExercise,
    lastSubmission,
  };
}

export async function completeLesson(
  userId: string,
  userRole: Role,
  courseIdOrSlug: string,
  lessonId: string,
  completed = true
): Promise<{ enrollment: Enrollment; certificate: Certificate | null }> {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    include: {
      section: {
        include: {
          course: {
            select: {
              id: true,
              slug: true,
              title: true,
              certificate: true,
              instructorId: true,
              instructorName: true,
              instructor: { select: { displayName: true } },
            },
          },
        },
      },
    },
  });

  const course = lesson?.section.course;
  if (!lesson || !course || (course.id !== courseIdOrSlug && course.slug !== courseIdOrSlug)) {
    throw { status: 404, code: 'LESSON_NOT_FOUND', message: 'Không tìm thấy bài học' };
  }

  const courseId = course.id;
  const isOwnerOrAdmin = course.instructorId === userId || userRole === Role.ADMIN;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { displayName: true },
  });

  const result = await prisma.$transaction(async (tx) => {
    let enrollment = await tx.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId } },
    });

    if (!enrollment) {
      if (!isOwnerOrAdmin) {
        throw {
          status: 403,
          code: 'ENROLLMENT_REQUIRED',
          message: 'Bạn cần đăng ký khoá học để lưu tiến độ học tập',
        };
      }
      // Approved decision A2: auto-provision internal Enrollment for course owner / ADMIN
      const initialTotal = await tx.lesson.count({ where: { section: { courseId } } });
      enrollment = await tx.enrollment.create({
        data: {
          userId,
          courseId,
          progress: 0,
          completedLessons: 0,
          totalLessons: initialTotal,
          certificateIssued: false,
        },
      });
    }

    if (completed) {
      await tx.lessonProgress.upsert({
        where: { enrollmentId_lessonId: { enrollmentId: enrollment.id, lessonId } },
        update: {},
        create: { enrollmentId: enrollment.id, userId, courseId, lessonId },
      });
    } else {
      await tx.lessonProgress.deleteMany({
        where: { enrollmentId: enrollment.id, lessonId },
      });
    }

    const [totalLessons, completedRows] = await Promise.all([
      tx.lesson.count({ where: { section: { courseId } } }),
      tx.lessonProgress.findMany({
        where: { enrollmentId: enrollment.id },
        select: { lessonId: true },
      }),
    ]);

    const completedLessons = completedRows.length;
    const progress =
      totalLessons > 0 ? Math.min(100, Math.round((completedLessons / totalLessons) * 100)) : 0;

    let issuedCert: Certificate | null = null;
    let certificateIssued = enrollment.certificateIssued;

    const existingCert = await tx.certificate.findUnique({
      where: { userId_courseId: { userId, courseId } },
    });

    if (existingCert) {
      certificateIssued = true;
      issuedCert = {
        id: existingCert.id,
        code: existingCert.code,
        userId: existingCert.userId,
        courseId: existingCert.courseId,
        recipientName: existingCert.recipientName,
        courseTitle: existingCert.courseTitle,
        instructorName: existingCert.instructorName,
        issuedAt: existingCert.issuedAt.toISOString(),
      };
    } else if (progress === 100 && totalLessons > 0 && course.certificate) {
      const createdCert = await tx.certificate.create({
        data: {
          code: generateCertificateCode(),
          userId,
          courseId,
          recipientName: user?.displayName || 'Học viên',
          courseTitle: course.title,
          instructorName: course.instructorName || course.instructor.displayName,
        },
      });
      certificateIssued = true;
      issuedCert = {
        id: createdCert.id,
        code: createdCert.code,
        userId: createdCert.userId,
        courseId: createdCert.courseId,
        recipientName: createdCert.recipientName,
        courseTitle: createdCert.courseTitle,
        instructorName: createdCert.instructorName,
        issuedAt: createdCert.issuedAt.toISOString(),
      };
    }

    const updatedEnrollment = await tx.enrollment.update({
      where: { id: enrollment.id },
      data: {
        progress,
        completedLessons,
        totalLessons,
        certificateIssued,
        completedAt:
          progress === 100 ? enrollment.completedAt ?? new Date() : enrollment.completedAt,
      },
    });

    return {
      enrollment: {
        id: updatedEnrollment.id,
        courseId: updatedEnrollment.courseId,
        orderId: updatedEnrollment.orderId,
        progress: updatedEnrollment.progress,
        completedLessons: updatedEnrollment.completedLessons,
        totalLessons: updatedEnrollment.totalLessons,
        completedLessonIds: completedRows.map((r) => r.lessonId),
        certificateIssued: updatedEnrollment.certificateIssued,
        certificateCode: issuedCert?.code ?? null,
        enrolledAt: updatedEnrollment.enrolledAt.toISOString(),
        completedAt: updatedEnrollment.completedAt?.toISOString() ?? null,
      },
      certificate: issuedCert,
    };
  });

  return result;
}

export async function listMyEnrollments(userId: string): Promise<Enrollment[]> {
  const [enrollments, progresses, certificates] = await Promise.all([
    prisma.enrollment.findMany({
      where: { userId },
      orderBy: { enrolledAt: 'desc' },
      include: {
        course: { include: COURSE_INCLUDE },
      },
    }),
    prisma.lessonProgress.findMany({
      where: { userId },
      select: { courseId: true, lessonId: true },
    }),
    prisma.certificate.findMany({
      where: { userId },
      select: { courseId: true, code: true },
    }),
  ]);

  const progressByCourse = new Map<string, Set<string>>();
  for (const p of progresses) {
    if (!progressByCourse.has(p.courseId)) {
      progressByCourse.set(p.courseId, new Set());
    }
    progressByCourse.get(p.courseId)!.add(p.lessonId);
  }

  const certByCourse = new Map(certificates.map((c) => [c.courseId, c.code]));

  return enrollments.map((e) => {
    const completedSet = progressByCourse.get(e.courseId) ?? new Set<string>();
    const mappedCourse = mapCourse(e.course, {
      completedLessonIds: completedSet,
      isEnrolled: true,
    });
    const actualTotal = mappedCourse.lessonsCount;
    const actualCompleted = completedSet.size;
    const computedProgress =
      actualTotal > 0
        ? Math.min(100, Math.round((actualCompleted / actualTotal) * 100))
        : e.progress;

    return {
      id: e.id,
      courseId: e.courseId,
      orderId: e.orderId,
      progress: computedProgress,
      completedLessons: actualCompleted,
      totalLessons: actualTotal || e.totalLessons,
      completedLessonIds: Array.from(completedSet),
      certificateIssued: e.certificateIssued || certByCourse.has(e.courseId),
      certificateCode: certByCourse.get(e.courseId) ?? null,
      enrolledAt: e.enrolledAt.toISOString(),
      completedAt: e.completedAt?.toISOString() ?? null,
      course: mappedCourse,
    };
  });
}

export async function getCertificateByCode(rawCode: string) {
  const code = rawCode.trim().toUpperCase();
  if (!code) {
    throw { status: 404, code: 'CERTIFICATE_NOT_FOUND', message: 'Không tìm thấy chứng nhận' };
  }

  const cert = await prisma.certificate.findUnique({
    where: { code },
    include: {
      course: {
        select: {
          id: true,
          slug: true,
          category: true,
          hours: true,
          level: true,
        },
      },
    },
  });

  if (!cert) {
    throw {
      status: 404,
      code: 'CERTIFICATE_NOT_FOUND',
      message: 'Mã chứng nhận không tồn tại hoặc không hợp lệ',
    };
  }

  return {
    valid: true,
    id: cert.id,
    code: cert.code,
    userId: cert.userId,
    courseId: cert.courseId,
    recipientName: cert.recipientName,
    courseTitle: cert.courseTitle,
    instructorName: cert.instructorName,
    issuedAt: cert.issuedAt.toISOString(),
    course: {
      id: cert.course.id,
      slug: cert.course.slug,
      category: cert.course.category,
      hours: cert.course.hours,
      level: COURSE_LEVEL_LABELS[cert.course.level] || 'Trung cấp',
    },
  };
}

export async function listCourseRatings(courseIdOrSlug: string): Promise<CourseReviewItem[]> {
  const course = await prisma.course.findFirst({
    where: { OR: [{ id: courseIdOrSlug }, { slug: courseIdOrSlug }] },
    select: { id: true },
  });
  if (!course) {
    throw { status: 404, code: 'COURSE_NOT_FOUND', message: 'Không tìm thấy khoá học' };
  }

  const rows = await prisma.courseRating.findMany({
    where: { courseId: course.id },
    orderBy: { createdAt: 'desc' },
    include: { user: { select: { displayName: true } } },
  });

  return rows.map((r) => ({
    id: r.id,
    courseId: r.courseId,
    userId: r.userId,
    author: r.user.displayName,
    rating: r.rating,
    comment: r.comment,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function upsertCourseRating(
  userId: string,
  courseId: string,
  body: CourseRatingBody
): Promise<CourseReviewItem> {
  const saved = await prisma.$transaction(async (tx) => {
    const ratingRow = await tx.courseRating.upsert({
      where: { courseId_userId: { courseId, userId } },
      update: { rating: body.rating, comment: body.comment || null },
      create: { courseId, userId, rating: body.rating, comment: body.comment || null },
      include: { user: { select: { displayName: true } } },
    });

    const agg = await tx.courseRating.aggregate({
      where: { courseId },
      _avg: { rating: true },
      _count: { rating: true },
    });

    await tx.course.update({
      where: { id: courseId },
      data: {
        rating: Number((agg._avg.rating ?? 0).toFixed(2)),
        ratingCount: agg._count.rating,
      },
    });

    return ratingRow;
  });

  await invalidateCoursesCache();

  return {
    id: saved.id,
    courseId: saved.courseId,
    userId: saved.userId,
    author: saved.user.displayName,
    rating: saved.rating,
    comment: saved.comment,
    createdAt: saved.createdAt.toISOString(),
  };
}

// ==========================================
// Lecturer Authoring Services (Anti-IDOR)
// ==========================================

async function assertCourseOwnerOrAdmin(courseId: string, userId: string, userRole: Role) {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    include: { sections: { include: { lessons: { select: { id: true } } } } },
  });

  if (!course) {
    throw { status: 404, code: 'COURSE_NOT_FOUND', message: 'Không tìm thấy khoá học' };
  }

  if (course.instructorId !== userId && userRole !== Role.ADMIN) {
    throw {
      status: 403,
      code: 'FORBIDDEN',
      message: 'Bạn không có quyền chỉnh sửa khoá học của giảng viên khác',
    };
  }

  return course;
}

function assertCourseNotPendingReview(status: CourseStatus, userRole: Role) {
  if (status === CourseStatus.PENDING && userRole !== Role.ADMIN) {
    throw {
      status: 400,
      code: 'COURSE_IN_REVIEW',
      message: 'Khoá học đang chờ kiểm duyệt, không thể chỉnh sửa lúc này',
    };
  }
}

export async function listLecturerCourses(userId: string): Promise<Course[]> {
  const rows = await prisma.course.findMany({
    where: { instructorId: userId },
    include: COURSE_INCLUDE,
    orderBy: { updatedAt: 'desc' },
  });

  return rows.map((c) => mapCourse(c));
}

export async function createCourse(instructorId: string, body: CreateCourseBody): Promise<Course> {
  const instructor = await prisma.user.findUnique({
    where: { id: instructorId },
    select: { displayName: true },
  });

  const tags = normalizeTags(body.tags);
  const originalPrice =
    body.originalPrice && body.originalPrice >= body.price ? body.originalPrice : body.price;

  const created = await prisma.course.create({
    data: {
      slug: slugifyCourse(body.title),
      title: body.title,
      description: body.description,
      category: body.category,
      price: body.price,
      originalPrice,
      level: (body.level ?? 'INTERMEDIATE') as CourseLevel,
      status: CourseStatus.DRAFT,
      hours: body.hours ?? 10,
      labsCount: body.labsCount ?? 0,
      certificate: body.certificate ?? true,
      thumbnailUrl: body.thumbnailUrl || null,
      tags,
      instructorName: instructor?.displayName || 'Giảng viên CNTT',
      instructorRole: body.instructorRole || 'Giảng viên CNTT',
      instructorId,
    },
    include: COURSE_INCLUDE,
  });

  return mapCourse(created);
}

export async function updateCourse(
  courseId: string,
  userId: string,
  userRole: Role,
  body: UpdateCourseBody
): Promise<Course> {
  const existing = await assertCourseOwnerOrAdmin(courseId, userId, userRole);
  assertCourseNotPendingReview(existing.status, userRole);

  const updated = await prisma.course.update({
    where: { id: courseId },
    data: {
      ...(body.title !== undefined ? { title: body.title } : {}),
      ...(body.description !== undefined ? { description: body.description } : {}),
      ...(body.category !== undefined ? { category: body.category } : {}),
      ...(body.price !== undefined ? { price: body.price } : {}),
      ...(body.originalPrice !== undefined ? { originalPrice: body.originalPrice } : {}),
      ...(body.level !== undefined ? { level: body.level as CourseLevel } : {}),
      ...(body.hours !== undefined ? { hours: body.hours } : {}),
      ...(body.labsCount !== undefined ? { labsCount: body.labsCount } : {}),
      ...(body.certificate !== undefined ? { certificate: body.certificate } : {}),
      ...(body.instructorRole !== undefined ? { instructorRole: body.instructorRole } : {}),
      ...(body.thumbnailUrl !== undefined ? { thumbnailUrl: body.thumbnailUrl || null } : {}),
      ...(body.tags !== undefined ? { tags: normalizeTags(body.tags) } : {}),
    },
    include: COURSE_INCLUDE,
  });

  if (existing.status === CourseStatus.PUBLISHED) {
    await invalidateCoursesCache();
  }

  return mapCourse(updated);
}

export async function addSection(
  courseId: string,
  userId: string,
  userRole: Role,
  body: CreateSectionBody
) {
  const course = await assertCourseOwnerOrAdmin(courseId, userId, userRole);
  assertCourseNotPendingReview(course.status, userRole);

  const nextOrder = body.orderIndex ?? course.sections.length + 1;

  const section = await prisma.section.create({
    data: {
      courseId,
      title: body.title,
      orderIndex: nextOrder,
    },
    include: { lessons: true },
  });

  if (course.status === CourseStatus.PUBLISHED) {
    await invalidateCoursesCache();
  }

  return {
    id: section.id,
    courseId: section.courseId,
    title: section.title,
    orderIndex: section.orderIndex,
    lessons: [],
  };
}

export async function updateSection(
  courseId: string,
  sectionId: string,
  userId: string,
  userRole: Role,
  body: UpdateSectionBody
) {
  const course = await assertCourseOwnerOrAdmin(courseId, userId, userRole);
  assertCourseNotPendingReview(course.status, userRole);

  const section = await prisma.section.findFirst({
    where: { id: sectionId, courseId },
  });
  if (!section) {
    throw { status: 404, code: 'SECTION_NOT_FOUND', message: 'Không tìm thấy chương học' };
  }

  const updated = await prisma.section.update({
    where: { id: section.id },
    data: {
      ...(body.title !== undefined ? { title: body.title } : {}),
      ...(body.orderIndex !== undefined ? { orderIndex: body.orderIndex } : {}),
    },
  });

  if (course.status === CourseStatus.PUBLISHED) {
    await invalidateCoursesCache();
  }

  return updated;
}

export async function deleteSection(
  courseId: string,
  sectionId: string,
  userId: string,
  userRole: Role
) {
  const course = await assertCourseOwnerOrAdmin(courseId, userId, userRole);
  assertCourseNotPendingReview(course.status, userRole);

  const section = await prisma.section.findFirst({
    where: { id: sectionId, courseId },
  });
  if (!section) {
    throw { status: 404, code: 'SECTION_NOT_FOUND', message: 'Không tìm thấy chương học' };
  }

  await prisma.section.delete({ where: { id: section.id } });

  if (course.status === CourseStatus.PUBLISHED) {
    await invalidateCoursesCache();
  }

  return { id: section.id, deleted: true };
}

export async function addLesson(
  courseId: string,
  sectionId: string,
  userId: string,
  userRole: Role,
  body: CreateLessonBody
) {
  const course = await assertCourseOwnerOrAdmin(courseId, userId, userRole);
  assertCourseNotPendingReview(course.status, userRole);

  validateCourseAssetKeyPrefix(courseId, body.videoKey);
  validateCourseAssetKeyPrefix(courseId, body.attachmentKey);

  const section = await prisma.section.findFirst({
    where: { id: sectionId, courseId },
    include: { lessons: { select: { id: true } } },
  });

  if (!section) {
    throw { status: 404, code: 'SECTION_NOT_FOUND', message: 'Không tìm thấy chương học' };
  }

  const nextOrder = body.orderIndex ?? section.lessons.length + 1;

  const lesson = await prisma.lesson.create({
    data: {
      sectionId,
      title: body.title,
      description: body.description || null,
      durationMin: body.durationMin ?? 15,
      orderIndex: nextOrder,
      isFreePreview: body.isFreePreview ?? false,
      videoKey: body.videoKey || null,
      videoUrl: body.videoUrl || null,
      attachmentKey: body.attachmentKey || null,
      contentMarkdown: body.contentMarkdown || null,
    },
  });

  if (course.status === CourseStatus.PUBLISHED) {
    await invalidateCoursesCache();
  }

  return {
    id: lesson.id,
    sectionId: lesson.sectionId,
    title: lesson.title,
    description: lesson.description,
    durationMin: lesson.durationMin,
    orderIndex: lesson.orderIndex,
    free: lesson.isFreePreview,
    isFreePreview: lesson.isFreePreview,
    done: false,
    hasVideo: Boolean(lesson.videoKey || lesson.videoUrl),
    hasAttachment: Boolean(lesson.attachmentKey),
  };
}

export async function updateLesson(
  courseId: string,
  lessonId: string,
  userId: string,
  userRole: Role,
  body: UpdateLessonBody
) {
  const course = await assertCourseOwnerOrAdmin(courseId, userId, userRole);
  assertCourseNotPendingReview(course.status, userRole);

  if (body.videoKey !== undefined) {
    validateCourseAssetKeyPrefix(courseId, body.videoKey);
  }
  if (body.attachmentKey !== undefined) {
    validateCourseAssetKeyPrefix(courseId, body.attachmentKey);
  }

  const existingLesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    include: { section: { select: { courseId: true } } },
  });

  if (!existingLesson || existingLesson.section.courseId !== courseId) {
    throw { status: 404, code: 'LESSON_NOT_FOUND', message: 'Không tìm thấy bài học' };
  }

  const updated = await prisma.lesson.update({
    where: { id: lessonId },
    data: {
      ...(body.title !== undefined ? { title: body.title } : {}),
      ...(body.description !== undefined ? { description: body.description || null } : {}),
      ...(body.durationMin !== undefined ? { durationMin: body.durationMin } : {}),
      ...(body.orderIndex !== undefined ? { orderIndex: body.orderIndex } : {}),
      ...(body.isFreePreview !== undefined ? { isFreePreview: body.isFreePreview } : {}),
      ...(body.videoKey !== undefined ? { videoKey: body.videoKey || null } : {}),
      ...(body.videoUrl !== undefined ? { videoUrl: body.videoUrl || null } : {}),
      ...(body.attachmentKey !== undefined ? { attachmentKey: body.attachmentKey || null } : {}),
      ...(body.contentMarkdown !== undefined
        ? { contentMarkdown: body.contentMarkdown || null }
        : {}),
    },
  });

  if (course.status === CourseStatus.PUBLISHED) {
    await invalidateCoursesCache();
  }

  return {
    id: updated.id,
    sectionId: updated.sectionId,
    title: updated.title,
    description: updated.description,
    durationMin: updated.durationMin,
    orderIndex: updated.orderIndex,
    free: updated.isFreePreview,
    isFreePreview: updated.isFreePreview,
    done: false,
    hasVideo: Boolean(updated.videoKey || updated.videoUrl),
    hasAttachment: Boolean(updated.attachmentKey),
  };
}

export async function deleteLesson(
  courseId: string,
  lessonId: string,
  userId: string,
  userRole: Role
) {
  const course = await assertCourseOwnerOrAdmin(courseId, userId, userRole);
  assertCourseNotPendingReview(course.status, userRole);

  const existingLesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    include: { section: { select: { courseId: true } } },
  });

  if (!existingLesson || existingLesson.section.courseId !== courseId) {
    throw { status: 404, code: 'LESSON_NOT_FOUND', message: 'Không tìm thấy bài học' };
  }

  await prisma.lesson.delete({ where: { id: lessonId } });

  if (course.status === CourseStatus.PUBLISHED) {
    await invalidateCoursesCache();
  }

  return { id: lessonId, deleted: true };
}

export async function requestCourseVideoUpload(
  courseId: string,
  userId: string,
  userRole: Role,
  body: LessonPresignUploadBody
) {
  const course = await assertCourseOwnerOrAdmin(courseId, userId, userRole);
  assertCourseNotPendingReview(course.status, userRole);

  return createPresignedCourseAssetUploadUrl({
    fileName: body.fileName,
    contentType: body.contentType,
    fileSize: body.fileSize,
    courseId,
    userId,
  });
}

export async function submitCourseForReview(
  courseId: string,
  userId: string,
  userRole: Role
): Promise<Course> {
  const course = await assertCourseOwnerOrAdmin(courseId, userId, userRole);

  if (course.status === CourseStatus.PUBLISHED) {
    throw {
      status: 400,
      code: 'ALREADY_PUBLISHED',
      message: 'Khoá học này đã được xuất bản',
    };
  }

  const totalLessons = course.sections.reduce((sum, s) => sum + s.lessons.length, 0);
  if (course.sections.length === 0 || totalLessons === 0) {
    throw {
      status: 400,
      code: 'COURSE_INCOMPLETE',
      message: 'Khoá học cần ít nhất 1 chương và 1 bài học trước khi gửi duyệt',
    };
  }

  const updated = await prisma.course.update({
    where: { id: courseId },
    data: {
      status: CourseStatus.PENDING,
      rejectionReason: null,
    },
    include: COURSE_INCLUDE,
  });

  return mapCourse(updated);
}

// ==========================================
// Moderation Services (MODERATOR / ADMIN)
// ==========================================

export async function listAdminCourses(status?: string): Promise<Course[]> {
  const where: Prisma.CourseWhereInput = {};
  const normalized = status?.trim().toUpperCase();
  const validStatuses = new Set<string>(['DRAFT', 'PENDING', 'PUBLISHED', 'REJECTED', 'ALL']);

  if (normalized && !validStatuses.has(normalized)) {
    throw {
      status: 400,
      code: 'VALIDATION_ERROR',
      message: `Trạng thái lọc khoá học không hợp lệ: ${status}`,
    };
  }

  if (normalized && normalized !== 'ALL') {
    where.status = normalized as CourseStatus;
  } else if (!normalized) {
    where.status = CourseStatus.PENDING;
  }

  const rows = await prisma.course.findMany({
    where,
    include: COURSE_INCLUDE,
    orderBy: { createdAt: 'desc' },
  });

  return rows.map((c) => mapCourse(c));
}

export async function approveCourse(
  courseId: string,
  moderatorId: string,
  actorRole: Role,
  meta: { ipAddress?: string; userAgent?: string }
): Promise<Course> {
  const existing = await prisma.course.findUnique({
    where: { id: courseId },
    include: { instructor: { select: { role: true } } },
  });
  if (!existing) {
    throw { status: 404, code: 'COURSE_NOT_FOUND', message: 'Không tìm thấy khoá học' };
  }
  if (existing.instructor.role === Role.ADMIN && actorRole === Role.MODERATOR) {
    throw {
      status: 403,
      code: 'MODERATION_CONFLICT',
      message: 'Moderator không thể tự duyệt khoá học thuộc quyền sở hữu của Admin',
    };
  }

  const updated = await prisma.$transaction(async (tx) => {
    const course = await tx.course.update({
      where: { id: courseId },
      data: {
        status: CourseStatus.PUBLISHED,
        rejectionReason: null,
        reviewedById: moderatorId,
        reviewedAt: new Date(),
      },
      include: COURSE_INCLUDE,
    });

    await tx.auditLog.create({
      data: {
        userId: moderatorId,
        action: 'COURSE_APPROVE',
        resource: 'Course',
        resourceId: courseId,
        metadata: {
          previousStatus: existing.status,
          newStatus: CourseStatus.PUBLISHED,
          title: existing.title,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    });

    return course;
  });

  await invalidateCoursesCache();
  return mapCourse(updated);
}

export async function rejectCourse(
  courseId: string,
  moderatorId: string,
  actorRole: Role,
  reason: string,
  meta: { ipAddress?: string; userAgent?: string }
): Promise<Course> {
  const existing = await prisma.course.findUnique({
    where: { id: courseId },
    include: { instructor: { select: { role: true } } },
  });
  if (!existing) {
    throw { status: 404, code: 'COURSE_NOT_FOUND', message: 'Không tìm thấy khoá học' };
  }
  if (existing.instructor.role === Role.ADMIN && actorRole === Role.MODERATOR) {
    throw {
      status: 403,
      code: 'MODERATION_CONFLICT',
      message: 'Moderator không thể từ chối khoá học thuộc quyền sở hữu của Admin',
    };
  }

  const updated = await prisma.$transaction(async (tx) => {
    const course = await tx.course.update({
      where: { id: courseId },
      data: {
        status: CourseStatus.REJECTED,
        rejectionReason: reason,
        reviewedById: moderatorId,
        reviewedAt: new Date(),
      },
      include: COURSE_INCLUDE,
    });

    await tx.auditLog.create({
      data: {
        userId: moderatorId,
        action: 'COURSE_REJECT',
        resource: 'Course',
        resourceId: courseId,
        metadata: {
          previousStatus: existing.status,
          newStatus: CourseStatus.REJECTED,
          title: existing.title,
          reason,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    });

    return course;
  });

  await invalidateCoursesCache();
  return mapCourse(updated);
}

function mapAdminCourseLevel(level: CreateAdminCourseBody['level']): CourseLevel {
  if (level === 'Cơ bản') return CourseLevel.BEGINNER;
  if (level === 'Nâng cao') return CourseLevel.ADVANCED;
  return CourseLevel.INTERMEDIATE;
}

export async function createAdminCourse(
  actorUserId: string,
  body: CreateAdminCourseBody,
  meta: { ipAddress?: string; userAgent?: string } = {}
): Promise<Course> {
  const totalDurationMin = body.sections.reduce(
    (acc, s) => acc + s.lessons.reduce((sum, l) => sum + l.durationMin, 0),
    0
  );
  const hours =
    body.hours !== undefined && body.hours > 0
      ? body.hours
      : Math.max(1, Math.round(totalDurationMin / 60));
  const originalPrice = Math.max(body.price, body.originalPrice ?? body.price);
  const tags = normalizeTags(body.tags);
  const slug = slugifyCourse(body.title);
  const level = mapAdminCourseLevel(body.level);

  const created = await prisma.$transaction(async (tx) => {
    const course = await tx.course.create({
      data: {
        slug,
        title: body.title.trim(),
        description: body.description.trim(),
        thumbnailUrl: body.thumbnailUrl || null,
        instructorId: actorUserId,
        instructorName: body.instructor.trim(),
        instructorRole: body.instructorRole.trim(),
        category: body.category.trim(),
        price: body.price,
        originalPrice,
        rating: 5.0,
        ratingCount: 0,
        studentsCount: 0,
        hours,
        labsCount: body.labs,
        level,
        tags,
        certificate: body.certificate,
        status: CourseStatus.PUBLISHED,
        sections: {
          create: body.sections.map((sec, sIdx) => ({
            title: sec.title.trim(),
            orderIndex: sIdx + 1,
            lessons: {
              create: sec.lessons.map((les, lIdx) => {
                const lessonItemType = les.type === 'practice' ? 'practice' : 'theory';
                const fileWrite = les.file
                  ? buildLessonFileWriteData(les.file, undefined, lessonItemType)
                  : null;
                return {
                  title: les.title.trim(),
                  durationMin: les.durationMin,
                  isFreePreview: les.free,
                  orderIndex: lIdx + 1,
                  lessonType:
                    fileWrite?.lessonColumns.lessonType ??
                    (lessonItemType === 'practice' ? LessonType.CODING : LessonType.THEORY),
                  ...(les.contentMarkdown !== undefined
                    ? { contentMarkdown: les.contentMarkdown?.trim() || null }
                    : {}),
                  ...(fileWrite ? fileWrite.lessonColumns : {}),
                  ...(fileWrite
                    ? {
                        attachments: {
                          create: [fileWrite.attachment],
                        },
                      }
                    : {}),
                };
              }),
            },
          })),
        },
      },
      include: COURSE_INCLUDE,
    });

    await tx.auditLog.create({
      data: {
        userId: actorUserId,
        action: 'COURSE_CREATE',
        resource: 'Course',
        resourceId: course.id,
        metadata: {
          title: course.title,
          category: course.category,
          level: course.level,
          price: course.price,
          lessonsCount: course.sections.reduce((acc, s) => acc + s.lessons.length, 0),
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    });

    return course;
  });

  await invalidateCoursesCache();
  return mapCourse(created);
}

export async function updateAdminCourse(
  courseId: string,
  actorUserId: string,
  body: UpdateAdminCourseBody,
  meta: { ipAddress?: string; userAgent?: string } = {}
): Promise<Course> {
  const existing = await prisma.course.findUnique({
    where: { id: courseId },
    include: {
      sections: {
        include: { lessons: true },
        orderBy: { orderIndex: 'asc' },
      },
    },
  });

  if (!existing) {
    throw {
      status: 404,
      code: 'COURSE_NOT_FOUND',
      message: 'Không tìm thấy khoá học',
    };
  }

  const totalDurationMin = body.sections.reduce(
    (acc, s) => acc + s.lessons.reduce((sum, l) => sum + l.durationMin, 0),
    0
  );
  const hours =
    body.hours !== undefined && body.hours > 0
      ? body.hours
      : Math.max(1, Math.round(totalDurationMin / 60));
  const originalPrice = Math.max(body.price, body.originalPrice ?? body.price);
  const tags = normalizeTags(body.tags);
  const level = mapAdminCourseLevel(body.level);

  const existingSectionIds = new Set(existing.sections.map((s) => s.id));
  const existingLessonIds = new Set(
    existing.sections.flatMap((s) => s.lessons.map((l) => l.id))
  );

  const keepSectionIds = new Set(
    body.sections
      .map((s) => s.id)
      .filter((id): id is string => Boolean(id && existingSectionIds.has(id)))
  );
  const keepLessonIds = new Set(
    body.sections
      .flatMap((s) => s.lessons.map((l) => l.id))
      .filter((id): id is string => Boolean(id && existingLessonIds.has(id)))
  );

  const updated = await prisma.$transaction(async (tx) => {
    const lessonIdsToDelete = Array.from(existingLessonIds).filter(
      (id) => !keepLessonIds.has(id)
    );
    if (lessonIdsToDelete.length > 0) {
      await tx.lesson.deleteMany({
        where: { id: { in: lessonIdsToDelete } },
      });
    }

    const sectionIdsToDelete = Array.from(existingSectionIds).filter(
      (id) => !keepSectionIds.has(id)
    );
    if (sectionIdsToDelete.length > 0) {
      await tx.section.deleteMany({
        where: { id: { in: sectionIdsToDelete } },
      });
    }

    for (let sIdx = 0; sIdx < body.sections.length; sIdx += 1) {
      const sec = body.sections[sIdx];
      let sectionId: string;

      if (sec.id && existingSectionIds.has(sec.id)) {
        const updatedSec = await tx.section.update({
          where: { id: sec.id },
          data: {
            title: sec.title.trim(),
            orderIndex: sIdx + 1,
          },
        });
        sectionId = updatedSec.id;
      } else {
        const createdSec = await tx.section.create({
          data: {
            courseId,
            title: sec.title.trim(),
            orderIndex: sIdx + 1,
          },
        });
        sectionId = createdSec.id;
      }

      for (let lIdx = 0; lIdx < sec.lessons.length; lIdx += 1) {
        const les = sec.lessons[lIdx];
        const lessonItemType = les.type === 'practice' ? 'practice' : 'theory';
        const contentData =
          les.contentMarkdown !== undefined
            ? { contentMarkdown: les.contentMarkdown?.trim() || null }
            : {};

        if (les.id && existingLessonIds.has(les.id)) {
          const prevLesson = existing.sections
            .flatMap((s) => s.lessons)
            .find((l) => l.id === les.id);

          if (les.file === null) {
            await tx.lessonAttachment.deleteMany({ where: { lessonId: les.id } });
            await tx.lesson.update({
              where: { id: les.id },
              data: {
                sectionId,
                title: les.title.trim(),
                durationMin: les.durationMin,
                isFreePreview: les.free,
                orderIndex: lIdx + 1,
                lessonType:
                  lessonItemType === 'practice' ? LessonType.CODING : LessonType.THEORY,
                ...contentData,
                videoKey: null,
                videoUrl: null,
                slideKey: null,
                slideUrl: null,
                attachmentKey: null,
              },
            });
          } else if (les.file) {
            const fileWrite = buildLessonFileWriteData(
              les.file,
              prevLesson?.lessonType,
              lessonItemType
            );
            await tx.lesson.update({
              where: { id: les.id },
              data: {
                sectionId,
                title: les.title.trim(),
                durationMin: les.durationMin,
                isFreePreview: les.free,
                orderIndex: lIdx + 1,
                ...contentData,
                ...fileWrite.lessonColumns,
              },
            });
            await tx.lessonAttachment.deleteMany({
              where: { lessonId: les.id, orderIndex: 0 },
            });
            await tx.lessonAttachment.create({
              data: {
                lessonId: les.id,
                ...fileWrite.attachment,
              },
            });
          } else {
            const nextTypeWithoutFileChange =
              lessonItemType === 'practice'
                ? LessonType.CODING
                : prevLesson?.lessonType && prevLesson.lessonType !== LessonType.CODING
                  ? prevLesson.lessonType
                  : LessonType.THEORY;
            await tx.lesson.update({
              where: { id: les.id },
              data: {
                sectionId,
                title: les.title.trim(),
                durationMin: les.durationMin,
                isFreePreview: les.free,
                orderIndex: lIdx + 1,
                lessonType: nextTypeWithoutFileChange,
                ...contentData,
              },
            });
          }
        } else {
          const fileWrite = les.file
            ? buildLessonFileWriteData(les.file, undefined, lessonItemType)
            : null;
          await tx.lesson.create({
            data: {
              sectionId,
              title: les.title.trim(),
              durationMin: les.durationMin,
              isFreePreview: les.free,
              orderIndex: lIdx + 1,
              lessonType:
                fileWrite?.lessonColumns.lessonType ??
                (lessonItemType === 'practice' ? LessonType.CODING : LessonType.THEORY),
              ...contentData,
              ...(fileWrite ? fileWrite.lessonColumns : {}),
              ...(fileWrite
                ? {
                    attachments: {
                      create: [fileWrite.attachment],
                    },
                  }
                : {}),
            },
          });
        }
      }
    }

    const course = await tx.course.update({
      where: { id: courseId },
      data: {
        title: body.title.trim(),
        description: body.description.trim(),
        ...(body.thumbnailUrl !== undefined ? { thumbnailUrl: body.thumbnailUrl || null } : {}),
        instructorName: body.instructor.trim(),
        instructorRole: body.instructorRole.trim(),
        category: body.category.trim(),
        price: body.price,
        originalPrice,
        hours,
        labsCount: body.labs,
        level,
        tags,
        certificate: body.certificate,
      },
      include: COURSE_INCLUDE,
    });

    await tx.auditLog.create({
      data: {
        userId: actorUserId,
        action: 'COURSE_UPDATE',
        resource: 'Course',
        resourceId: course.id,
        metadata: {
          title: course.title,
          category: course.category,
          level: course.level,
          price: course.price,
          lessonsCount: course.sections.reduce((acc, s) => acc + s.lessons.length, 0),
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    });

    return course;
  });

  await invalidateCoursesCache();
  return mapCourse(updated);
}
