import {
  FREE_AI_QUOTA_PER_DAY,
  PREMIUM_AI_QUOTA_PER_DAY,
  type ChatConversationDetail,
  type ChatConversationSummary,
  type ChatMessageDto,
  type ChatQuotaSnapshot,
  type CreateChatConversationRequest,
  type PlanTier,
  type SendChatMessageRequest,
  type SendChatMessageResponse,
} from '@devstudy/shared';
import { loadJSON, saveJSON } from '../utils';
import { delay } from './common';

interface MockConversationStore {
  conversations: ChatConversationDetail[];
}

function convKey(userId: string): string {
  return `mock-chat-conversations:${userId}`;
}

function quotaKey(userId: string): string {
  const today = new Date().toISOString().slice(0, 10);
  return `mock-chat-quota:${userId}:${today}`;
}

function readStore(userId: string): MockConversationStore {
  return loadJSON<MockConversationStore>(convKey(userId), { conversations: [] });
}

function writeStore(userId: string, store: MockConversationStore): void {
  saveJSON(convKey(userId), store);
}

function toSummary(conv: ChatConversationDetail): ChatConversationSummary {
  const last = conv.messages[conv.messages.length - 1];
  const preview = last
    ? last.content.replace(/```[\s\S]*?```/g, '[mã nguồn]').replace(/\s+/g, ' ').trim().slice(0, 120)
    : null;
  return {
    id: conv.id,
    title: conv.title,
    contextPath: conv.contextPath,
    lastMessagePreview: preview,
    messageCount: conv.messages.length,
    lastMessageAt: conv.lastMessageAt,
    createdAt: conv.createdAt,
    updatedAt: conv.updatedAt,
  };
}

export async function mockGetChatQuota(userId: string, plan: PlanTier): Promise<ChatQuotaSnapshot> {
  await delay(120);
  const limit = plan === 'PREMIUM' ? PREMIUM_AI_QUOTA_PER_DAY : FREE_AI_QUOTA_PER_DAY;
  const used = loadJSON<number>(quotaKey(userId), 0);
  return {
    feature: 'ai_chat',
    plan,
    used: Math.min(used, limit),
    limit,
    remaining: Math.max(0, limit - used),
    isUnlimited: plan === 'PREMIUM',
  };
}

export async function mockListChatConversations(userId: string): Promise<ChatConversationSummary[]> {
  await delay(120);
  const store = readStore(userId);
  return [...store.conversations]
    .sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime())
    .map(toSummary);
}

export async function mockGetChatConversation(
  userId: string,
  conversationId: string
): Promise<ChatConversationDetail> {
  await delay(120);
  const store = readStore(userId);
  const found = store.conversations.find((c) => c.id === conversationId);
  if (!found) {
    throw { status: 404, code: 'CONVERSATION_NOT_FOUND', message: 'Không tìm thấy cuộc trò chuyện' };
  }
  return found;
}

