import { Request, Response } from 'express';
import { z } from 'zod';
import {
  LevelSchema,
  QuestionDifficultySchema,
  QuestionTypeSchema,
  StartTopicPracticeSetRequestSchema,
  TopicSchema,
  type PlanTier,
} from '@devstudy/shared';
import { PracticeService } from './practice.service.js';
import { refundQuotaUsage } from '../../middlewares/checkQuota.js';
import { sendError, sendSuccess } from '../../utils/response.js';

const ListQuestionsQuerySchema = z.object({
  topic: TopicSchema.optional(),
  level: LevelSchema.optional(),
  difficulty: QuestionDifficultySchema.optional(),
  type: QuestionTypeSchema.optional(),
  tag: z.string().trim().min(1).max(64).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

const ListAttemptsQuerySchema = z.object({
  topic: TopicSchema.optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
  cursor: z.string().min(1).optional(),
});

export const GenerateGeminiSetBodySchema = z.object({
  goal: z.string().trim().min(3, 'Mục tiêu ôn tập tối thiểu 3 ký tự').max(300),
  topics: z.array(TopicSchema).max(7).optional(),
  level: LevelSchema.optional(),
  count: z.coerce.number().int().min(5).max(15).default(10),
});

export class PracticeController {
  static async getQuota(req: Request, res: Response) {
    try {
      const quota = await PracticeService.getPracticeQuota(
        req.user!.userId,
        req.user!.plan as PlanTier
      );
      return sendSuccess(res, quota);
    } catch (err: any) {
      return sendError(res, err.message || 'Lỗi máy chủ', err.status || 500, err.code, err.details);
    }
  }

  static async startTopicSet(req: Request, res: Response) {
    const parsed = StartTopicPracticeSetRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(
        res,
        'Tham số tạo bộ luyện tập không hợp lệ',
        400,
        'VALIDATION_ERROR',
        parsed.error.format()
      );
    }

    try {
      const result = await PracticeService.startTopicPracticeSet(
        req.user!.userId,
        req.user!.plan as PlanTier,
        parsed.data
      );
      return sendSuccess(res, result);
    } catch (err: any) {
      return sendError(res, err.message || 'Lỗi máy chủ', err.status || 500, err.code, err.details);
    }
  }

  static async listQuestions(req: Request, res: Response) {
    const parsed = ListQuestionsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return sendError(
        res,
        'Tham số lọc câu hỏi không hợp lệ',
        400,
        'VALIDATION_ERROR',
        parsed.error.format()
      );
    }

    try {
      const questions = await PracticeService.listQuestions(parsed.data);
      return sendSuccess(res, questions, 200, { total: questions.length });
    } catch (err: any) {
      return sendError(res, err.message || 'Lỗi máy chủ', err.status || 500, err.code, err.details);
    }
  }

  static async generateGeminiSet(req: Request, res: Response) {
    const parsed = GenerateGeminiSetBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(
        res,
        'Tham số tạo bộ đề Gemini không hợp lệ',
        400,
        'VALIDATION_ERROR',
        parsed.error.format()
      );
    }

    try {
      const userId = req.user!.userId;
      const result = await PracticeService.generateGeminiSet(userId, parsed.data);
      return sendSuccess(res, result, 201);
    } catch (err: any) {
      if (req.user?.userId) {
        await refundQuotaUsage('ai_questions', req.user.userId);
      }
      return sendError(res, err.message || 'Lỗi máy chủ', err.status || 500, err.code, err.details);
    }
  }

  static async submitAttempt(req: Request, res: Response) {
    try {
      const userId = req.user!.userId;
      const result = await PracticeService.submitAttempt(userId, req.body);
      return sendSuccess(res, result, 201);
    } catch (err: any) {
      return sendError(res, err.message || 'Lỗi máy chủ', err.status || 500, err.code, err.details);
    }
  }

  static async listAttempts(req: Request, res: Response) {
    const parsed = ListAttemptsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return sendError(
        res,
        'Tham số truy vấn lịch sử không hợp lệ',
        400,
        'VALIDATION_ERROR',
        parsed.error.format()
      );
    }

    try {
      const userId = req.user!.userId;
      const result = await PracticeService.listAttempts(userId, parsed.data);
      return sendSuccess(res, result.items, 200, {
        limit: parsed.data.limit ?? 20,
        hasNext: result.hasNext,
        cursor: result.nextCursor,
      });
    } catch (err: any) {
      return sendError(res, err.message || 'Lỗi máy chủ', err.status || 500, err.code, err.details);
    }
  }

  static async getAttemptById(req: Request, res: Response) {
    try {
      const userId = req.user!.userId;
      const attemptId = req.params.id as string;
      const result = await PracticeService.getAttemptById(userId, attemptId);
      return sendSuccess(res, result);
    } catch (err: any) {
      return sendError(res, err.message || 'Lỗi máy chủ', err.status || 500, err.code, err.details);
    }
  }

  static async getSkillProfiles(req: Request, res: Response) {
    try {
      const userId = req.user!.userId;
      const profiles = await PracticeService.getSkillProfiles(userId);
      return sendSuccess(res, profiles);
    } catch (err: any) {
      return sendError(res, err.message || 'Lỗi máy chủ', err.status || 500, err.code, err.details);
    }
  }
}
