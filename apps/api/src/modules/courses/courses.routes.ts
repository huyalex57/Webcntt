import { Router } from 'express';
import { CreateCourseBodySchema } from '@devstudy/shared';
import * as coursesController from './courses.controller.js';
import { requireAuth } from '../../middlewares/requireAuth.js';
import { requireRole } from '../../middlewares/requireRole.js';
import { validateBody } from '../../middlewares/validate.js';

export const coursesRouter = Router();

coursesRouter.get('/', coursesController.listCoursesHandler);
coursesRouter.get('/:id', coursesController.getCourseHandler);
coursesRouter.post(
  '/',
  requireAuth,
  requireRole('ADMIN'),
  validateBody(CreateCourseBodySchema),
  coursesController.createCourseHandler
);
