import { PlanTier, Prisma, Role, SubscriptionStatus, UserStatus } from '@prisma/client';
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
import { prisma } from '../../config/prisma.js';
import { resolveEffectiveSubscription } from '../../utils/subscription.js';

type UserWithRelations = Prisma.UserGetPayload<{
  include: {
    profile: true;
    subscription: true;
  };
}>;

interface RequestMeta {
  ipAddress?: string;
  userAgent?: string;
}

function mapAdminUser(u: UserWithRelations, now = new Date()): AdminUserItem {
  const sub = u.subscription;
  const isPastExpiry = Boolean(sub?.expiresAt && sub.expiresAt.getTime() < now.getTime());
  const hasPremium = Boolean(
    sub &&
      sub.tier === PlanTier.PREMIUM &&
      (sub.status === SubscriptionStatus.ACTIVE || sub.status === SubscriptionStatus.CANCELED) &&
      !isPastExpiry
  );

  const effectiveStatus: SubscriptionStatus | null = sub
    ? sub.tier === PlanTier.PREMIUM && isPastExpiry && sub.status !== SubscriptionStatus.EXPIRED
      ? SubscriptionStatus.EXPIRED
      : sub.status
    : null;

  return {
    id: u.id,
    email: u.email,
    displayName: u.displayName,
    role: u.role,
    plan: hasPremium ? PlanTier.PREMIUM : PlanTier.FREE,
    subscriptionStatus: effectiveStatus,
    subscriptionExpiresAt: sub?.expiresAt ? sub.expiresAt.toISOString() : null,
    status: u.status,
    lockedAt: u.lockedAt ? u.lockedAt.toISOString() : null,
    lockReason: u.lockReason ?? null,
    studentId: u.profile?.studentId ?? null,
    university: u.profile?.university ?? null,
    major: u.profile?.major ?? null,
    createdAt: u.createdAt.toISOString(),
  };
}

export async function listUsers(
  query: AdminUsersQuery
): Promise<{ items: AdminUserItem[]; meta: ApiResponseMeta }> {
  const now = new Date();
  const page = Math.max(query.page ?? 1, 1);
  const limit = Math.min(Math.max(query.limit ?? 20, 1), 50);
  const andConditions: Prisma.UserWhereInput[] = [];

  if (query.q) {
    const q = query.q.trim();
    if (q) {
      andConditions.push({
        OR: [
          { email: { contains: q, mode: 'insensitive' } },
          { displayName: { contains: q, mode: 'insensitive' } },
          { profile: { is: { studentId: { contains: q, mode: 'insensitive' } } } },
        ],
      });
    }
  }

  if (query.role) {
    andConditions.push({ role: query.role as Role });
  }

  if (query.status) {
    andConditions.push({ status: query.status as UserStatus });
  }

  if (query.plan === 'PREMIUM') {
    andConditions.push({
      subscription: {
        is: {
          tier: PlanTier.PREMIUM,
          status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.CANCELED] },
          OR: [{ expiresAt: null }, { expiresAt: { gte: now } }],
        },
      },
    });
  } else if (query.plan === 'FREE') {
    andConditions.push({
      OR: [
        { subscription: { is: null } },
        { subscription: { is: { tier: PlanTier.FREE } } },
        { subscription: { is: { status: SubscriptionStatus.EXPIRED } } },
        { subscription: { is: { expiresAt: { lt: now } } } },
      ],
    });
  }

  const where: Prisma.UserWhereInput = andConditions.length > 0 ? { AND: andConditions } : {};

  const [total, rows] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      include: { profile: true, subscription: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);

  return {
    items: rows.map((u) => mapAdminUser(u, now)),
    meta: {
      page,
      limit,
      total,
      hasNext: page * limit < total,
    },
  };
}

export async function changeUserRole(
  targetUserId: string,
  actorId: string,
  body: AdminChangeRoleBody,
  meta: RequestMeta
): Promise<AdminUserItem> {
  if (targetUserId === actorId) {
    throw {
      status: 400,
      code: 'CANNOT_MODIFY_SELF',
      message: 'Không thể tự thay đổi vai trò của chính tài khoản đang đăng nhập',
    };
  }

  const existing = await prisma.user.findUnique({
    where: { id: targetUserId },
    include: { profile: true, subscription: true },
  });

  if (!existing) {
    throw { status: 404, code: 'USER_NOT_FOUND', message: 'Không tìm thấy người dùng' };
  }

  const updated = await prisma.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { id: targetUserId },
      data: { role: body.role as Role },
      include: { profile: true, subscription: true },
    });

    await tx.auditLog.create({
      data: {
        userId: actorId,
        action: 'USER_ROLE_CHANGE',
        resource: 'User',
        resourceId: targetUserId,
        metadata: {
          targetEmail: existing.email,
          from: existing.role,
          to: body.role,
          reason: body.reason,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    });

    return user;
  });

  return mapAdminUser(updated);
}

