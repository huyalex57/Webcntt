import { Router } from 'express';
import { AdminResourcesController } from './admin-resources.controller.js';
import { requireAuth } from '../../middlewares/requireAuth.js';
import { requireRole } from '../../middlewares/requireRole.js';
import { validateBody } from '../../middlewares/validate.js';
import { RejectResourceSchema } from '@devstudy/shared';

export const adminResourcesRouter = Router();

// Toàn bộ route admin/resources yêu cầu vai trò MODERATOR hoặc ADMIN
adminResourcesRouter.use(requireAuth, requireRole('MODERATOR', 'ADMIN'));

// 1. Lấy danh sách hàng đợi kiểm duyệt (mặc định status=PENDING)
adminResourcesRouter.get('/', AdminResourcesController.getQueue);

// 2. Phê duyệt tài liệu -> chuyển PUBLISHED & ghi AuditLog
adminResourcesRouter.patch('/:id/approve', AdminResourcesController.approve);

// 3. Từ chối tài liệu -> chuyển REJECTED, ghi lý do & AuditLog
adminResourcesRouter.patch(
  '/:id/reject',
  validateBody(RejectResourceSchema),
  AdminResourcesController.reject
);
