import { z } from 'zod';
import { PlanTierSchema } from './auth';

export const OrderTypeSchema = z.enum(['COURSE_PURCHASE', 'SUBSCRIPTION_UPGRADE']);
export type OrderType = z.infer<typeof OrderTypeSchema>;

export const OrderItemTypeSchema = z.enum(['COURSE', 'SUBSCRIPTION']);
export type OrderItemType = z.infer<typeof OrderItemTypeSchema>;

export const OrderStatusSchema = z.enum(['PENDING', 'PAID', 'FAILED', 'CANCELED', 'REFUNDED']);
export type OrderStatus = z.infer<typeof OrderStatusSchema>;

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING: 'Chờ thanh toán',
  PAID: 'Đã thanh toán',
  FAILED: 'Thất bại',
  CANCELED: 'Đã huỷ',
  REFUNDED: 'Đã hoàn tiền',
};

export const PaymentProviderSchema = z.enum(['MOCK_GATEWAY', 'VNPAY', 'MOMO', 'STRIPE']);
export type PaymentProvider = z.infer<typeof PaymentProviderSchema>;

export const PaymentStatusSchema = z.enum(['PENDING', 'SUCCEEDED', 'FAILED', 'REFUNDED']);
export type PaymentStatus = z.infer<typeof PaymentStatusSchema>;

export const SubscriptionStatusSchema = z.enum(['ACTIVE', 'EXPIRED', 'CANCELED']);
export type SubscriptionStatusType = z.infer<typeof SubscriptionStatusSchema>;

export const BillingCycleSchema = z.enum(['MONTHLY', 'YEARLY']);
export type BillingCycle = z.infer<typeof BillingCycleSchema>;

export const PREMIUM_MONTHLY_PRICE_VND = 99_000;
export const PREMIUM_YEARLY_PRICE_VND = 990_000;

export const CreateOrderBodySchema = z
  .object({
    itemType: OrderItemTypeSchema.optional(),
    type: OrderTypeSchema.optional(),
    courseId: z.string().trim().min(1).optional(),
    billingCycle: BillingCycleSchema.default('MONTHLY'),
    couponCode: z.string().trim().max(50).optional(),
    provider: PaymentProviderSchema.default('MOCK_GATEWAY'),
  })
  .superRefine((data, ctx) => {
    if (!data.itemType && !data.type) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Cần cung cấp itemType (COURSE | SUBSCRIPTION) hoặc type',
        path: ['itemType'],
      });
      return;
    }

    if (
      data.itemType &&
      data.type &&
      ((data.itemType === 'COURSE' && data.type !== 'COURSE_PURCHASE') ||
        (data.itemType === 'SUBSCRIPTION' && data.type !== 'SUBSCRIPTION_UPGRADE'))
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'itemType và type không khớp nhau',
        path: ['itemType'],
      });
    }

    const isCourse = data.itemType === 'COURSE' || data.type === 'COURSE_PURCHASE';
    if (isCourse && !data.courseId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Cần cung cấp courseId khi mua khoá học',
        path: ['courseId'],
      });
    }
  });
export type CreateOrderBody = z.infer<typeof CreateOrderBodySchema>;

export const CouponValidateSchema = z
  .object({
    code: z.string().trim().min(2, 'Nhập mã giảm giá').max(50),
    itemType: OrderItemTypeSchema.optional(),
    type: OrderTypeSchema.optional(),
    courseId: z.string().trim().min(1).optional(),
    billingCycle: BillingCycleSchema.default('MONTHLY'),
  })
  .superRefine((data, ctx) => {
    if (!data.itemType && !data.type) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Cần cung cấp itemType (COURSE | SUBSCRIPTION) hoặc type',
        path: ['itemType'],
      });
      return;
    }

    if (
      data.itemType &&
      data.type &&
      ((data.itemType === 'COURSE' && data.type !== 'COURSE_PURCHASE') ||
        (data.itemType === 'SUBSCRIPTION' && data.type !== 'SUBSCRIPTION_UPGRADE'))
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'itemType và type không khớp nhau',
        path: ['itemType'],
      });
    }

    const isCourse = data.itemType === 'COURSE' || data.type === 'COURSE_PURCHASE';
    if (isCourse && !data.courseId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Cần cung cấp courseId khi kiểm tra mã giảm giá khoá học',
        path: ['courseId'],
      });
    }
  });