export async function changeUserStatus(
  targetUserId: string,
  actorId: string,
  body: AdminChangeStatusBody,
  meta: RequestMeta
): Promise<AdminUserItem> {
  if (targetUserId === actorId) {
    throw {
      status: 400,
      code: 'CANNOT_MODIFY_SELF',
      message: 'Không thể tự khoá hoặc mở khoá chính tài khoản đang đăng nhập',
    };
  }

  const existing = await prisma.user.findUnique({
    where: { id: targetUserId },
    include: { profile: true, subscription: true },
  });

  if (!existing) {
    throw { status: 404, code: 'USER_NOT_FOUND', message: 'Không tìm thấy người dùng' };
  }

  const now = new Date();
  const isLocking = body.status === 'LOCKED';

  const updated = await prisma.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { id: targetUserId },
      data: isLocking
        ? {
            status: UserStatus.LOCKED,
            lockedAt: now,
            lockReason: body.reason,
          }
        : {
            status: UserStatus.ACTIVE,
            lockedAt: null,
            lockReason: null,
          },
      include: { profile: true, subscription: true },
    });

    if (isLocking) {
      await tx.refreshToken.updateMany({
        where: { userId: targetUserId, revokedAt: null },
        data: { revokedAt: now },
      });
    }

    await tx.auditLog.create({
      data: {
        userId: actorId,
        action: isLocking ? 'USER_LOCK' : 'USER_UNLOCK',
        resource: 'User',
        resourceId: targetUserId,
        metadata: {
          targetEmail: existing.email,
          previousStatus: existing.status,
          newStatus: body.status,
          reason: body.reason,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    });

    return user;
  });

  return mapAdminUser(updated, now);
}

export async function changeUserPlan(
  targetUserId: string,
  actorId: string,
  body: AdminChangePlanBody,
  meta: RequestMeta
): Promise<AdminUserItem> {
  const existing = await prisma.user.findUnique({
    where: { id: targetUserId },
    include: { profile: true, subscription: true },
  });

  if (!existing) {
    throw { status: 404, code: 'USER_NOT_FOUND', message: 'Không tìm thấy người dùng' };
  }

  const currentSub = await resolveEffectiveSubscription(targetUserId);
  const now = new Date();

  const updated = await prisma.$transaction(async (tx) => {
    if (body.action === 'GRANT_PREMIUM') {
      const baseDate =
        currentSub.effectiveTier === PlanTier.PREMIUM &&
        currentSub.expiresAt &&
        currentSub.expiresAt.getTime() > now.getTime()
          ? currentSub.expiresAt
          : now;
      const nextExpiresAt = new Date(baseDate.getTime() + body.durationDays * 86_400_000);

      const sub = await tx.subscription.upsert({
        where: { userId: targetUserId },
        create: {
          userId: targetUserId,
          tier: PlanTier.PREMIUM,
          status: SubscriptionStatus.ACTIVE,
          startedAt: now,
          expiresAt: nextExpiresAt,
        },
        update: {
          tier: PlanTier.PREMIUM,
          status: SubscriptionStatus.ACTIVE,
          startedAt:
            currentSub.effectiveTier === PlanTier.PREMIUM && currentSub.startedAt
              ? currentSub.startedAt
              : now,
          expiresAt: nextExpiresAt,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: actorId,
          action: 'SUBSCRIPTION_ADMIN_GRANT',
          resource: 'Subscription',
          resourceId: sub.id,
          metadata: {
            targetUserId,
            targetEmail: existing.email,
            previousTier: currentSub.effectiveTier,
            newTier: PlanTier.PREMIUM,
            durationDays: body.durationDays,
            expiresAt: nextExpiresAt.toISOString(),
            reason: body.reason,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
      });
    } else {
      const sub = await tx.subscription.upsert({
        where: { userId: targetUserId },
        create: {
          userId: targetUserId,
          tier: PlanTier.FREE,
          status: SubscriptionStatus.ACTIVE,
          startedAt: now,
          expiresAt: null,
        },
        update: {
          tier: PlanTier.FREE,
          status: SubscriptionStatus.ACTIVE,
          expiresAt: null,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: actorId,
          action: 'SUBSCRIPTION_ADMIN_REVOKE',
          resource: 'Subscription',
          resourceId: sub.id,
          metadata: {
            targetUserId,
            targetEmail: existing.email,
            previousTier: currentSub.effectiveTier,
            newTier: PlanTier.FREE,
            reason: body.reason,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
      });
    }

    return tx.user.findUniqueOrThrow({
      where: { id: targetUserId },
      include: { profile: true, subscription: true },
    });
  });

  return mapAdminUser(updated, now);
}

export async function listAuditLogs(
  query: AuditLogQuery
): Promise<{ items: AuditLogItem[]; meta: ApiResponseMeta }> {
  const page = Math.max(query.page ?? 1, 1);
  const limit = Math.min(Math.max(query.limit ?? 20, 1), 50);

  const where: Prisma.AuditLogWhereInput = {};
  if (query.action) where.action = query.action.trim();
  if (query.resource) where.resource = query.resource.trim();
  if (query.userId) where.userId = query.userId.trim();

  const [total, rows] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      include: {
        user: { select: { id: true, email: true, displayName: true, role: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);

  return {
    items: rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      actorEmail: row.user?.email ?? null,
      actorDisplayName: row.user?.displayName ?? null,
      actorRole: row.user?.role ?? null,
      action: row.action,
      resource: row.resource,
      resourceId: row.resourceId ?? null,
      metadata: (row.metadata as Record<string, any> | null) ?? null,
      ipAddress: row.ipAddress ?? null,
      createdAt: row.createdAt.toISOString(),
    })),
    meta: {
      page,
      limit,
      total,
      hasNext: page * limit < total,
    },
  };
}
