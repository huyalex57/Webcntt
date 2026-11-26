import { Router, Request, Response, NextFunction } from 'express';
import { ResourcesController } from './resources.controller.js';
import { requireAuth } from '../../middlewares/requireAuth.js';
import { validateBody } from '../../middlewares/validate.js';
import { verifyAccessToken } from '../../utils/token.js';
import {
  CreateResourceSchema,
  CreateReviewSchema,
  PresignUploadInputSchema,
  ReportResourceSchema,
} from '@devstudy/shared';

function optionalAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    try {
      const token = authHeader.split(' ')[1];
      req.user = verifyAccessToken(token);
    } catch {
      // Bỏ qua lỗi token cho optional auth
    }
  }
  next();
}

export const resourcesRouter = Router();

// 1. Xem danh sách & tìm kiếm tài liệu (Full-Text Search, Lọc, Cursor pagination)
resourcesRouter.get('/', optionalAuth, ResourcesController.getResources);

// 2. Yêu cầu Presigned URL upload trực tiếp S3/MinIO
resourcesRouter.post(
  '/presign-upload',
  requireAuth,
  validateBody(PresignUploadInputSchema),
  ResourcesController.presignUpload
);

// 3. Đóng góp tài liệu mới (Mặc định PENDING)
resourcesRouter.post(
  '/',
  requireAuth,
  validateBody(CreateResourceSchema),
  ResourcesController.createResource
);

// 4. Chi tiết tài liệu (Guest xem được; tải file yêu cầu đăng nhập)
resourcesRouter.get('/:id', optionalAuth, ResourcesController.getResourceById);

// 5. Bookmark tài liệu
resourcesRouter.post('/:id/bookmark', requireAuth, ResourcesController.bookmark);

// 6. Đánh giá tài liệu
resourcesRouter.post(
  '/:id/reviews',
  requireAuth,
  validateBody(CreateReviewSchema),
  ResourcesController.createReview
);

// 7. Báo cáo vi phạm
resourcesRouter.post(
  '/:id/report',
  requireAuth,
  validateBody(ReportResourceSchema),
  ResourcesController.createReport
);
