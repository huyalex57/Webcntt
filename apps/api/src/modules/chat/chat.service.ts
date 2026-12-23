import { ChatMessageRole, PlanTier } from '@prisma/client';
import {
  PREMIUM_AI_QUOTA_PER_DAY,
  type ChatConversationDetail,
  type ChatConversationSummary,
  type ChatMessageDto,
  type ChatPageContext,
  type ChatQuotaSnapshot,
  type CreateChatConversationRequest,
  type SendChatMessageRequest,
  type SendChatMessageResponse,
} from '@devstudy/shared';
import { prisma } from '../../config/prisma.js';
import { getQuotaUsage, refundQuotaUsage } from '../../middlewares/checkQuota.js';
import { GeminiChatService, type EnrichedChatContext } from './gemini-chat.service.js';

function buildConversationTitle(content: string): string {
  const singleLine = content.replace(/\s+/g, ' ').trim();
  if (!singleLine) return 'Cuộc trò chuyện mới';
  if (singleLine.length <= 60) return singleLine;
  return `${singleLine.slice(0, 57).trimEnd()}…`;
}

function buildMessagePreview(content: string | null | undefined): string | null {
  if (!content) return null;
  const cleaned = content
    .replace(/```[\s\S]*?```/g, '[mã nguồn]')
    .replace(/[#*_`>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;
  return cleaned.length <= 120 ? cleaned : `${cleaned.slice(0, 117).trimEnd()}…`;
}

function serializeMessage(msg: {
  id: string;
  conversationId: string;
  role: ChatMessageRole;
  content: string;
  modelName: string | null;
  createdAt: Date;
}): ChatMessageDto {
  return {
    id: msg.id,
    conversationId: msg.conversationId,
    role: msg.role,
    content: msg.content,
    modelName: msg.modelName,
    createdAt: msg.createdAt.toISOString(),
  };
}

function formatQuotaSnapshot(
  plan: PlanTier,
  usage: { used: number; limit: number; remaining: number }
): ChatQuotaSnapshot {
  const isUnlimited = plan === PlanTier.PREMIUM || usage.limit >= PREMIUM_AI_QUOTA_PER_DAY;
  return {
    feature: 'ai_chat',
    plan,
    used: usage.used,
    limit: usage.limit,
    remaining: usage.remaining,
    isUnlimited,
  };
}

async function enrichPageContext(context?: ChatPageContext): Promise<EnrichedChatContext | null> {
  if (!context?.path) return null;

  const enriched: EnrichedChatContext = {
    path: context.path,
    pageTitle: context.pageTitle,
  };

  try {
    const courseMatch = context.path.match(/^\/courses\/([^/?#]+)/);
    const resourceMatch = context.path.match(/^\/resources\/([^/?#]+)/);

    if (courseMatch?.[1] || (context.path.startsWith('/courses/') && context.entityId)) {
      const courseId = context.entityId || courseMatch?.[1];
      if (courseId) {
        const course = await prisma.course.findUnique({
          where: { id: courseId },
          select: { title: true, description: true },
        });
        if (course) {
          enriched.entityType = 'COURSE';
          enriched.entityTitle = course.title;
          enriched.entitySummary = course.description.slice(0, 220);
        }
      }
    } else if (resourceMatch?.[1] || (context.path.startsWith('/resources/') && context.entityId)) {
      const resourceId = context.entityId || resourceMatch?.[1];
      if (resourceId) {
        const resource = await prisma.resource.findUnique({
          where: { id: resourceId },
          select: { title: true, description: true },
        });
        if (resource) {
          enriched.entityType = 'RESOURCE';
          enriched.entityTitle = resource.title;
          enriched.entitySummary = resource.description.slice(0, 220);
        }
      }
    }
  } catch {
    // Non-critical context enrichment failure should not block chatting
  }

  return enriched;
}

export class ChatService {
  static async getQuota(userId: string, plan: PlanTier): Promise<ChatQuotaSnapshot> {
    const usage = await getQuotaUsage('ai_chat', userId, plan);
    return formatQuotaSnapshot(plan, usage);
  }

  static async listConversations(
    userId: string,
    limit: number = 30
  ): Promise<ChatConversationSummary[]> {
    const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 50);

    const conversations = await prisma.chatConversation.findMany({
      where: { userId },
      orderBy: { lastMessageAt: 'desc' },
      take: safeLimit,
      include: {
        _count: { select: { messages: true } },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { content: true },
        },
      },
    });

    return conversations.map((conv) => ({
      id: conv.id,
      title: conv.title,
      contextPath: conv.contextPath,
      lastMessagePreview: buildMessagePreview(conv.messages[0]?.content),
      messageCount: conv._count.messages,
      lastMessageAt: conv.lastMessageAt.toISOString(),
      createdAt: conv.createdAt.toISOString(),
      updatedAt: conv.updatedAt.toISOString(),
    }));
  }

  static async getConversationById(
    userId: string,
    conversationId: string
  ): Promise<ChatConversationDetail> {
    const conv = await prisma.chatConversation.findFirst({
      where: { id: conversationId, userId },
      include: {
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 100,
        },
      },
    });

    if (!conv) {
      throw {
        status: 404,
        code: 'CONVERSATION_NOT_FOUND',
        message: 'Không tìm thấy cuộc trò chuyện',
      };
    }

    const orderedMessages = [...conv.messages].reverse();

    return {
      id: conv.id,
      title: conv.title,
      contextPath: conv.contextPath,
      lastMessageAt: conv.lastMessageAt.toISOString(),
      createdAt: conv.createdAt.toISOString(),
      updatedAt: conv.updatedAt.toISOString(),
      messages: orderedMessages.map(serializeMessage),
    };
  }

  static async createConversation(
    userId: string,
    input: CreateChatConversationRequest
  ): Promise<ChatConversationSummary> {
    const created = await prisma.chatConversation.create({
      data: {
        userId,
        title: input.title?.trim() || 'Cuộc trò chuyện mới',
        contextPath: input.contextPath?.trim() || null,
      },
    });

    return {
      id: created.id,
      title: created.title,
      contextPath: created.contextPath,
      lastMessagePreview: null,
      messageCount: 0,
      lastMessageAt: created.lastMessageAt.toISOString(),
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
    };
  }

  static async renameConversation(
    userId: string,
    conversationId: string,
    title: string
  ): Promise<ChatConversationSummary> {
    const existing = await prisma.chatConversation.findFirst({
      where: { id: conversationId, userId },
      include: {
        _count: { select: { messages: true } },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { content: true },
        },
      },
    });

    if (!existing) {
      throw {
        status: 404,
        code: 'CONVERSATION_NOT_FOUND',
        message: 'Không tìm thấy cuộc trò chuyện',
      };
    }

    const updated = await prisma.chatConversation.update({
      where: { id: conversationId },
      data: { title: title.trim() },
    });

    return {
      id: updated.id,
      title: updated.title,
      contextPath: updated.contextPath,
      lastMessagePreview: buildMessagePreview(existing.messages[0]?.content),
      messageCount: existing._count.messages,
      lastMessageAt: updated.lastMessageAt.toISOString(),
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  static async deleteConversation(userId: string, conversationId: string): Promise<{ id: string; deleted: true }> {
    const existing = await prisma.chatConversation.findFirst({
      where: { id: conversationId, userId },
      select: { id: true },
    });

    if (!existing) {
      throw {
        status: 404,
        code: 'CONVERSATION_NOT_FOUND',
        message: 'Không tìm thấy cuộc trò chuyện',
      };
    }

    await prisma.chatConversation.delete({ where: { id: conversationId } });
    return { id: conversationId, deleted: true };
  }

  static async sendMessage(
    userId: string,
    plan: PlanTier,
    userRole: string,
    input: SendChatMessageRequest,
    preConsumedQuota?: { used: number; limit: number; remaining: number }
  ): Promise<SendChatMessageResponse> {
    try {
      let existingConversation: {
        id: string;
        title: string;
        contextPath: string | null;
        lastInteractionId: string | null;
        _count: { messages: number };
      } | null = null;
      let history: Array<{ role: 'USER' | 'ASSISTANT'; content: string }> = [];

      if (input.conversationId) {
        const found = await prisma.chatConversation.findFirst({
          where: { id: input.conversationId, userId },
          include: {
            _count: { select: { messages: true } },
            messages: {
              orderBy: { createdAt: 'desc' },
              take: 12,
              select: { role: true, content: true },
            },
          },
        });

        if (!found) {
          throw {
            status: 404,
            code: 'CONVERSATION_NOT_FOUND',
            message: 'Không tìm thấy cuộc trò chuyện để tiếp tục',
          };
        }

        existingConversation = found;
        history = [...found.messages].reverse().map((m) => ({
          role: m.role,
          content: m.content,
        }));
      }

      const enrichedContext = await enrichPageContext(input.context);

      const generated = await GeminiChatService.generateReply({
        userMessage: input.content,
        history,
        previousInteractionId: existingConversation?.lastInteractionId ?? null,
        context: enrichedContext,
        userRole,
      });

      const userMsgTime = new Date();
      const assistantMsgTime = new Date(userMsgTime.getTime() + 1);
      const shouldAutoTitle =
        !existingConversation ||
        (existingConversation._count.messages === 0 &&
          existingConversation.title === 'Cuộc trò chuyện mới');

      const saved = await prisma.$transaction(async (tx) => {
        const conversation = existingConversation
          ? await tx.chatConversation.update({
              where: { id: existingConversation.id },
              data: {
                ...(shouldAutoTitle ? { title: buildConversationTitle(input.content) } : {}),
                ...(input.context?.path ? { contextPath: input.context.path } : {}),
                lastInteractionId: generated.interactionId,
                lastMessageAt: assistantMsgTime,
              },
            })
          : await tx.chatConversation.create({
              data: {
                userId,
                title: buildConversationTitle(input.content),
                contextPath: input.context?.path ?? null,
                lastInteractionId: generated.interactionId,
                lastMessageAt: assistantMsgTime,
              },
            });

        const userMessage = await tx.chatMessage.create({
          data: {
            conversationId: conversation.id,
            role: ChatMessageRole.USER,
            content: input.content,
            createdAt: userMsgTime,
          },
        });

        const assistantMessage = await tx.chatMessage.create({
          data: {
            conversationId: conversation.id,
            role: ChatMessageRole.ASSISTANT,
            content: generated.replyText,
            modelName: generated.modelName,
            promptTokens: generated.promptTokens,
            completionTokens: generated.completionTokens,
            latencyMs: generated.latencyMs,
            createdAt: assistantMsgTime,
          },
        });

        await tx.aiUsage.create({
          data: {
            userId,
            feature: 'ai_chat',
            modelName: generated.modelName,
            promptTokens: generated.promptTokens,
            completionTokens: generated.completionTokens,
            latencyMs: generated.latencyMs,
          },
        });

        const messageCount = await tx.chatMessage.count({
          where: { conversationId: conversation.id },
        });

        return { conversation, userMessage, assistantMessage, messageCount };
      });

      const quota = preConsumedQuota
        ? formatQuotaSnapshot(plan, preConsumedQuota)
        : await this.getQuota(userId, plan);

      return {
        conversation: {
          id: saved.conversation.id,
          title: saved.conversation.title,
          contextPath: saved.conversation.contextPath,
          lastMessagePreview: buildMessagePreview(saved.assistantMessage.content),
          messageCount: saved.messageCount,
          lastMessageAt: saved.conversation.lastMessageAt.toISOString(),
          createdAt: saved.conversation.createdAt.toISOString(),
          updatedAt: saved.conversation.updatedAt.toISOString(),
        },
        userMessage: serializeMessage(saved.userMessage),
        assistantMessage: serializeMessage(saved.assistantMessage),
        quota,
      };
    } catch (err) {
      await refundQuotaUsage('ai_chat', userId);
      throw err;
    }
  }
}
