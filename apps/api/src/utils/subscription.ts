import { PlanTier, SubscriptionStatus } from '@prisma/client';
import { prisma } from '../config/prisma.js';

export interface EffectiveSubscriptionInfo {
  tier: PlanTier;
  effectiveTier: PlanTier;
  status: SubscriptionStatus;
  autoRenew: boolean;
  startedAt: Date | null;
  expiresAt: Date | null;
  isExpired: boolean;
  daysRemaining: number | null;
}

/**
 * Resolves the user's effective subscription tier independently of User.role.
 * - If an ACTIVE or CANCELED PREMIUM subscription is past its expiresAt timestamp,
 *   it is lazily transitioned to EXPIRED and evaluated as FREE.
 * - If a CANCELED PREMIUM subscription still has expiresAt > now(), the user retains
 *   effectiveTier = PREMIUM (with autoRenew = false) until expiresAt passes.
 */
export async function resolveEffectiveSubscription(
  userId: string
): Promise<EffectiveSubscriptionInfo> {
  const sub = await prisma.subscription.findUnique({
    where: { userId },
  });

  if (!sub) {
    return {
      tier: PlanTier.FREE,
      effectiveTier: PlanTier.FREE,
      status: SubscriptionStatus.ACTIVE,
      autoRenew: false,
      startedAt: null,
      expiresAt: null,
      isExpired: false,
      daysRemaining: null,
    };
  }

  const now = new Date();
  const isPastExpiry = Boolean(sub.expiresAt && sub.expiresAt.getTime() < now.getTime());

  let currentStatus = sub.status;
  if (
    isPastExpiry &&
    sub.tier === PlanTier.PREMIUM &&
    (sub.status === SubscriptionStatus.ACTIVE || sub.status === SubscriptionStatus.CANCELED)
  ) {
    await prisma.subscription.update({
      where: { id: sub.id },
      data: { status: SubscriptionStatus.EXPIRED },
    });
    currentStatus = SubscriptionStatus.EXPIRED;
  }

  const isExpired =
    currentStatus === SubscriptionStatus.EXPIRED ||
    (sub.tier === PlanTier.PREMIUM && isPastExpiry);

  const hasPremiumEntitlement =
    sub.tier === PlanTier.PREMIUM &&
    (currentStatus === SubscriptionStatus.ACTIVE ||
      currentStatus === SubscriptionStatus.CANCELED) &&
    !isPastExpiry;

  const effectiveTier = hasPremiumEntitlement ? PlanTier.PREMIUM : PlanTier.FREE;
  const autoRenew =
    sub.tier === PlanTier.PREMIUM &&
    currentStatus === SubscriptionStatus.ACTIVE &&
    !isPastExpiry;

  let daysRemaining: number | null = null;
  if (hasPremiumEntitlement && sub.expiresAt) {
    daysRemaining = Math.max(
      0,
      Math.ceil((sub.expiresAt.getTime() - now.getTime()) / (24 * 60 * 60 * 1000))
    );
  }

  return {
    tier: sub.tier,
    effectiveTier,
    status: currentStatus,
    autoRenew,
    startedAt: sub.startedAt,
    expiresAt: sub.expiresAt,
    isExpired,
    daysRemaining,
  };
}

