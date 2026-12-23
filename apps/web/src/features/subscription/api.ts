import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SubscriptionInfo } from '@devstudy/shared';
import { apiClient } from '../../lib/api-client';
import { useOptionalAuth } from '../auth/AuthContext';

const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true';

export function useMySubscription(enabled = true) {
  const { user, isAuthReady } = useOptionalAuth();
  const viewerKey = user?.id ?? 'guest';

  return useQuery<SubscriptionInfo>({
    queryKey: ['subscription', 'me', viewerKey],
    enabled: Boolean(user) && enabled && isAuthReady && !USE_MOCK,
    retry: false,
    queryFn: () => apiClient<SubscriptionInfo>('/subscriptions/me'),
  });
}

export function useCancelSubscription() {
  const qc = useQueryClient();
  return useMutation<SubscriptionInfo, Error, void>({
    mutationFn: () =>
      apiClient<SubscriptionInfo>('/subscriptions/me/cancel', {
        method: 'POST',
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['subscription'] });
    },
  });
}