export async function mockCreateChatConversation(
  userId: string,
  input: CreateChatConversationRequest
): Promise<ChatConversationSummary> {
  await delay(120);
  const store = readStore(userId);
  const now = new Date().toISOString();
  const created: ChatConversationDetail = {
    id: `conv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: input.title?.trim() || 'Cuộc trò chuyện mới',
    contextPath: input.contextPath ?? null,
    lastMessageAt: now,
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
  store.conversations.unshift(created);
  writeStore(userId, store);
  return toSummary(created);
}

export async function mockRenameChatConversation(
  userId: string,
  conversationId: string,
  title: string
): Promise<ChatConversationSummary> {
  await delay(120);
  const store = readStore(userId);
  const target = store.conversations.find((c) => c.id === conversationId);
  if (!target) {
    throw { status: 404, code: 'CONVERSATION_NOT_FOUND', message: 'Không tìm thấy cuộc trò chuyện' };
  }
  target.title = title.trim();
  target.updatedAt = new Date().toISOString();
  writeStore(userId, store);
  return toSummary(target);
}

export async function mockDeleteChatConversation(
  userId: string,
  conversationId: string
): Promise<{ id: string; deleted: true }> {
  await delay(120);
  const store = readStore(userId);
  const next = store.conversations.filter((c) => c.id !== conversationId);
  if (next.length === store.conversations.length) {
    throw { status: 404, code: 'CONVERSATION_NOT_FOUND', message: 'Không tìm thấy cuộc trò chuyện' };
  }
  writeStore(userId, { conversations: next });
  return { id: conversationId, deleted: true };
}

export async function mockSendChatMessage(
  userId: string,
  plan: PlanTier,
  input: SendChatMessageRequest
): Promise<SendChatMessageResponse> {
  await delay(350);
  const limit = plan === 'PREMIUM' ? PREMIUM_AI_QUOTA_PER_DAY : FREE_AI_QUOTA_PER_DAY;
  const currentUsed = loadJSON<number>(quotaKey(userId), 0);
  if (currentUsed >= limit) {
    throw {
      status: 429,
      code: 'QUOTA_EXCEEDED',
      message: 'Bạn đã dùng hết hạn mức lượt hỏi Trợ lý AI trong ngày hôm nay',
    };
  }

  const store = readStore(userId);
  const now = new Date();
  const userIso = now.toISOString();
  const botIso = new Date(now.getTime() + 1).toISOString();

  let conv: ChatConversationDetail | undefined;
  if (input.conversationId) {
    conv = store.conversations.find((c) => c.id === input.conversationId);
    if (!conv) {
      throw { status: 404, code: 'CONVERSATION_NOT_FOUND', message: 'Không tìm thấy cuộc trò chuyện' };
    }
  } else {
    const cleanTitle = input.content.replace(/\s+/g, ' ').trim();
    conv = {
      id: `conv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: cleanTitle.length <= 60 ? cleanTitle : `${cleanTitle.slice(0, 57).trimEnd()}…`,
      contextPath: input.context?.path ?? null,
      lastMessageAt: botIso,
      createdAt: userIso,
      updatedAt: botIso,
      messages: [],
    };
    store.conversations.unshift(conv);
  }

  if (conv.messages.length === 0 && conv.title === 'Cuộc trò chuyện mới') {
    const cleanTitle = input.content.replace(/\s+/g, ' ').trim();
    conv.title = cleanTitle.length <= 60 ? cleanTitle : `${cleanTitle.slice(0, 57).trimEnd()}…`;
  }

  const userMessage: ChatMessageDto = {
    id: `msg-u-${Date.now()}`,
    conversationId: conv.id,
    role: 'USER',
    content: input.content,
    modelName: null,
    createdAt: userIso,
  };

  const assistantMessage: ChatMessageDto = {
    id: `msg-a-${Date.now() + 1}`,
    conversationId: conv.id,
    role: 'ASSISTANT',
    content: [
      `Mình là **Trợ lý AI Gemini (Mock Mode)** — đã nhận câu hỏi: *"${input.content}"*.`,
      '',
      '```typescript',
      'function helloDevStudy(topic: string): string {',
      '  return `Học tốt môn ${topic} cùng DevStudy Hub!`;',
      '}',
      '```',
      '',
      '- Chạy kèm Backend API thật để nhận phản hồi trực tiếp từ **Gemini Interactions API**.',
    ].join('\n'),
    modelName: 'gemini-mock',
    createdAt: botIso,
  };

  conv.messages.push(userMessage, assistantMessage);
  conv.lastMessageAt = botIso;
  conv.updatedAt = botIso;
  if (input.context?.path) conv.contextPath = input.context.path;
  writeStore(userId, store);

  const nextUsed = currentUsed + 1;
  saveJSON(quotaKey(userId), nextUsed);

  return {
    conversation: toSummary(conv),
    userMessage,
    assistantMessage,
    quota: {
      feature: 'ai_chat',
      plan,
      used: Math.min(nextUsed, limit),
      limit,
      remaining: Math.max(0, limit - nextUsed),
      isUnlimited: plan === 'PREMIUM',
    },
  };
}
