import { Request, Response, NextFunction } from 'express';
import { UserStatus } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { verifyAccessToken, type TokenPayload } from '../utils/token.js';
import { resolveEffectiveSubscription } from '../utils/subscription.js';

export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    try {
      const payload = verifyAccessToken(token);
      const dbUser = await prisma.user.findUnique({
        where: { id: payload.userId },
        select: { id: true, role: true, status: true },
      });

      if (dbUser && dbUser.status !== UserStatus.LOCKED) {
        let effectivePlan = payload.plan;
        try {
          const sub = await resolveEffectiveSubscription(dbUser.id);
          effectivePlan = sub.effectiveTier as TokenPayload['plan'];
        } catch {
          // Fallback to token plan claim
        }
        req.user = {
          userId: dbUser.id,
          role: dbUser.role as TokenPayload['role'],
          plan: effectivePlan,
        };
      }
    } catch {
      // Invalid, expired, or locked session is treated as Guest for optional routes
    }
  }
  next();
}
