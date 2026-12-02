import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ChatConversationDetail,
  CreateChatConversationRequest,
  PlanTier,
  SendChatMessageRequest,
} from '@devstudy/shared';
import {
  createChatConversation,
  deleteChatConversation,
  fetchChatConversationDetail,
  fetchChatConversations,
  fetchChatQuota,
  renameChatConversation,
  sendChatMessage,
} from './client';

export const chatQueryKeys = {
  all: ['chat'] as const,
  quota: (userId: string) => ['chat', 'quota', userId] as const,
  conversations: (userId: string) => ['chat', 'conversations', userId] as const,
  conversation: (userId: string, id: string) => ['chat', 'conversation', userId, id] as const,
};

export function useChatQuota(userId?: string | null, plan?: PlanTier | null, enabled: boolean = true) {
  return useQuery({
    queryKey: chatQueryKeys.quota(userId ?? 'anon'),
    queryFn: () => fetchChatQuota(userId!, plan ?? 'FREE'),
    enabled: Boolean(enabled && userId),
    staleTime: 15_000,
    retry: false,
  });
}

export function useChatConversations(userId?: string | null, enabled: boolean = true) {
  return useQuery({
    queryKey: chatQueryKeys.conversations(userId ?? 'anon'),
    queryFn: () => fetchChatConversations(userId!),
    enabled: Boolean(enabled && userId),
    staleTime: 15_000,
    retry: false,
  });
}

export function useChatConversationDetail(
  userId?: string | null,
  conversationId?: string | null,
  enabled: boolean = true
) {
  return useQuery({
    queryKey: chatQueryKeys.conversation(userId ?? 'anon', conversationId ?? 'none'),
    queryFn: () => fetchChatConversationDetail(userId!, conversationId!),
    enabled: Boolean(enabled && userId && conversationId),
    staleTime: 10_000,
    retry: false,
  });
}

export function useCreateChatConversation(userId?: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateChatConversationRequest = {}) =>
      createChatConversation(userId!, payload),
    onSuccess: () => {
      if (userId) {
        qc.invalidateQueries({ queryKey: chatQueryKeys.conversations(userId) });
      }
    },
  });
}

export function useRenameChatConversation(userId?: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ conversationId, title }: { conversationId: string; title: string }) =>
      renameChatConversation(userId!, conversationId, title),
    onSuccess: (updated) => {
      if (!userId) return;
      qc.invalidateQueries({ queryKey: chatQueryKeys.conversations(userId) });
      qc.setQueryData<ChatConversationDetail | undefined>(
        chatQueryKeys.conversation(userId, updated.id),
        (prev) => (prev ? { ...prev, title: updated.title, updatedAt: updated.updatedAt } : prev)
      );
    },
  });
}

export function useDeleteChatConversation(userId?: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (conversationId: string) => deleteChatConversation(userId!, conversationId),
    onMutate: async (conversationId) => {
      if (!userId) return;
      await qc.cancelQueries({ queryKey: chatQueryKeys.conversation(userId, conversationId) });
    },
    onSuccess: ({ id }) => {
      if (!userId) return;
      qc.removeQueries({ queryKey: chatQueryKeys.conversation(userId, id), exact: true });
      qc.invalidateQueries({ queryKey: chatQueryKeys.conversations(userId) });
    },
  });
}

export function useSendChatMessage(userId?: string | null, plan?: PlanTier | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: SendChatMessageRequest) =>
      sendChatMessage(userId!, plan ?? 'FREE', payload),
    onSuccess: (res) => {
      if (!userId) return;
      qc.setQueryData(chatQueryKeys.quota(userId), res.quota);
      qc.setQueryData<ChatConversationDetail | undefined>(
        chatQueryKeys.conversation(userId, res.conversation.id),
        (prev) => {
          if (!prev) {
            return {
              id: res.conversation.id,
              title: res.conversation.title,
              contextPath: res.conversation.contextPath,
              lastMessageAt: res.conversation.lastMessageAt,
              createdAt: res.conversation.createdAt,
              updatedAt: res.conversation.updatedAt,
              messages: [res.userMessage, res.assistantMessage],
            };
          }
          const existingIds = new Set(prev.messages.map((m) => m.id));
          const nextMessages = [...prev.messages];
          if (!existingIds.has(res.userMessage.id)) nextMessages.push(res.userMessage);
          if (!existingIds.has(res.assistantMessage.id)) nextMessages.push(res.assistantMessage);
          return {
            ...prev,
            title: res.conversation.title,
            contextPath: res.conversation.contextPath,
            lastMessageAt: res.conversation.lastMessageAt,
            updatedAt: res.conversation.updatedAt,
            messages: nextMessages,
          };
        }
      );
      qc.invalidateQueries({ queryKey: chatQueryKeys.conversations(userId) });
    },
    onError: () => {
      if (userId) {
        qc.invalidateQueries({ queryKey: chatQueryKeys.quota(userId) });
      }
    },
  });
}
