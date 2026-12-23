import { Request, Response } from 'express';
import { Role } from '@prisma/client';
import * as coursesService from './courses.service.js';
import { sendError, sendSuccess } from '../../utils/response.js';

function handleControllerError(res: Response, err: any, fallbackMessage: string) {
  return sendError(
    res,
    err?.message || fallbackMessage,
    err?.status || 500,
    err?.code || 'INTERNAL_ERROR',
    err?.details
  );
}

// Public & Student Handlers
export async function listCoursesHandler(req: Request, res: Response) {
  try {
    const page = typeof req.query.page === 'string' ? parseInt(req.query.page, 10) : undefined;
    const limit = typeof req.query.limit === 'string' ? parseInt(req.query.limit, 10) : undefined;

    const result = await coursesService.listCourses({
      q: typeof req.query.q === 'string' ? req.query.q : undefined,
      category: typeof req.query.category === 'string' ? req.query.category : undefined,
      level: typeof req.query.level === 'string' ? req.query.level : undefined,
      sort: typeof req.query.sort === 'string' ? req.query.sort : undefined,
      cursor: typeof req.query.cursor === 'string' ? req.query.cursor : undefined,
      page: Number.isFinite(page) ? page : undefined,
      limit: Number.isFinite(limit) ? limit : undefined,
      viewer: req.user ? { userId: req.user.userId, role: req.user.role as Role } : undefined,
    });
    return sendSuccess(res, result.items, 200, result.meta);
  } catch (err: any) {
    return handleControllerError(res, err, 'Không thể tải danh sách khoá học');
  }
}

export async function createAdminCourseHandler(req: Request, res: Response) {
  try {
    if (!req.user) {
      return sendError(res, 'Yêu cầu đăng nhập', 401, 'UNAUTHORIZED');
    }

    const data = await coursesService.createAdminCourse(req.user.userId, req.body, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });
    return sendSuccess(res, data, 201);
  } catch (err: any) {
    return handleControllerError(res, err, 'Không thể tạo khoá học mới');
  }
}

export async function getCourseHandler(req: Request, res: Response) {
  try {
    const data = await coursesService.getCourseById(
      String(req.params.id),
      req.user ? { userId: req.user.userId, role: req.user.role as Role } : undefined
    );
    return sendSuccess(res, data);
  } catch (err: any) {
    return handleControllerError(res, err, 'Không thể tải chi tiết khoá học');
  }
}

export async function getLessonAccessHandler(req: Request, res: Response) {
  try {
    const courseId = req.enrollmentAccess?.courseId || String(req.params.id);
    const data = await coursesService.getLessonAccess(
      courseId,
      String(req.params.lessonId),
      req.user?.userId,
      req.enrollmentAccess?.isEnrolled ?? false
    );
    return sendSuccess(res, data);
  } catch (err: any) {
    return handleControllerError(res, err, 'Không thể truy cập nội dung bài giảng');
  }
}

export async function completeLessonHandler(req: Request, res: Response) {
  try {
    const completed = req.body?.completed !== undefined ? Boolean(req.body.completed) : true;
    const courseId = req.enrollmentAccess?.courseId || String(req.params.id);
    const data = await coursesService.completeLesson(
      req.user!.userId,
      req.user!.role as Role,
      courseId,
      String(req.params.lessonId),
      completed
    );
    return sendSuccess(res, data);
  } catch (err: any) {
    return handleControllerError(res, err, 'Không thể cập nhật tiến độ bài học');
  }
}

export async function listMyEnrollmentsHandler(req: Request, res: Response) {
  try {
    const data = await coursesService.listMyEnrollments(req.user!.userId);
    return sendSuccess(res, data);
  } catch (err: any) {
    return handleControllerError(res, err, 'Không thể tải danh sách khoá học đã đăng ký');
  }
}

export async function getCertificateByCodeHandler(req: Request, res: Response) {
  try {
    const data = await coursesService.getCertificateByCode(String(req.params.code));
    return sendSuccess(res, data);
  } catch (err: any) {
    return handleControllerError(res, err, 'Không thể tra cứu chứng nhận');
  }
}

export async function listCourseRatingsHandler(req: Request, res: Response) {
  try {
    const data = await coursesService.listCourseRatings(String(req.params.id));
    return sendSuccess(res, data);
  } catch (err: any) {
    return handleControllerError(res, err, 'Không thể tải đánh giá khoá học');
  }
}

export async function upsertCourseRatingHandler(req: Request, res: Response) {
  try {
    const courseId = req.enrollmentAccess?.courseId || String(req.params.id);
    const data = await coursesService.upsertCourseRating(req.user!.userId, courseId, req.body);
    return sendSuccess(res, data, 201);
  } catch (err: any) {
    return handleControllerError(res, err, 'Không thể gửi đánh giá khoá học');
  }
}

// Lecturer Handlers
export async function listLecturerCoursesHandler(req: Request, res: Response) {
  try {
    const data = await coursesService.listLecturerCourses(req.user!.userId);
    return sendSuccess(res, data);
  } catch (err: any) {
    return handleControllerError(res, err, 'Không thể tải danh sách khoá học của giảng viên');
  }
}

