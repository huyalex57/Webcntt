import { Request, Response, NextFunction, type RequestHandler } from 'express';
import {
  FREE_AI_QUOTA_PER_DAY,
  FREE_RUN_QUOTA_PER_DAY,
  PREMIUM_AI_QUOTA_PER_DAY,
  PREMIUM_RUN_QUOTA_PER_DAY,
  type PlanTier,
} from '@devstudy/shared';
import { redis } from '../config/redis.js';
import { sendError } from '../utils/response.js';

export type QuotaFeature = 'ai_questions' | 'ai_chat' | 'code_run' | 'practice_questions';
export type QuotaDelegate = (feature: QuotaFeature) => RequestHandler | null;

let quotaDelegate: QuotaDelegate | null = null;

/**
 * Cho phép module plug-and-play (được đăng ký ở host integration) thay thế cơ chế quota
 * cho một feature cụ thể (ví dụ `ai_questions`) mà core không cần import module đó.
 */
export function registerQuotaDelegate(delegate: QuotaDelegate | null): void {
  quotaDelegate = delegate;
}

declare global {
  namespace Express {
    interface Request {
      quota?: {
        feature: QuotaFeature;
        used: number;
        limit: number;
        remaining: number;
      };
    }
  }
}

const VN_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const QUOTA_LIMITS: Record<QuotaFeature, { FREE: number; PREMIUM: number }> = {
  ai_questions: {
    FREE: FREE_AI_QUOTA_PER_DAY,
    PREMIUM: PREMIUM_AI_QUOTA_PER_DAY,
  },
  ai_chat: {
    FREE: FREE_AI_QUOTA_PER_DAY,
    PREMIUM: PREMIUM_AI_QUOTA_PER_DAY,
  },
  code_run: {
    FREE: FREE_RUN_QUOTA_PER_DAY,
    PREMIUM: PREMIUM_RUN_QUOTA_PER_DAY,
  },
  practice_questions: {
    FREE: FREE_AI_QUOTA_PER_DAY,
    PREMIUM: PREMIUM_AI_QUOTA_PER_DAY,
  },
};

export function getQuotaRedisKey(feature: QuotaFeature, userId: string): string {
  const today = VN_DATE_FORMATTER.format(new Date());
  return `quota:${feature}:${userId}:${today}`;
}

export async function getQuotaUsage(feature: QuotaFeature, userId: string, plan: PlanTier) {
  const limits = QUOTA_LIMITS[feature];
  const maxLimit = limits[plan] ?? limits.FREE;
  const key = getQuotaRedisKey(feature, userId);

  try {
    const raw = await redis.get(key);
    const used = raw ? parseInt(raw, 10) : 0;
    return {
      used: Math.min(used, maxLimit),
      rawUsed: used,
      limit: maxLimit,
      remaining: Math.max(0, maxLimit - used),
    };
  } catch {
    return {
      used: 0,
      rawUsed: 0,
      limit: maxLimit,
      remaining: maxLimit,
    };
  }
}

const REFUND_QUOTA_LUA = `
local current = tonumber(redis.call('GET', KEYS[1]) or '0')
if current and current > 0 then
  return redis.call('DECR', KEYS[1])
end
return 0
`;

const CONSUME_UNITS_LUA = `
local current = tonumber(redis.call('GET', KEYS[1]) or '0')
local units = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
if current + units > limit then
  return {0, current}
end
local updated = redis.call('INCRBY', KEYS[1], units)
if current == 0 then
  redis.call('EXPIRE', KEYS[1], 86400)
end
return {1, updated}
`;

/**
 * Tiêu thụ `units` đơn vị quota một cách nguyên tử trên Redis (dùng cho bài luyện tập theo số câu).
 */
export async function consumeQuotaUnits(
  feature: QuotaFeature,
  userId: string,
  plan: PlanTier,
  units: number
): Promise<{ allowed: boolean; used: number; limit: number; remaining: number }> {
  const limits = QUOTA_LIMITS[feature];
  const maxLimit = limits[plan] ?? limits.FREE;
  const key = getQuotaRedisKey(feature, userId);

  try {
    const res = (await redis.eval(CONSUME_UNITS_LUA, 1, key, units, maxLimit)) as [number, number];
    const allowed = Number(res?.[0]) === 1;
    const used = Number(res?.[1] ?? 0);
    return {
      allowed,
      used: Math.min(used, maxLimit),
      limit: maxLimit,
      remaining: Math.max(0, maxLimit - used),
    };
  } catch (err) {
    console.error('Redis consumeQuotaUnits error:', err);
    return {
      allowed: true,
      used: 0,
      limit: maxLimit,
      remaining: maxLimit,
    };
  }
}

/**
 * Hoàn trả 1 lượt quota khi request bị lỗi trước/tại dịch vụ downstream (vd. stdin vượt ngưỡng hoặc Judge0 gặp sự cố).
 */
export async function refundQuotaUsage(feature: QuotaFeature, userId: string): Promise<void> {
  const key = getQuotaRedisKey(feature, userId);
  try {
    await redis.eval(REFUND_QUOTA_LUA, 1, key);
  } catch (err) {
    console.error('Redis quota refund error:', err);
  }
}

export function checkQuota(feature: QuotaFeature) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const delegated = quotaDelegate?.(feature);
    if (delegated) {
      return delegated(req, res, next);
    }

    if (!req.user) {
      return sendError(res, 'Yêu cầu đăng nhập', 401, 'UNAUTHORIZED');
    }

    const { userId, plan } = req.user;
    const limits = QUOTA_LIMITS[feature];
    const maxLimit = limits[plan] ?? limits.FREE;

    const key = getQuotaRedisKey(feature, userId);

    try {
      const currentUsage = await redis.incr(key);

      if (currentUsage === 1) {
        await redis.expire(key, 86400); // 24 hours
      }

      if (currentUsage > maxLimit) {
        const featureLabel =
          feature === 'ai_questions'
            ? 'câu hỏi AI'
            : feature === 'ai_chat'
              ? 'lượt hỏi Trợ lý AI'
              : 'lượt chạy code';
        return sendError(
          res,
          `Bạn đã dùng hết hạn mức ${featureLabel} trong ngày hôm nay`,
          429,
          'QUOTA_EXCEEDED',
          {
            feature,
            plan,
            used: currentUsage,
            limit: maxLimit,
          }
        );
      }

      req.quota = {
        feature,
        used: currentUsage,
        limit: maxLimit,
        remaining: Math.max(0, maxLimit - currentUsage),
      };

      next();
    } catch (err) {
      // Nếu Redis lỗi thì không chặn người dùng
      console.error('Redis quota error:', err);
      next();
    }
  };
}
