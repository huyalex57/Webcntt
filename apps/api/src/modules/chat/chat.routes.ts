import { Router } from 'express';
import {
  CreateChatConversationRequestSchema,
  SendChatMessageRequestSchema,
  UpdateChatConversationRequestSchema,
} from '@devstudy/shared';
import { requireAuth } from '../../middlewares/requireAuth.js';
import { rateLimit } from '../../middlewares/rateLimit.js';
import { checkQuota } from '../../middlewares/checkQuota.js';
import { validateBody } from '../../middlewares/validate.js';
import { ChatController } from './chat.controller.js';

export const chatRouter = Router();

chatRouter.get('/quota', requireAuth, ChatController.getQuota);

chatRouter.get('/conversations', requireAuth, ChatController.listConversations);
chatRouter.post(
  '/conversations',
  requireAuth,
  validateBody(CreateChatConversationRequestSchema),
  ChatController.createConversation
);
chatRouter.get('/conversations/:id', requireAuth, ChatController.getConversationById);
chatRouter.patch(
  '/conversations/:id',
  requireAuth,
  validateBody(UpdateChatConversationRequestSchema),
  ChatController.renameConversation
);
chatRouter.delete('/conversations/:id', requireAuth, ChatController.deleteConversation);

chatRouter.post(
  '/messages',
  requireAuth,
  rateLimit({
    keyPrefix: 'ai_chat',
    windowSeconds: 60,
    maxRequests: 15,
  }),
  validateBody(SendChatMessageRequestSchema),
  checkQuota('ai_chat'),
  ChatController.sendMessage
);
