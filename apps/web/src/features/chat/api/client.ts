import type {
  ChatConversationDetail,
  ChatConversationSummary,
  ChatQuotaSnapshot,
  CreateChatConversationRequest,
  PlanTier,
  SendChatMessageRequest,
  SendChatMessageResponse,
} from '@devstudy/shared';
import { apiClient } from '../../../lib/api-client';
import {
  mockCreateChatConversation,
  mockDeleteChatConversation,
  mockGetChatConversation,
  mockGetChatQuota,
  mockListChatConversations,
  mockRenameChatConversation,
  mockSendChatMessage,
} from '../../../lib/mock-api/chat';

const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true';

export async function fetchChatQuota(userId: string, plan: PlanTier): Promise<ChatQuotaSnapshot> {
  if (USE_MOCK) {
    return mockGetChatQuota(userId, plan);
  }
  return apiClient<ChatQuotaSnapshot>('/chat/quota');
}

export async function fetchChatConversations(
  userId: string,
  limit: number = 30
): Promise<ChatConversationSummary[]> {
  if (USE_MOCK) {
    return mockListChatConversations(userId);
  }
  return apiClient<ChatConversationSummary[]>(`/chat/conversations?limit=${limit}`);
}

export async function fetchChatConversationDetail(
  userId: string,
  conversationId: string
): Promise<ChatConversationDetail> {
  if (USE_MOCK) {
    return mockGetChatConversation(userId, conversationId);
  }
  return apiClient<ChatConversationDetail>(`/chat/conversations/${encodeURIComponent(conversationId)}`);
}

export async function createChatConversation(
  userId: string,
  payload: CreateChatConversationRequest = {}
): Promise<ChatConversationSummary> {
  if (USE_MOCK) {
    return mockCreateChatConversation(userId, payload);
  }
  return apiClient<ChatConversationSummary>('/chat/conversations', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function renameChatConversation(
  userId: string,
  conversationId: string,
  title: string
): Promise<ChatConversationSummary> {
  if (USE_MOCK) {
    return mockRenameChatConversation(userId, conversationId, title);
  }
  return apiClient<ChatConversationSummary>(
    `/chat/conversations/${encodeURIComponent(conversationId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ title }),
    }
  );
}

export async function deleteChatConversation(
  userId: string,
  conversationId: string
): Promise<{ id: string; deleted: true }> {
  if (USE_MOCK) {
    return mockDeleteChatConversation(userId, conversationId);
  }
  return apiClient<{ id: string; deleted: true }>(
    `/chat/conversations/${encodeURIComponent(conversationId)}`,
    {
      method: 'DELETE',
    }
  );
}

export async function sendChatMessage(
  userId: string,
  plan: PlanTier,
  payload: SendChatMessageRequest
): Promise<SendChatMessageResponse> {
  if (USE_MOCK) {
    return mockSendChatMessage(userId, plan, payload);
  }
  return apiClient<SendChatMessageResponse>('/chat/messages', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