export async function createCourseHandler(req: Request, res: Response) {
  try {
    const data = await coursesService.createCourse(req.user!.userId, req.body);
    return sendSuccess(res, data, 201);
  } catch (err: any) {
    return handleControllerError(res, err, 'Không thể tạo khoá học');
  }
}

export async function updateCourseHandler(req: Request, res: Response) {
  try {
    const data = await coursesService.updateCourse(
      String(req.params.id),
      req.user!.userId,
      req.user!.role as Role,
      req.body
    );
    return sendSuccess(res, data);
  } catch (err: any) {
    return handleControllerError(res, err, 'Không thể cập nhật khoá học');
  }
}

export async function addSectionHandler(req: Request, res: Response) {
  try {
    const data = await coursesService.addSection(
      String(req.params.id),
      req.user!.userId,
      req.user!.role as Role,
      req.body
    );
    return sendSuccess(res, data, 201);
  } catch (err: any) {
    return handleControllerError(res, err, 'Không thể thêm chương học');
  }
}

export async function updateSectionHandler(req: Request, res: Response) {
  try {
    const data = await coursesService.updateSection(
      String(req.params.id),
      String(req.params.sectionId),
      req.user!.userId,
      req.user!.role as Role,
      req.body
    );
    return sendSuccess(res, data);
  } catch (err: any) {
    return handleControllerError(res, err, 'Không thể cập nhật chương học');
  }
}

export async function deleteSectionHandler(req: Request, res: Response) {
  try {
    const data = await coursesService.deleteSection(
      String(req.params.id),
      String(req.params.sectionId),
      req.user!.userId,
      req.user!.role as Role
    );
    return sendSuccess(res, data);
  } catch (err: any) {
    return handleControllerError(res, err, 'Không thể xoá chương học');
  }
}

export async function addLessonHandler(req: Request, res: Response) {
  try {
    const data = await coursesService.addLesson(
      String(req.params.id),
      String(req.params.sectionId),
      req.user!.userId,
      req.user!.role as Role,
      req.body
    );
    return sendSuccess(res, data, 201);
  } catch (err: any) {
    return handleControllerError(res, err, 'Không thể thêm bài học');
  }
}

export async function updateLessonHandler(req: Request, res: Response) {
  try {
    const data = await coursesService.updateLesson(
      String(req.params.id),
      String(req.params.lessonId),
      req.user!.userId,
      req.user!.role as Role,
      req.body
    );
    return sendSuccess(res, data);
  } catch (err: any) {
    return handleControllerError(res, err, 'Không thể cập nhật bài học');
  }
}

export async function deleteLessonHandler(req: Request, res: Response) {
  try {
    const data = await coursesService.deleteLesson(
      String(req.params.id),
      String(req.params.lessonId),
      req.user!.userId,
      req.user!.role as Role
    );
    return sendSuccess(res, data);
  } catch (err: any) {
    return handleControllerError(res, err, 'Không thể xoá bài học');
  }
}

export async function presignVideoHandler(req: Request, res: Response) {
  try {
    const data = await coursesService.requestCourseVideoUpload(
      String(req.params.id),
      req.user!.userId,
      req.user!.role as Role,
      req.body
    );
    return sendSuccess(res, data);
  } catch (err: any) {
    return handleControllerError(res, err, 'Không thể cấp liên kết tải lên video bài giảng');
  }
}

export async function submitCourseHandler(req: Request, res: Response) {
  try {
    const data = await coursesService.submitCourseForReview(
      String(req.params.id),
      req.user!.userId,
      req.user!.role as Role
    );
    return sendSuccess(res, data);
  } catch (err: any) {
    return handleControllerError(res, err, 'Không thể gửi duyệt khoá học');
  }
}

// Moderator / Admin Handlers
export async function listAdminCoursesHandler(req: Request, res: Response) {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status : 'PENDING';
    const data = await coursesService.listAdminCourses(status);
    return sendSuccess(res, data);
  } catch (err: any) {
    return handleControllerError(res, err, 'Không thể tải hàng đợi duyệt khoá học');
  }
}

export async function approveCourseHandler(req: Request, res: Response) {
  try {
    const data = await coursesService.approveCourse(
      String(req.params.id),
      req.user!.userId,
      req.user!.role as Role,
      {
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      }
    );
    return sendSuccess(res, data);
  } catch (err: any) {
    return handleControllerError(res, err, 'Không thể phê duyệt khoá học');
  }
}

export async function rejectCourseHandler(req: Request, res: Response) {
  try {
    const data = await coursesService.rejectCourse(
      String(req.params.id),
      req.user!.userId,
      req.user!.role as Role,
      req.body.reason,
      {
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      }
    );
    return sendSuccess(res, data);
  } catch (err: any) {
    return handleControllerError(res, err, 'Không thể từ chối khoá học');
  }
}
