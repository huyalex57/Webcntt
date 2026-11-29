import { Request, Response, NextFunction } from 'express';
import { PlanTier } from '@prisma/client';
import { sendError } from '../utils/response.js';
import { resolveEffectiveSubscription } from '../utils/subscription.js';

export function requirePlan(requiredTier: PlanTier) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return sendError(res, 'Yêu cầu đăng nhập', 401, 'UNAUTHORIZED');
    }

    if (requiredTier === PlanTier.FREE) {
      return next();
    }

    const sub = await resolveEffectiveSubscription(req.user.userId);
    req.user.plan = sub.effectiveTier as any;

    if (sub.effectiveTier !== PlanTier.PREMIUM) {
      return sendError(
        res,
        'Tính năng này yêu cầu gói dịch vụ PREMIUM',
        403,
        'UPGRADE_REQUIRED',
        { requiredTier, currentTier: sub.effectiveTier }
      );
    }

    next();
  };
}
