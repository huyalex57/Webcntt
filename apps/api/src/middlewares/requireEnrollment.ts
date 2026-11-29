import { Request, Response, NextFunction } from 'express';
import { CourseStatus, Role } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { sendError } from '../utils/response.js';

declare global {
  namespace Express {
    interface Request {
      enrollmentAccess?: {
        courseId: string;
        lessonId?: string;
        isEnrolled: boolean;
        isFreePreview: boolean;
        isOwnerOrAdmin: boolean;
        isPrivileged: boolean;
      };
    }
  }
}

function asParamString(val: string | string[] | undefined): string | undefined {
  if (typeof val === 'string') return val;
  if (Array.isArray(val) && val.length > 0) return val[0];
  return undefined;
}

interface EnrollmentCheckOptions {
  allowFreePreview?: boolean;
  allowModerator?: boolean;
}

function createEnrollmentGuard(options: EnrollmentCheckOptions = {}) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const paramCourseRef = asParamString(req.params.courseId) || asParamString(req.params.id);
      const lessonId = asParamString(req.params.lessonId);

      let canonicalCourseId: string | undefined;
      let isFreePreview = false;
      let courseInstructorId: string | null = null;
      let courseStatus: CourseStatus | null = null;

      if (lessonId) {
        const lesson = await prisma.lesson.findUnique({
          where: { id: lessonId },
          include: {
            section: {
              include: {
                course: {
                  select: { id: true, slug: true, instructorId: true, status: true },
                },
              },
            },
          },
        });

        if (!lesson) {
          return sendError(res, 'Không tìm thấy bài học', 404, 'LESSON_NOT_FOUND');
        }

        const lessonCourse = lesson.section.course;
        if (
          paramCourseRef &&
          lessonCourse.id !== paramCourseRef &&
          lessonCourse.slug !== paramCourseRef
        ) {
          return sendError(res, 'Bài học không thuộc khoá học này', 404, 'LESSON_NOT_FOUND');
        }

        canonicalCourseId = lessonCourse.id;
        isFreePreview = lesson.isFreePreview;
        courseInstructorId = lessonCourse.instructorId;
        courseStatus = lessonCourse.status;
      } else if (paramCourseRef) {
        const course = await prisma.course.findFirst({
          where: { OR: [{ id: paramCourseRef }, { slug: paramCourseRef }] },
          select: { id: true, instructorId: true, status: true },
        });

        if (!course) {
          return sendError(res, 'Không tìm thấy khoá học', 404, 'COURSE_NOT_FOUND');
        }

        canonicalCourseId = course.id;
        courseInstructorId = course.instructorId;
        courseStatus = course.status;
      } else {
        return sendError(res, 'Thiếu mã khoá học', 400, 'MISSING_COURSE_ID');
      }

      const user = req.user;
      const isOwnerOrAdmin = Boolean(
        user && (user.role === Role.ADMIN || user.userId === courseInstructorId)
      );
      const isPrivileged = Boolean(
        isOwnerOrAdmin || (options.allowModerator && user?.role === Role.MODERATOR)
      );

      if (courseStatus !== CourseStatus.PUBLISHED && !isPrivileged && user?.role !== Role.MODERATOR) {
        return sendError(res, 'Khoá học chưa được xuất bản', 404, 'COURSE_NOT_FOUND');
      }

      let isEnrolled = false;
      if (user) {
        const enrollment = await prisma.enrollment.findUnique({
          where: { userId_courseId: { userId: user.userId, courseId: canonicalCourseId } },
          select: { id: true },
        });
        isEnrolled = Boolean(enrollment);
      }

      const canPassViaPreview = Boolean(
        options.allowFreePreview && isFreePreview && courseStatus === CourseStatus.PUBLISHED
      );

      if (isEnrolled || isPrivileged || canPassViaPreview) {
        req.enrollmentAccess = {
          courseId: canonicalCourseId,
          lessonId,
          isEnrolled,
          isFreePreview,
          isOwnerOrAdmin,
          isPrivileged,
        };
        return next();
      }

      if (!user) {
        return sendError(
          res,
          'Vui lòng đăng nhập và đăng ký khoá học để thực hiện thao tác này',
          401,
          'UNAUTHORIZED'
        );
      }

      return sendError(
        res,
        'Bạn cần đăng ký khoá học để thực hiện thao tác này',
        403,
        'ENROLLMENT_REQUIRED',
        { courseId: canonicalCourseId, lessonId }
      );
    } catch (err: any) {
      return sendError(
        res,
        err?.message || 'Lỗi kiểm tra quyền truy cập khoá học',
        err?.status || 500,
        err?.code || 'INTERNAL_ERROR'
      );
    }
  };
}

/**
 * Strict enrollment guard (`POST .../complete`, `POST .../ratings`, etc.):
 * Requires authenticated user with an active Enrollment, course instructor ownership, or ADMIN.
 * Never bypassed by `isFreePreview`.
 */
export const requireEnrollment = createEnrollmentGuard({
  allowFreePreview: false,
  allowModerator: false,
});

/**
 * Lesson content/video access guard (`GET .../lessons/:lessonId/access`):
 * Allows `isFreePreview = true` on PUBLISHED courses (even for Guests),
 * enrolled students, course instructor, MODERATOR (for review), and ADMIN.
 */
export const requireLessonAccess = createEnrollmentGuard({
  allowFreePreview: true,
  allowModerator: true,
});
