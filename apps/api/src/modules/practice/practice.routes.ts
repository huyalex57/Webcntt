import { Router } from 'express';
import { SubmitPracticeAttemptRequestSchema } from '@devstudy/shared';
import { checkQuota } from '../../middlewares/checkQuota.js';
import { rateLimit } from '../../middlewares/rateLimit.js';
import { requireAuth } from '../../middlewares/requireAuth.js';
import { validateBody } from '../../middlewares/validate.js';
import { GenerateGeminiSetBodySchema, PracticeController } from './practice.controller.js';

export const practiceRouter = Router();

practiceRouter.get('/quota', requireAuth, PracticeController.getQuota);
practiceRouter.post('/topic-set', requireAuth, PracticeController.startTopicSet);
practiceRouter.get('/questions', requireAuth, PracticeController.listQuestions);
practiceRouter.post(
  '/gemini-set',
  requireAuth,
  rateLimit({
    keyPrefix: 'practice_gemini_set',
    windowSeconds: 60,
    maxRequests: 5,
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
