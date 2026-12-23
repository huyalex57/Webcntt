import { Request, Response } from 'express';
import { PlanTier } from '@prisma/client';
import { z } from 'zod';
import { sendError, sendSuccess } from '../../utils/response.js';
import { ChatService } from './chat.service.js';

const ListConversationsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

function handleChatError(res: Response, err: any, fallbackMessage: string) {
  if (err && typeof err.status === 'number') {
    return sendError(res, err.message, err.status, err.code, err.details);
  }
  console.error(fallbackMessage, err);
  return sendError(res, fallbackMessage, 500, 'INTERNAL_ERROR');
}

export class ChatController {
  static async getQuota(req: Request, res: Response) {
    try {
      const quota = await ChatService.getQuota(req.user!.userId, req.user!.plan as PlanTier);
      return sendSuccess(res, quota);
    } catch (err) {
      return handleChatError(res, err, 'Lỗi tải thông tin hạn mức Trợ lý AI');
    }
  }

  static async listConversations(req: Request, res: Response) {
    const parsed = ListConversationsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return sendError(
        res,
        'Tham số truy vấn danh sách hội thoại không hợp lệ',
        400,
        'VALIDATION_ERROR',
        parsed.error.format()
      );
    }

    try {
      const items = await ChatService.listConversations(req.user!.userId, parsed.data.limit);
      return sendSuccess(res, items, 200, { total: items.length });
    } catch (err) {
      return handleChatError(res, err, 'Lỗi tải danh sách cuộc trò chuyện');
    }
  }

  static async createConversation(req: Request, res: Response) {
    try {
      const created = await ChatService.createConversation(req.user!.userId, req.body);
      return sendSuccess(res, created, 201);
    } catch (err) {
      return handleChatError(res, err, 'Lỗi tạo cuộc trò chuyện mới');
    }
  }

  static async getConversationById(req: Request, res: Response) {
    try {
      const detail = await ChatService.getConversationById(
        req.user!.userId,
        String(req.params.id)
      );
      return sendSuccess(res, detail);
    } catch (err) {
      return handleChatError(res, err, 'Lỗi tải chi tiết cuộc trò chuyện');
    }
  }

  static async renameConversation(req: Request, res: Response) {
    try {
      const updated = await ChatService.renameConversation(
        req.user!.userId,
        String(req.params.id),
        req.body.title
      );
      return sendSuccess(res, updated);
    } catch (err) {
      return handleChatError(res, err, 'Lỗi cập nhật tiêu đề cuộc trò chuyện');
    }
  }

  static async deleteConversation(req: Request, res: Response) {
    try {
      const result = await ChatService.deleteConversation(
        req.user!.userId,
        String(req.params.id)
      );
      return sendSuccess(res, result);
    } catch (err) {
      return handleChatError(res, err, 'Lỗi xoá cuộc trò chuyện');
    }
  }

  static async sendMessage(req: Request, res: Response) {
    try {
      const result = await ChatService.sendMessage(
        req.user!.userId,
        req.user!.plan as PlanTier,
        req.user!.role,
        req.body,
        req.quota
      );
      return sendSuccess(res, result, 201);
    } catch (err) {
      return handleChatError(res, err, 'Lỗi gửi tin nhắn tới Trợ lý AI Gemini');
    }
  }
}
