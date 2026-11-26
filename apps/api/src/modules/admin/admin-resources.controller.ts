import { Request, Response } from 'express';
import { AdminResourcesService } from './admin-resources.service.js';
import { ResourceServiceError } from '../resources/resources.service.js';
import { sendError, sendSuccess } from '../../utils/response.js';
import { ResourceStatus } from '@prisma/client';

export class AdminResourcesController {
  static async getQueue(req: Request, res: Response) {
    try {
      const status = (req.query.status as ResourceStatus) || 'PENDING';
      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;

      const result = await AdminResourcesService.getQueue(status, page, limit);
      return sendSuccess(res, result.items, 200, result.pagination);
    } catch (err: any) {
      if (err instanceof ResourceServiceError) {
        return sendError(res, err.message, err.statusCode, err.code, err.details);
      }
      return sendError(res, err.message || 'Lỗi lấy hàng đợi kiểm duyệt', 500);
    }
  }

  static async approve(req: Request, res: Response) {
    try {
      const id = String(req.params.id);
      const reviewerId = req.user!.userId;
      const ipAddress = req.ip || req.socket.remoteAddress;
      const uaHeader = req.headers['user-agent'];
      const userAgent = Array.isArray(uaHeader) ? uaHeader[0] : uaHeader;

      const result = await AdminResourcesService.approveResource(id, reviewerId, ipAddress, userAgent);
      return sendSuccess(res, result);
    } catch (err: any) {
      if (err instanceof ResourceServiceError) {
        return sendError(res, err.message, err.statusCode, err.code, err.details);
      }
      return sendError(res, err.message || 'Lỗi duyệt tài liệu', 500);
    }
  }

  static async reject(req: Request, res: Response) {
    try {
      const id = String(req.params.id);
      const reviewerId = req.user!.userId;
      const { reason } = req.body;
      const ipAddress = req.ip || req.socket.remoteAddress;
      const uaHeader = req.headers['user-agent'];
      const userAgent = Array.isArray(uaHeader) ? uaHeader[0] : uaHeader;

      const result = await AdminResourcesService.rejectResource(id, reviewerId, reason, ipAddress, userAgent);
      return sendSuccess(res, result);
    } catch (err: any) {
      if (err instanceof ResourceServiceError) {
        return sendError(res, err.message, err.statusCode, err.code, err.details);
      }
      return sendError(res, err.message || 'Lỗi từ chối tài liệu', 500);
    }
  }
}
