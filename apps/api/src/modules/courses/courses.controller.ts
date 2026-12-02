import type { Request, Response } from 'express';
import { sendError, sendSuccess } from '../../utils/response.js';
import * as coursesService from './courses.service.js';

export async function listCoursesHandler(req: Request, res: Response) {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const courses = await coursesService.listCourses(q);
    return sendSuccess(res, courses);
  } catch (err: any) {
    return sendError(
      res,
      err.message || 'Không thể tải danh sách khoá học',
      err.status || 500,
      err.code
    );
  }
}

export async function getCourseHandler(req: Request, res: Response) {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const course = await coursesService.getCourseById(id);
    return sendSuccess(res, course);
  } catch (err: any) {
    return sendError(
      res,
      err.message || 'Không thể tải chi tiết khoá học',
      err.status || 500,
      err.code
    );
  }
}

export async function createCourseHandler(req: Request, res: Response) {
  try {
    if (!req.user) {
      return sendError(res, 'Yêu cầu đăng nhập', 401, 'UNAUTHORIZED');
    }

    const course = await coursesService.createCourse(req.user.userId, req.body, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });
    return sendSuccess(res, course, 201);
  } catch (err: any) {
    return sendError(
      res,
      err.message || 'Không thể tạo khoá học mới',
      err.status || 500,
      err.code
    );
  }
}
