import { z } from 'zod';
import { PlanTierSchema, RoleSchema, UserStatusSchema } from './auth';
import { SubscriptionStatusSchema } from './payments';

export const AdminUsersQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  role: RoleSchema.optional(),
  plan: PlanTierSchema.optional(),
  status: UserStatusSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type AdminUsersQuery = z.infer<typeof AdminUsersQuerySchema>;

export const AdminUserItemSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  displayName: z.string(),
  role: RoleSchema,
  plan: PlanTierSchema,
  subscriptionStatus: SubscriptionStatusSchema.nullable(),
  subscriptionExpiresAt: z.string().nullable(),
  status: UserStatusSchema,
  lockedAt: z.string().nullable(),
  lockReason: z.string().nullable(),
  studentId: z.string().nullable().optional(),
  university: z.string().nullable().optional(),
  major: z.string().nullable().optional(),
  createdAt: z.string(),
});
export type AdminUserItem = z.infer<typeof AdminUserItemSchema>;

export const AdminChangeRoleBodySchema = z.object({
  role: RoleSchema,
  reason: z.string().trim().min(5, 'Vui lòng nhập lý do đổi vai trò (tối thiểu 5 ký tự)').max(500),
});
export type AdminChangeRoleBody = z.infer<typeof AdminChangeRoleBodySchema>;

export const AdminChangeStatusBodySchema = z.object({
  status: UserStatusSchema,
  reason: z.string().trim().min(5, 'Vui lòng nhập lý do thay đổi trạng thái (tối thiểu 5 ký tự)').max(500),
});
export type AdminChangeStatusBody = z.infer<typeof AdminChangeStatusBodySchema>;

export const AdminPlanActionSchema = z.enum(['GRANT_PREMIUM', 'REVOKE_PREMIUM']);
export type AdminPlanAction = z.infer<typeof AdminPlanActionSchema>;

export const AdminChangePlanBodySchema = z.object({
  action: AdminPlanActionSchema,
  durationDays: z.coerce.number().int().min(1).max(365).default(30),
  reason: z.string().trim().min(5, 'Vui lòng nhập lý do thay đổi gói dịch vụ (tối thiểu 5 ký tự)').max(500),
});
export type AdminChangePlanBody = z.infer<typeof AdminChangePlanBodySchema>;

export const AuditLogQuerySchema = z.object({
  action: z.string().trim().max(80).optional(),
  resource: z.string().trim().max(80).optional(),
  userId: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type AuditLogQuery = z.infer<typeof AuditLogQuerySchema>;

export const AuditLogItemSchema = z.object({
  id: z.string(),
  userId: z.string().nullable(),
  actorEmail: z.string().nullable().optional(),
  actorDisplayName: z.string().nullable().optional(),
  actorRole: RoleSchema.nullable().optional(),
  action: z.string(),
  resource: z.string(),
  resourceId: z.string().nullable().optional(),
  metadata: z.record(z.any()).nullable().optional(),
  ipAddress: z.string().nullable().optional(),
  createdAt: z.string(),
});
export type AuditLogItem = z.infer<typeof AuditLogItemSchema>;
