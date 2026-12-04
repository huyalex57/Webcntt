import { Router } from 'express';
import {
  AdminChangePlanBodySchema,
  AdminChangeRoleBodySchema,
  AdminChangeStatusBodySchema,
} from '@devstudy/shared';
import * as adminController from './admin.controller.js';
import { requireAuth } from '../../middlewares/requireAuth.js';
import { requireRole } from '../../middlewares/requireRole.js';
import { validateBody } from '../../middlewares/validate.js';

export const adminRouter = Router();

adminRouter.use(requireAuth, requireRole('ADMIN'));

adminRouter.get('/users', adminController.listUsersHandler);
adminRouter.patch(
  '/users/:id/role',
  validateBody(AdminChangeRoleBodySchema),
  adminController.changeUserRoleHandler
);
adminRouter.patch(
  '/users/:id/status',
  validateBody(AdminChangeStatusBodySchema),
  adminController.changeUserStatusHandler
);
adminRouter.patch(
  '/users/:id/plan',
  validateBody(AdminChangePlanBodySchema),
  adminController.changeUserPlanHandler
);

adminRouter.get('/audit-logs', adminController.listAuditLogsHandler);
