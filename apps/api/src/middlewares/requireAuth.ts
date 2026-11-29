import { Request, Response, NextFunction } from 'express';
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
    let effectivePlan = payload.plan;
    try {
      const sub = await resolveEffectiveSubscription(payload.userId);
      effectivePlan = sub.effectiveTier as TokenPayload['plan'];
    } catch {
      // Fallback to token plan claim if DB check unexpectedly fails
    }
    req.user = {
      ...payload,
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
