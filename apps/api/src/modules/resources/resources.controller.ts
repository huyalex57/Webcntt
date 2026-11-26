import { Request, Response } from 'express';
import { ResourcesService, ResourceServiceError } from './resources.service.js';
import { sendError, sendSuccess } from '../../utils/response.js';
import { ResourceQuerySchema } from '@devstudy/shared';

export class ResourcesController {
  static async getResources(req: Request, res: Response) {
    try {
      const parsed = ResourceQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        return sendError(res, 'Tham số tìm kiếm không hợp lệ', 400, 'INVALID_QUERY', parsed.error.format());
      }

      const result = await ResourcesService.getResources(parsed.data, req.user?.userId);
      return sendSuccess(res, result.items, 200, result.pagination);
    } catch (err: any) {
      if (err instanceof ResourceServiceError) {
        return sendError(res, err.message, err.statusCode, err.code, err.details);
      }
      return sendError(res, err.message || 'Lỗi lấy danh sách tài liệu', 500);
    }
  }

  static async getResourceById(req: Request, res: Response) {
    try {
      const id = String(req.params.id);
      const result = await ResourcesService.getResourceById(id, req.user);
      return sendSuccess(res, result);
    } catch (err: any) {
      if (err instanceof ResourceServiceError) {
        return sendError(res, err.message, err.statusCode, err.code, err.details);
      }
      return sendError(res, err.message || 'Lỗi lấy chi tiết tài liệu', 500);
    }
  }

  static async presignUpload(req: Request, res: Response) {
    try {
      const userId = req.user!.userId;
      const result = await ResourcesService.requestPresignedUpload(req.body, userId);
      return sendSuccess(res, result);
    } catch (err: any) {
      if (err instanceof ResourceServiceError) {
        return sendError(res, err.message, err.statusCode, err.code, err.details);
      }
      return sendError(res, err.message || 'Lỗi tạo liên kết upload', 400);
    }
  }

  static async createResource(req: Request, res: Response) {
    try {
      const authorId = req.user!.userId;
      const result = await ResourcesService.createResource(req.body, authorId);
      return sendSuccess(res, result, 201);
    } catch (err: any) {
      if (err instanceof ResourceServiceError) {
        return sendError(res, err.message, err.statusCode, err.code, err.details);
      }
      return sendError(res, err.message || 'Lỗi đóng góp tài liệu', 500);
    }
  }

  static async bookmark(req: Request, res: Response) {
    try {
      const id = String(req.params.id);
      const userId = req.user!.userId;
      const result = await ResourcesService.toggleBookmark(id, userId);
      return sendSuccess(res, result);
    } catch (err: any) {
      if (err instanceof ResourceServiceError) {
        return sendError(res, err.message, err.statusCode, err.code, err.details);
      }
      return sendError(res, err.message || 'Lỗi thao tác bookmark', 500);
    }
  }

  static async createReview(req: Request, res: Response) {
    try {
      const id = String(req.params.id);
      const userId = req.user!.userId;
      const result = await ResourcesService.createReview(id, userId, req.body);
      return sendSuccess(res, result, 201);
    } catch (err: any) {
      if (err instanceof ResourceServiceError) {
        return sendError(res, err.message, err.statusCode, err.code, err.details);
      }
      return sendError(res, err.message || 'Lỗi đánh giá tài liệu', 500);
    }
  }

  static async createReport(req: Request, res: Response) {
    try {
      const id = String(req.params.id);
      const reporterId = req.user!.userId;
      const result = await ResourcesService.createReport(id, reporterId, req.body);
      return sendSuccess(res, result, 201);
    } catch (err: any) {
      if (err instanceof ResourceServiceError) {
        return sendError(res, err.message, err.statusCode, err.code, err.details);
      }
      return sendError(res, err.message || 'Lỗi báo cáo vi phạm', 500);
    }
  }
}