export type CouponValidateBody = z.infer<typeof CouponValidateSchema>;

export const SandboxSimulateBodySchema = z.object({
  orderId: z.string().trim().min(1, 'Thiếu orderId'),
  outcome: z.enum(['succeeded', 'failed']).default('succeeded'),
  idempotencyKey: z.string().trim().min(4).max(128).optional(),
});
export type SandboxSimulateBody = z.infer<typeof SandboxSimulateBodySchema>;

export const PaymentWebhookSchema = z.object({
  idempotencyKey: z.string().trim().min(4, 'Thiếu idempotencyKey').max(128),
  eventType: z.enum(['payment.succeeded', 'payment.failed']).default('payment.succeeded'),
  orderId: z.string().trim().min(1),
  transactionId: z.string().trim().min(1).optional(),
  amount: z.number().int().nonnegative(),
  timestamp: z.number().optional(),
});
export type PaymentWebhookPayload = z.infer<typeof PaymentWebhookSchema>;

export const OrderItemSchema = z.object({
  id: z.string(),
  itemType: OrderItemTypeSchema,
  courseId: z.string().nullable().optional(),
  planTier: PlanTierSchema.nullable().optional(),
  durationDays: z.number().int().nullable().optional(),
  title: z.string(),
  price: z.number(),
  quantity: z.number(),
});
export type OrderItem = z.infer<typeof OrderItemSchema>;

export const PaymentSummarySchema = z.object({
  id: z.string(),
  provider: PaymentProviderSchema,
  transactionId: z.string().nullable().optional(),
  amount: z.number(),
  status: PaymentStatusSchema,
  checkoutUrl: z.string().nullable().optional(),
  paidAt: z.string().nullable().optional(),
});
export type PaymentSummary = z.infer<typeof PaymentSummarySchema>;

export const OrderSchema = z.object({
  id: z.string(),
  orderId: z.string(),
  orderCode: z.string(),
  userId: z.string(),
  type: OrderTypeSchema,
  status: OrderStatusSchema,
  totalAmount: z.number(),
  discountAmount: z.number(),
  finalAmount: z.number(),
  provider: PaymentProviderSchema,
  couponCode: z.string().nullable().optional(),
  checkoutUrl: z.string().nullable().optional(),
  items: z.array(OrderItemSchema),
  payment: PaymentSummarySchema.nullable().optional(),
  paidAt: z.string().nullable().optional(),
  expiresAt: z.string().nullable().optional(),
  createdAt: z.string(),
});
export type Order = z.infer<typeof OrderSchema>;

export const SubscriptionInfoSchema = z.object({
  tier: PlanTierSchema,
  effectiveTier: PlanTierSchema,
  status: SubscriptionStatusSchema,
  autoRenew: z.boolean(),
  startedAt: z.string().nullable().optional(),
  expiresAt: z.string().nullable().optional(),
  isExpired: z.boolean(),
  daysRemaining: z.number().nullable().optional(),
});
export type SubscriptionInfo = z.infer<typeof SubscriptionInfoSchema>;

// Backwards-compatible aliases
export const ValidateCouponBodySchema = CouponValidateSchema;
export type ValidateCouponBody = CouponValidateBody;
export const PaymentWebhookPayloadSchema = PaymentWebhookSchema;
export const OrderDetailSchema = OrderSchema;
export type OrderDetail = Order;
export const SubscriptionDetailSchema = SubscriptionInfoSchema;
export type SubscriptionDetail = SubscriptionInfo;

