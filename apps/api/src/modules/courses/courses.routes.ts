import { Router } from 'express';
import {
  AdminLessonFilePresignBodySchema,
  CourseRatingBodySchema,
  CreateAdminCourseBodySchema,
  CreateCourseBodySchema,
  CreateLessonBodySchema,
  CreateSectionBodySchema,
  LessonPresignUploadBodySchema,
  RejectCourseBodySchema,
  RunLessonCodeBodySchema,
  SubmitLessonCodeBodySchema,
  SubmitLessonQuizBodySchema,
  UpdateAdminCourseBodySchema,
  UpdateCourseBodySchema,
  UpdateLessonBodySchema,
  UpdateSectionBodySchema,
} from '@devstudy/shared';
import * as coursesController from './courses.controller.js';
import { requireAuth } from '../../middlewares/requireAuth.js';
import { optionalAuth } from '../../middlewares/optionalAuth.js';
import { requireRole } from '../../middlewares/requireRole.js';
import { rateLimit } from '../../middlewares/rateLimit.js';
import { env } from '../../config/env.js';
import {
  requireEnrollment,
  requireLessonAccess,
} from '../../middlewares/requireEnrollment.js';
import { validateBody } from '../../middlewares/validate.js';

// ==========================================
// 1. Public & Student Courses Router (/api/v1/courses)
// ==========================================
export const coursesRouter = Router();

coursesRouter.get('/', optionalAuth, coursesController.listCoursesHandler);
coursesRouter.post(
  '/lesson-files/presign',
  requireAuth,
  requireRole('ADMIN'),
  validateBody(AdminLessonFilePresignBodySchema),
  coursesController.presignAdminLessonFileHandler
);
coursesRouter.get(
  '/lesson-files/download',
  requireAuth,
  requireRole('ADMIN'),
  coursesController.downloadAdminLessonFileHandler
);
coursesRouter.get('/:id', optionalAuth, coursesController.getCourseHandler);
coursesRouter.post(
  '/',
  requireAuth,
  requireRole('ADMIN'),
  validateBody(CreateAdminCourseBodySchema),
  coursesController.createAdminCourseHandler
);
coursesRouter.patch(
  '/:id',
  requireAuth,
  requireRole('ADMIN'),
  validateBody(UpdateAdminCourseBodySchema),
  coursesController.updateAdminCourseHandler
);
coursesRouter.get(
  '/:id/lessons/:lessonId/access',
  optionalAuth,
  requireLessonAccess,
  coursesController.getLessonAccessHandler
);
coursesRouter.get(
  '/:id/lessons/:lessonId/asset',
  optionalAuth,
  requireLessonAccess,
  coursesController.getLessonAssetHandler
);
coursesRouter.post(
  '/:id/lessons/:lessonId/quiz-submit',
  requireAuth,
  requireEnrollment,
  validateBody(SubmitLessonQuizBodySchema),
  coursesController.submitLessonQuizHandler
);
coursesRouter.post(
  '/:id/lessons/:lessonId/code-run',
  requireAuth,
  requireEnrollment,
  rateLimit({
    keyPrefix: 'course_code_run',
    windowSeconds: 60,
    maxRequests: env.NODE_ENV === 'test' ? 120 : 20,
  }),
  validateBody(RunLessonCodeBodySchema),
  coursesController.runLessonCodeHandler
);
coursesRouter.post(
  '/:id/lessons/:lessonId/code-submit',
  requireAuth,
  requireEnrollment,
  rateLimit({
    keyPrefix: 'course_code_submit',
    windowSeconds: 60,
    maxRequests: env.NODE_ENV === 'test' ? 120 : 15,
  }),
  validateBody(SubmitLessonCodeBodySchema),
  coursesController.submitLessonCodeHandler
);
coursesRouter.post(
  '/:id/lessons/:lessonId/complete',
  requireAuth,
  requireEnrollment,
  coursesController.completeLessonHandler
);
coursesRouter.get('/:id/ratings', coursesController.listCourseRatingsHandler);
coursesRouter.post(
  '/:id/ratings',
  requireAuth,
  requireEnrollment,
  validateBody(CourseRatingBodySchema),
  coursesController.upsertCourseRatingHandler
);

// ==========================================
// 2. Enrollments Router (/api/v1/enrollments)
// ==========================================
export const enrollmentsRouter = Router();

enrollmentsRouter.get('/me', requireAuth, coursesController.listMyEnrollmentsHandler);

// ==========================================
// 3. Public Certificate Verification Router (/api/v1/certificates)
// ==========================================
export const certificatesRouter = Router();

certificatesRouter.get('/:code', coursesController.getCertificateByCodeHandler);

// ==========================================
// 4. Lecturer Course Management Router (/api/v1/lecturer/courses)
//    Note: Both FREE & PREMIUM Lecturers can author courses (Workflow §1.2)
// ==========================================
export const lecturerCoursesRouter = Router();

lecturerCoursesRouter.use(requireAuth, requireRole('LECTURER', 'ADMIN'));

lecturerCoursesRouter.get('/', coursesController.listLecturerCoursesHandler);
lecturerCoursesRouter.post(
  '/',
  validateBody(CreateCourseBodySchema),
  coursesController.createCourseHandler
);
lecturerCoursesRouter.patch(
  '/:id',
  validateBody(UpdateCourseBodySchema),
  coursesController.updateCourseHandler
);
lecturerCoursesRouter.post(
  '/:id/sections',
  validateBody(CreateSectionBodySchema),
  coursesController.addSectionHandler
);
lecturerCoursesRouter.patch(
  '/:id/sections/:sectionId',
  validateBody(UpdateSectionBodySchema),
  coursesController.updateSectionHandler
);
lecturerCoursesRouter.delete('/:id/sections/:sectionId', coursesController.deleteSectionHandler);

lecturerCoursesRouter.post(
  '/:id/sections/:sectionId/lessons',
  validateBody(CreateLessonBodySchema),
  coursesController.addLessonHandler
);
lecturerCoursesRouter.patch(
  '/:id/lessons/:lessonId',
  validateBody(UpdateLessonBodySchema),
  coursesController.updateLessonHandler
);
lecturerCoursesRouter.delete('/:id/lessons/:lessonId', coursesController.deleteLessonHandler);

lecturerCoursesRouter.post(
  '/:id/presign-video',
  validateBody(LessonPresignUploadBodySchema),
  coursesController.presignVideoHandler
);
lecturerCoursesRouter.patch('/:id/submit', coursesController.submitCourseHandler);

// ==========================================
// 5. Moderator / Admin Course Review Router (/api/v1/admin/courses)
// ==========================================
export const adminCoursesRouter = Router();

adminCoursesRouter.use(requireAuth, requireRole('MODERATOR', 'ADMIN'));

adminCoursesRouter.get('/', coursesController.listAdminCoursesHandler);
adminCoursesRouter.patch('/:id/approve', coursesController.approveCourseHandler);
adminCoursesRouter.patch(
  '/:id/reject',
  validateBody(RejectCourseBodySchema),
  coursesController.rejectCourseHandler
);
