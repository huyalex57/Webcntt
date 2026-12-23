import { z } from 'zod';
import { PlanTierSchema } from './auth';

export const ChatMessageRoleSchema = z.enum(['USER', 'ASSISTANT']);
export type ChatMessageRole = z.infer<typeof ChatMessageRoleSchema>;

export const ChatPageContextSchema = z.object({
  path: z.string().trim().min(1).max(200),
  pageTitle: z.string().trim().max(160).optional(),
  entityId: z.string().trim().max(80).optional(),
});
export type ChatPageContext = z.infer<typeof ChatPageContextSchema>;

export const CreateChatConversationRequestSchema = z.object({
  title: z.string().trim().min(1, 'Tiêu đề không được để trống').max(120, 'Tiêu đề tối đa 120 ký tự').optional(),
  contextPath: z.string().trim().max(200).optional(),
});
export type CreateChatConversationRequest = z.infer<typeof CreateChatConversationRequestSchema>;

export const UpdateChatConversationRequestSchema = z.object({
  title: z.string().trim().min(1, 'Tiêu đề không được để trống').max(120, 'Tiêu đề tối đa 120 ký tự'),
});
export type UpdateChatConversationRequest = z.infer<typeof UpdateChatConversationRequestSchema>;

export const SendChatMessageRequestSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, 'Tin nhắn không được để trống')
    .max(4000, 'Tin nhắn tối đa 4000 ký tự'),
  conversationId: z.string().trim().min(1).optional(),
  context: ChatPageContextSchema.optional(),
});
export type SendChatMessageRequest = z.infer<typeof SendChatMessageRequestSchema>;

export const ChatMessageDtoSchema = z.object({
  id: z.string(),
  conversationId: z.string(),
  role: ChatMessageRoleSchema,
  content: z.string(),
  modelName: z.string().nullable(),
  createdAt: z.string(),
});
export type ChatMessageDto = z.infer<typeof ChatMessageDtoSchema>;

export const ChatConversationSummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  contextPath: z.string().nullable(),
  lastMessagePreview: z.string().nullable(),
  messageCount: z.number().int().nonnegative(),
  lastMessageAt: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ChatConversationSummary = z.infer<typeof ChatConversationSummarySchema>;

export const ChatConversationDetailSchema = z.object({
  id: z.string(),
  title: z.string(),
  contextPath: z.string().nullable(),
  lastMessageAt: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  messages: z.array(ChatMessageDtoSchema),
});
export type ChatConversationDetail = z.infer<typeof ChatConversationDetailSchema>;

export const ChatQuotaSnapshotSchema = z.object({
  feature: z.literal('ai_chat'),
  plan: PlanTierSchema,
  used: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  remaining: z.number().int().nonnegative(),
  isUnlimited: z.boolean(),
});
export type ChatQuotaSnapshot = z.infer<typeof ChatQuotaSnapshotSchema>;

export const SendChatMessageResponseSchema = z.object({
  conversation: ChatConversationSummarySchema,
  userMessage: ChatMessageDtoSchema,
  assistantMessage: ChatMessageDtoSchema,
  quota: ChatQuotaSnapshotSchema,
});
export type SendChatMessageResponse = z.infer<typeof SendChatMessageResponseSchema>;
