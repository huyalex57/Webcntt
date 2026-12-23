import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AdminChangePlanBody,
  AdminChangeRoleBody,
  AdminChangeStatusBody,
  AdminUserItem,
  AdminUsersQuery,
  ApiResponseMeta,
  AuditLogItem,
  AuditLogQuery,
} from '@devstudy/shared';
import { apiClient, apiClientWithMeta } from '../../lib/api-client';

function buildUsersQueryString(q: Partial<AdminUsersQuery>): string {
  const params = new URLSearchParams();
  if (q.q) params.set('q', q.q);
  if (q.role) params.set('role', q.role);
  if (q.plan) params.set('plan', q.plan);
  if (q.status) params.set('status', q.status);
  if (q.page) params.set('page', String(q.page));
  if (q.limit) params.set('limit', String(q.limit));
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

function buildAuditQueryString(q: Partial<AuditLogQuery>): string {
  const params = new URLSearchParams();
  if (q.action) params.set('action', q.action);
  if (q.resource) params.set('resource', q.resource);
  if (q.userId) params.set('userId', q.userId);
  if (q.page) params.set('page', String(q.page));
  if (q.limit) params.set('limit', String(q.limit));
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export function useAdminUsers(query: Partial<AdminUsersQuery>, enabled = true) {
  return useQuery<{ items: AdminUserItem[]; meta?: ApiResponseMeta }>({
    queryKey: ['admin-users', query],
    enabled,
    queryFn: async () => {
      const res = await apiClientWithMeta<AdminUserItem[]>(
        `/admin/users${buildUsersQueryString(query)}`
      );
      return { items: res.data, meta: res.meta };
    },
  });
}

export function useAdminChangeUserRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, body }: { userId: string; body: AdminChangeRoleBody }) =>
      apiClient<AdminUserItem>(`/admin/users/${userId}/role`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      qc.invalidateQueries({ queryKey: ['admin-audit-logs'] });
    },
  });
}

export function useAdminChangeUserStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, body }: { userId: string; body: AdminChangeStatusBody }) =>
      apiClient<AdminUserItem>(`/admin/users/${userId}/status`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      qc.invalidateQueries({ queryKey: ['admin-audit-logs'] });
    },
  });
}

export function useAdminChangeUserPlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, body }: { userId: string; body: AdminChangePlanBody }) =>
      apiClient<AdminUserItem>(`/admin/users/${userId}/plan`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      qc.invalidateQueries({ queryKey: ['admin-audit-logs'] });
      qc.invalidateQueries({ queryKey: ['subscription'] });
    },
  });
}

export function useAdminAuditLogs(query: Partial<AuditLogQuery>, enabled = true) {
  return useQuery<{ items: AuditLogItem[]; meta?: ApiResponseMeta }>({
    queryKey: ['admin-audit-logs', query],
    enabled,
    queryFn: async () => {
      const res = await apiClientWithMeta<AuditLogItem[]>(
        `/admin/audit-logs${buildAuditQueryString(query)}`
      );
      return { items: res.data, meta: res.meta };
    },
  });
}
