import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const DEFAULT_DEV_WEBHOOK_SECRET = 'devstudy_payment_webhook_secret_key_change_in_prod';

const envSchema = z
  .object({
    PORT: z.string().default('4000').transform((v) => parseInt(v, 10)),
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    CLIENT_URL: z.string().default('http://localhost:5173'),
    DATABASE_URL: z.string(),
    REDIS_URL: z.string().default('redis://localhost:6379'),
    JWT_SECRET: z.string().min(16),
    JWT_EXPIRES_IN: z.string().default('15m'),
    REFRESH_TOKEN_EXPIRES_DAYS: z.string().default('30').transform((v) => parseInt(v, 10)),
    COOKIE_SECRET: z.string().min(16),
    S3_ENDPOINT: z.string().default('http://localhost:9000'),
    S3_ACCESS_KEY: z.string().default('minioadmin'),
    S3_SECRET_KEY: z.string().default('minioadmin'),
    S3_BUCKET: z.string().default('devstudy-uploads'),
    S3_REGION: z.string().default('us-east-1'),
    JUDGE0_URL: z.string().default('http://localhost:2358'),
    JUDGE0_API_KEY: z.string().default(''),
    CODE_RUN_RATE_LIMIT_PER_MIN: z.string().default('60').transform((v) => parseInt(v, 10)),
    GEMINI_API_KEY: z.string().default(''),
    GEMINI_MODEL: z.string().default('gemini-4-hydrogen-medium'),
    GEMINI_FALLBACK_MODELS: z.string().default('gemini-3.1-flash-lite,gemini-3.8-flash,gemini-3.5-flash'),
    GEMINI_TIMEOUT_MS: z.string().default('25000').transform((v) => parseInt(v, 10)),
    PAYMENT_WEBHOOK_SECRET: z.string().min(16).default(DEFAULT_DEV_WEBHOOK_SECRET),
  })
  .superRefine((data, ctx) => {
    if (
      data.NODE_ENV === 'production' &&
      data.PAYMENT_WEBHOOK_SECRET === DEFAULT_DEV_WEBHOOK_SECRET
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['PAYMENT_WEBHOOK_SECRET'],
        message: 'PAYMENT_WEBHOOK_SECRET must be overridden with a secure secret in production',
      });
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Invalid environment variables:', parsed.error.format());
  process.exit(1);
}

export const env = parsed.data;
