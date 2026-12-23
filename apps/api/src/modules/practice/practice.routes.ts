import { Router } from 'express';
import { SubmitPracticeAttemptRequestSchema } from '@devstudy/shared';
import { requireAuth } from '../../middlewares/requireAuth.js';
import { rateLimit } from '../../middlewares/rateLimit.js';
import { checkQuota } from '../../middlewares/checkQuota.js';
import { validateBody } from '../../middlewares/validate.js';
import { GenerateGeminiSetBodySchema, PracticeController } from './practice.controller.js';

export const practiceRouter = Router();

practiceRouter.get('/questions', requireAuth, PracticeController.listQuestions);
practiceRouter.post(
  '/gemini-set',
  requireAuth,
  rateLimit({
    keyPrefix: 'practice_gemini',
    windowSeconds: 60,
    maxRequests: 10,
  }),
  validateBody(GenerateGeminiSetBodySchema),
  checkQuota('ai_questions'),
  PracticeController.generateGeminiSet
);
practiceRouter.post(
  '/attempts',
  requireAuth,
  validateBody(SubmitPracticeAttemptRequestSchema),
  PracticeController.submitAttempt
);
practiceRouter.get('/attempts', requireAuth, PracticeController.listAttempts);
practiceRouter.get('/attempts/:id', requireAuth, PracticeController.getAttemptById);
practiceRouter.get('/skill-profiles', requireAuth, PracticeController.getSkillProfiles);
