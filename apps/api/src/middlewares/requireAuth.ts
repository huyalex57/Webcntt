import { Request, Response, NextFunction } from 'express';
import { UserStatus } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { verifyAccessToken, TokenPayload } from '../utils/token.js';
import { sendError } from '../utils/response.js';
import { resolveEffectiveSubscription } from '../utils/subscription.js';

declare global {
  namespace Express {
    interface Request {
      user?: TokenPayload;
      rawBody?: string;
    }
  }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return sendError(res, 'Yêu cầu đăng nhập để thực hiện thao tác này', 401, 'UNAUTHORIZED');
  }

  const token = authHeader.split(' ')[1];
  try {
    const payload = verifyAccessToken(token);

    // Đồng bộ role & status mới nhất từ DB để thao tác đổi role/khoá tài khoản có hiệu lực tức thời
    const dbUser = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { id: true, role: true, status: true, lockReason: true },
    });

    if (!dbUser) {
      return sendError(res, 'Phiên đăng nhập không hợp lệ hoặc tài khoản không tồn tại', 401, 'INVALID_TOKEN');
    }

    if (dbUser.status === UserStatus.LOCKED) {
      const reasonSuffix = dbUser.lockReason ? `: ${dbUser.lockReason}` : '. Vui lòng liên hệ quản trị viên.';
      return sendError(res, `Tài khoản đã bị khoá${reasonSuffix}`, 403, 'ACCOUNT_LOCKED', {
        lockReason: dbUser.lockReason,
      });
    }

    let effectivePlan = payload.plan;
    try {
      const sub = await resolveEffectiveSubscription(payload.userId);
      effectivePlan = sub.effectiveTier as TokenPayload['plan'];
    } catch {
      // Fallback to token plan claim if subscription check unexpectedly fails
    }

    req.user = {
      userId: dbUser.id,
      role: dbUser.role as TokenPayload['role'],
      plan: effectivePlan,
    };
    next();
  } catch (err: any) {
    if (err.name === 'TokenExpiredError') {
      return sendError(res, 'Phiên đăng nhập đã hết hạn, vui lòng làm mới token', 401, 'TOKEN_EXPIRED');
    }
    return sendError(res, 'Token xác thực không hợp lệ', 401, 'INVALID_TOKEN');
  }
}
