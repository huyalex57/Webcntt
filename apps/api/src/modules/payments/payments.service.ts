import crypto from 'node:crypto';
import {
  CourseStatus,
  OrderItemType,
  OrderStatus,
  OrderType,
  PaymentProvider,
  PaymentStatus,
  PlanTier,
  Prisma,
  Role,
  SubscriptionStatus,
} from '@prisma/client';
import {
  PREMIUM_MONTHLY_PRICE_VND,
  PREMIUM_YEARLY_PRICE_VND,
  type CouponValidateBody,
  type CreateOrderBody,
  type Order,
  type PaymentWebhookPayload,
  type SubscriptionInfo,
} from '@devstudy/shared';
import { env } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';
import { resolveEffectiveSubscription } from '../../utils/subscription.js';

const WEBHOOK_TIMESTAMP_TOLERANCE_SECONDS = 300;
const ORDER_PENDING_TTL_MS = 30 * 60 * 1000;

type OrderWithRelations = Prisma.OrderGetPayload<{
  include: {
    items: true;
    payments: true;
    coupon: true;
  };
}>;

export function computeWebhookSignature(rawPayload: string): string {
  return crypto
    .createHmac('sha256', env.PAYMENT_WEBHOOK_SECRET)
    .update(rawPayload, 'utf8')
    .digest('hex');
}

export function verifyWebhookSignature(rawPayload: string, signature?: string): boolean {
  if (!signature || typeof signature !== 'string') return false;
  const normalized = signature.trim().replace(/^sha256=/i, '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(normalized)) return false;

  const expected = computeWebhookSignature(rawPayload).toLowerCase();
  const providedBuf = Buffer.from(normalized, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (providedBuf.length !== expectedBuf.length) return false;

  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

function assertWebhookTimestampFresh(timestamp?: number) {
  if (timestamp === undefined) return;
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - timestamp) > WEBHOOK_TIMESTAMP_TOLERANCE_SECONDS) {
    throw {
      status: 401,
      code: 'WEBHOOK_TIMESTAMP_EXPIRED',
      message: 'Timestamp của Webhook đã quá hạn hoặc sai lệch quá 5 phút',
    };
  }
}

function generateOrderCode(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `ORD-${datePart}-${randPart}`;
}

export function parseProvider(raw?: string, strict = false): PaymentProvider {
  if (!raw) {
    if (strict) {
      throw {
        status: 400,
        code: 'INVALID_PAYMENT_PROVIDER',
        message: 'Thiếu thông tin cổng thanh toán',
      };
    }
    return PaymentProvider.MOCK_GATEWAY;
  }

  const upper = raw.trim().toUpperCase();
  if (upper === 'MOCK' || upper === 'MOCK_GATEWAY' || upper === 'SANDBOX') {
    return PaymentProvider.MOCK_GATEWAY;
  }
  if (upper === 'VNPAY') return PaymentProvider.VNPAY;
  if (upper === 'MOMO') return PaymentProvider.MOMO;
  if (upper === 'STRIPE') return PaymentProvider.STRIPE;

  throw {
    status: 400,
    code: 'INVALID_PAYMENT_PROVIDER',
    message: `Cổng thanh toán không được hỗ trợ: ${raw}`,
  };
}

function resolveOrderType(input: {
  itemType?: 'COURSE' | 'SUBSCRIPTION';
  type?: 'COURSE_PURCHASE' | 'SUBSCRIPTION_UPGRADE';
}): OrderType {
  if (input.itemType === 'COURSE' || input.type === 'COURSE_PURCHASE') {
    return OrderType.COURSE_PURCHASE;
  }
  return OrderType.SUBSCRIPTION_UPGRADE;
}

function buildCheckoutUrl(
  orderId: string,
  orderCode: string,
  provider: PaymentProvider,
  finalAmount: number
): string | null {
  if (finalAmount === 0) return null;
  const base = env.CLIENT_URL.replace(/\/+$/, '');
  const mode = env.NODE_ENV === 'production' && provider !== PaymentProvider.MOCK_GATEWAY
    ? 'live'
    : 'sandbox';
  return `${base}/checkout/${orderId}?provider=${provider.toLowerCase()}&orderCode=${encodeURIComponent(orderCode)}&mode=${mode}`;
}

function isIdempotencyUniqueViolation(err: any): boolean {
  if (err?.code !== 'P2002') return false;
  const target = err?.meta?.target;
  if (Array.isArray(target)) {
    return target.some((col: unknown) => String(col).toLowerCase().includes('idempotency'));
  }
  if (typeof target === 'string') {
    return target.toLowerCase().includes('idempotency');
  }
  return false;
}

export function mapOrder(order: OrderWithRelations): Order {
  const latestPayment =
    order.payments.length > 0
      ? [...order.payments].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0]
      : null;

  return {
    id: order.id,
    orderId: order.id,
    orderCode: order.orderCode,
    userId: order.userId,
    type: order.type,
    status: order.status,
    totalAmount: order.totalAmount,
    discountAmount: order.discountAmount,
    finalAmount: order.finalAmount,
    provider: order.provider,
    couponCode: order.coupon?.code ?? null,
    checkoutUrl: latestPayment?.checkoutUrl ?? null,
    items: order.items.map((i) => ({
      id: i.id,
      itemType: i.itemType,
      courseId: i.courseId,
      planTier: i.planTier,
      durationDays: i.durationDays,
      title: i.title,
      price: i.price,
      quantity: i.quantity,
    })),
    payment: latestPayment
      ? {
          id: latestPayment.id,
          provider: latestPayment.provider,
          transactionId: latestPayment.transactionId,
          amount: latestPayment.amount,
          status: latestPayment.status,
          checkoutUrl: latestPayment.checkoutUrl,
          paidAt: latestPayment.paidAt?.toISOString() ?? null,
        }
      : null,
    paidAt: order.paidAt?.toISOString() ?? null,
    expiresAt: order.expiresAt?.toISOString() ?? null,
    createdAt: order.createdAt.toISOString(),
  };
}

async function resolveCouponDiscount(rawCode: string, totalAmount: number) {
  const code = rawCode.trim().toUpperCase();
  const coupon = await prisma.coupon.findUnique({ where: { code } });

  if (!coupon || !coupon.isActive) {
    throw {
      status: 400,
      code: 'INVALID_COUPON',
      message: 'Mã giảm giá không tồn tại hoặc đã ngừng áp dụng',
    };
  }

  if (coupon.expiresAt && coupon.expiresAt < new Date()) {
    throw { status: 400, code: 'COUPON_EXPIRED', message: 'Mã giảm giá đã hết hạn' };
  }

  if (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses) {
    throw { status: 400, code: 'COUPON_LIMIT_REACHED', message: 'Mã giảm giá đã hết lượt sử dụng' };
  }

  if (totalAmount < coupon.minOrderAmount) {
    throw {
      status: 400,
      code: 'COUPON_MIN_ORDER',
      message: `Đơn hàng tối thiểu ${coupon.minOrderAmount.toLocaleString('vi-VN')}đ mới áp dụng được mã này`,
    };
  }

  let discount = 0;
  if (coupon.discountPercent && coupon.discountPercent > 0) {
    discount = Math.floor((totalAmount * coupon.discountPercent) / 100);
    if (coupon.maxDiscountAmount !== null) {
      discount = Math.min(discount, coupon.maxDiscountAmount);
    }
  } else if (coupon.discountAmount && coupon.discountAmount > 0) {
    discount = coupon.discountAmount;
  }

  discount = Math.max(0, Math.min(discount, totalAmount));

  return { coupon, discountAmount: discount };
}

export async function validateCoupon(body: CouponValidateBody) {
  const orderType = resolveOrderType(body);
  let totalAmount = 0;

  if (orderType === OrderType.COURSE_PURCHASE) {
    if (!body.courseId) {
      throw { status: 400, code: 'MISSING_COURSE_ID', message: 'Thiếu mã khoá học' };
    }
    const course = await prisma.course.findUnique({
      where: { id: body.courseId },
      select: { price: true, status: true },
    });
    if (!course || course.status !== CourseStatus.PUBLISHED) {
      throw { status: 404, code: 'COURSE_NOT_FOUND', message: 'Không tìm thấy khoá học' };
    }
    totalAmount = course.price;
  } else {
    totalAmount =
      body.billingCycle === 'YEARLY' ? PREMIUM_YEARLY_PRICE_VND : PREMIUM_MONTHLY_PRICE_VND;
  }

  const { coupon, discountAmount } = await resolveCouponDiscount(body.code, totalAmount);

  return {
    valid: true,
    code: coupon.code,
    discountPercent: coupon.discountPercent,
    discountAmount,
    totalAmount,
    finalAmount: Math.max(0, totalAmount - discountAmount),
  };
}

async function expireStalePendingOrders(userId?: string) {
  const now = new Date();
  const staleWhere: Prisma.OrderWhereInput = {
    status: OrderStatus.PENDING,
    expiresAt: { lt: now },
    ...(userId ? { userId } : {}),
  };

  const staleOrders = await prisma.order.findMany({
    where: staleWhere,
    select: { id: true },
  });

  if (staleOrders.length === 0) return;

  const staleIds = staleOrders.map((o) => o.id);
  await prisma.$transaction([
    prisma.order.updateMany({
      where: { id: { in: staleIds }, status: OrderStatus.PENDING },
      data: { status: OrderStatus.CANCELED },
    }),
    prisma.payment.updateMany({
      where: { orderId: { in: staleIds }, status: PaymentStatus.PENDING },
      data: { status: PaymentStatus.FAILED },
    }),
  ]);
}

async function fulfillPaidOrderInTx(
  tx: Prisma.TransactionClient,
  order: {
    id: string;
    orderCode: string;
    userId: string;
    type: OrderType;
    finalAmount: number;
    couponId: string | null;
    metadata: Prisma.JsonValue;
    items: Array<{
      itemType: OrderItemType;
      courseId: string | null;
      planTier: PlanTier | null;
      durationDays: number | null;
      title: string;
    }>;
  },
  now: Date,
  options?: { enforceCouponMaxUses?: boolean }
) {
  if (order.couponId) {
    const coupon = await tx.coupon.findUnique({
      where: { id: order.couponId },
      select: { id: true, maxUses: true },
    });

    if (coupon) {
      const updatedCoupon = await tx.coupon.updateMany({
        where: {
          id: coupon.id,
          ...(coupon.maxUses !== null ? { usedCount: { lt: coupon.maxUses } } : {}),
        },
        data: { usedCount: { increment: 1 } },
      });

      if (options?.enforceCouponMaxUses && updatedCoupon.count === 0) {
        throw {
          status: 400,
          code: 'COUPON_LIMIT_REACHED',
          message: 'Mã giảm giá đã hết lượt sử dụng',
        };
      }
    }
  }

  if (order.type === OrderType.COURSE_PURCHASE) {
    for (const item of order.items) {
      if (item.itemType !== OrderItemType.COURSE || !item.courseId) continue;

      const totalLessons = await tx.lesson.count({
        where: { section: { courseId: item.courseId } },
      });
      const createdEnrollment = await tx.enrollment.createMany({
        data: [
          {
            userId: order.userId,
            courseId: item.courseId,
            orderId: order.id,
            progress: 0,
            completedLessons: 0,
            totalLessons,
            certificateIssued: false,
          },
        ],
        skipDuplicates: true,
      });

      if (createdEnrollment.count > 0) {
        await tx.course.update({
          where: { id: item.courseId },
          data: { studentsCount: { increment: 1 } },
        });
      }
    }
  } else if (order.type === OrderType.SUBSCRIPTION_UPGRADE) {
    const subItem = order.items.find((i) => i.itemType === OrderItemType.SUBSCRIPTION);
    const meta = (order.metadata as Record<string, any> | null) ?? {};
    const durationDays =
      subItem?.durationDays && subItem.durationDays > 0
        ? subItem.durationDays
        : typeof meta.durationDays === 'number' && meta.durationDays > 0
          ? meta.durationDays
          : 30;

    const existingSub = await tx.subscription.findUnique({
      where: { userId: order.userId },
    });

    const hasUnexpiredPremium = Boolean(
      existingSub &&
        existingSub.tier === PlanTier.PREMIUM &&
        (existingSub.status === SubscriptionStatus.ACTIVE ||
          existingSub.status === SubscriptionStatus.CANCELED) &&
        existingSub.expiresAt &&
        existingSub.expiresAt.getTime() > now.getTime()
    );

    const baseDate = hasUnexpiredPremium && existingSub?.expiresAt ? existingSub.expiresAt : now;
    const newExpiresAt = new Date(baseDate.getTime() + durationDays * 24 * 60 * 60 * 1000);

    // Strictly updates Subscription only — never modifies User.role or Enrollments.
    await tx.subscription.upsert({
      where: { userId: order.userId },
      update: {
        tier: PlanTier.PREMIUM,
        status: SubscriptionStatus.ACTIVE,
        startedAt: hasUnexpiredPremium && existingSub ? existingSub.startedAt : now,
        expiresAt: newExpiresAt,
      },
      create: {
        userId: order.userId,
        tier: PlanTier.PREMIUM,
        status: SubscriptionStatus.ACTIVE,
        startedAt: now,
        expiresAt: newExpiresAt,
      },
    });
  }
}

export async function createOrder(userId: string, body: CreateOrderBody): Promise<Order> {
  const orderType = resolveOrderType(body);
  let totalAmount = 0;
  let itemTitle = '';
  let courseId: string | null = null;
  let planTier: PlanTier | null = null;
  let durationDays: number | null = null;
  let itemType: OrderItemType = OrderItemType.COURSE;

  if (orderType === OrderType.COURSE_PURCHASE) {
    if (!body.courseId) {
      throw { status: 400, code: 'MISSING_COURSE_ID', message: 'Cần cung cấp courseId khi mua khoá học' };
    }

    const course = await prisma.course.findUnique({
      where: { id: body.courseId },
      select: { id: true, title: true, price: true, status: true, instructorId: true },
    });

    if (!course || course.status !== CourseStatus.PUBLISHED) {
      throw { status: 404, code: 'COURSE_NOT_FOUND', message: 'Không tìm thấy khoá học để đăng ký' };
    }

    if (course.instructorId === userId) {
      throw {
        status: 400,
        code: 'CANNOT_BUY_OWN_COURSE',
        message: 'Giảng viên không cần mua khoá học do chính mình tạo',
      };
    }

    const alreadyEnrolled = await prisma.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId: course.id } },
      select: { id: true },
    });
    if (alreadyEnrolled) {
      throw {
        status: 409,
        code: 'ALREADY_ENROLLED',
        message: 'Bạn đã đăng ký khoá học này rồi',
      };
    }

    totalAmount = course.price;
    itemTitle = course.title;
    courseId = course.id;
    itemType = OrderItemType.COURSE;
  } else {
    durationDays = body.billingCycle === 'YEARLY' ? 365 : 30;
    totalAmount =
      body.billingCycle === 'YEARLY' ? PREMIUM_YEARLY_PRICE_VND : PREMIUM_MONTHLY_PRICE_VND;
    itemTitle =
      body.billingCycle === 'YEARLY'
        ? 'Gói DevStudy PREMIUM (12 tháng)'
        : 'Gói DevStudy PREMIUM (1 tháng)';
    planTier = PlanTier.PREMIUM;
    itemType = OrderItemType.SUBSCRIPTION;
  }

  let couponId: string | null = null;
  let discountAmount = 0;

  if (body.couponCode && body.couponCode.trim()) {
    const resolved = await resolveCouponDiscount(body.couponCode, totalAmount);
    couponId = resolved.coupon.id;
    discountAmount = resolved.discountAmount;
  }

  const finalAmount = Math.max(0, totalAmount - discountAmount);
  const provider = parseProvider(body.provider);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ORDER_PENDING_TTL_MS);

  const created = await prisma.$transaction(async (tx) => {
    // Auto-cancel previous duplicate PENDING orders for the same target
    const duplicatePendingWhere: Prisma.OrderWhereInput = {
      userId,
      type: orderType,
      status: OrderStatus.PENDING,
      ...(courseId ? { items: { some: { courseId } } } : {}),
    };
    const duplicatePending = await tx.order.findMany({
      where: duplicatePendingWhere,
      select: { id: true },
    });
    if (duplicatePending.length > 0) {
      const dupIds = duplicatePending.map((o) => o.id);
      await tx.order.updateMany({
        where: { id: { in: dupIds }, status: OrderStatus.PENDING },
        data: { status: OrderStatus.CANCELED },
      });
      await tx.payment.updateMany({
        where: { orderId: { in: dupIds }, status: PaymentStatus.PENDING },
        data: { status: PaymentStatus.FAILED },
      });
    }

    const orderCode = generateOrderCode();
    const order = await tx.order.create({
      data: {
        orderCode,
        userId,
        type: orderType,
        status: finalAmount === 0 ? OrderStatus.PAID : OrderStatus.PENDING,
        totalAmount,
        discountAmount,
        finalAmount,
        provider,
        couponId,
        metadata:
          orderType === OrderType.SUBSCRIPTION_UPGRADE
            ? { billingCycle: body.billingCycle, durationDays }
            : { courseId },
        paidAt: finalAmount === 0 ? now : null,
        expiresAt,
        items: {
          create: [
            {
              itemType,
              courseId,
              planTier,
              durationDays,
              title: itemTitle,
              price: totalAmount,
              quantity: 1,
            },
          ],
        },
      },
      include: {
        items: true,
        payments: true,
        coupon: true,
      },
    });

    const checkoutUrl = buildCheckoutUrl(order.id, order.orderCode, provider, finalAmount);

    await tx.payment.create({
      data: {
        orderId: order.id,
        provider,
        amount: finalAmount,
        status: finalAmount === 0 ? PaymentStatus.SUCCEEDED : PaymentStatus.PENDING,
        checkoutUrl,
        paidAt: finalAmount === 0 ? now : null,
      },
    });

    // Option A: orders with finalAmount === 0 (free course or 100% coupon) are fulfilled immediately.
    if (finalAmount === 0) {
      await fulfillPaidOrderInTx(tx, order, now, { enforceCouponMaxUses: true });
      await tx.auditLog.create({
        data: {
          userId,
          action: 'ORDER_FREE_FULFILLED',
          resource: 'Order',
          resourceId: order.id,
          metadata: {
            orderCode: order.orderCode,
            type: order.type,
            finalAmount: 0,
            couponId,
          },
        },
      });
    }

    return tx.order.findUniqueOrThrow({
      where: { id: order.id },
      include: { items: true, payments: true, coupon: true },
    });
  });

  return mapOrder(created);
}

export async function processPaymentWebhook(params: {
  providerParam: string;
  payload: PaymentWebhookPayload;
  rawBody: string;
  signature?: string;
  ipAddress?: string;
  userAgent?: string;
}) {
  if (!verifyWebhookSignature(params.rawBody, params.signature)) {
    throw {
      status: 401,
      code: 'INVALID_WEBHOOK_SIGNATURE',
      message: 'Chữ ký Webhook không hợp lệ',
    };
  }

  const provider = parseProvider(params.providerParam, true);
  assertWebhookTimestampFresh(params.payload.timestamp);

  const { idempotencyKey, eventType, orderId, transactionId, amount } = params.payload;

  const existingEvent = await prisma.webhookEvent.findUnique({
    where: { idempotencyKey },
  });
  if (existingEvent) {
    return {
      processed: false,
      alreadyProcessed: true,
      idempotencyKey,
      orderId: existingEvent.orderId ?? orderId,
    };
  }

  const now = new Date();

  try {
    const result = await prisma.$transaction(async (tx) => {
      await tx.webhookEvent.create({
        data: {
          provider,
          idempotencyKey,
          eventType,
          orderId,
          payload: params.payload as unknown as Prisma.InputJsonValue,
          signature: params.signature || '',
          status: 'PROCESSED',
          processedAt: now,
        },
      });

      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { items: true, payments: true, coupon: true },
      });

      if (!order) {
        throw { status: 404, code: 'ORDER_NOT_FOUND', message: 'Không tìm thấy đơn hàng' };
      }

      if (order.provider !== provider) {
        throw {
          status: 400,
          code: 'PROVIDER_MISMATCH',
          message: `Cổng thanh toán webhook (${provider}) không khớp đơn hàng (${order.provider})`,
        };
      }

      if (eventType === 'payment.failed') {
        const failedOrder = await tx.order.updateMany({
          where: { id: order.id, status: OrderStatus.PENDING },
          data: { status: OrderStatus.FAILED },
        });

        if (failedOrder.count === 0) {
          return {
            processed: false,
            alreadyProcessed: true,
            idempotencyKey,
            orderId: order.id,
            orderStatus: order.status,
          };
        }

        const updatedPayment = await tx.payment.updateMany({
          where: { orderId: order.id, status: PaymentStatus.PENDING },
          data: {
            status: PaymentStatus.FAILED,
            transactionId: transactionId || `FAIL-${Date.now()}`,
            rawPayload: params.payload as unknown as Prisma.InputJsonValue,
          },
        });

        if (updatedPayment.count === 0) {
          await tx.payment.create({
            data: {
              orderId: order.id,
              provider,
              amount: order.finalAmount,
              status: PaymentStatus.FAILED,
              transactionId: transactionId || `FAIL-${Date.now()}`,
              rawPayload: params.payload as unknown as Prisma.InputJsonValue,
            },
          });
        }

        await tx.auditLog.create({
          data: {
            userId: order.userId,
            action: 'PAYMENT_WEBHOOK_FAILED',
            resource: 'Order',
            resourceId: order.id,
            metadata: { idempotencyKey, orderCode: order.orderCode, provider },
            ipAddress: params.ipAddress,
            userAgent: params.userAgent,
          },
        });

        return {
          processed: true,
          alreadyProcessed: false,
          idempotencyKey,
          orderId: order.id,
          orderStatus: OrderStatus.FAILED,
        };
      }

      if (amount !== order.finalAmount) {
        throw {
          status: 400,
          code: 'AMOUNT_MISMATCH',
          message: `Số tiền thanh toán (${amount}) không khớp giá trị đơn hàng (${order.finalAmount})`,
        };
      }

      const updated = await tx.order.updateMany({
        where: { id: order.id, status: OrderStatus.PENDING },
        data: {
          status: OrderStatus.PAID,
          paidAt: now,
        },
      });

      if (updated.count === 0) {
        return {
          processed: false,
          alreadyProcessed: true,
          idempotencyKey,
          orderId: order.id,
          orderStatus: order.status,
        };
      }

      const txId = transactionId || `TX-${Date.now()}`;
      const updatedPayment = await tx.payment.updateMany({
        where: { orderId: order.id, status: PaymentStatus.PENDING },
        data: {
          status: PaymentStatus.SUCCEEDED,
          transactionId: txId,
          paidAt: now,
          rawPayload: params.payload as unknown as Prisma.InputJsonValue,
        },
      });

      if (updatedPayment.count === 0) {
        await tx.payment.create({
          data: {
            orderId: order.id,
            provider,
            amount: order.finalAmount,
            status: PaymentStatus.SUCCEEDED,
            transactionId: txId,
            paidAt: now,
            rawPayload: params.payload as unknown as Prisma.InputJsonValue,
          },
        });
      }

      await fulfillPaidOrderInTx(tx, order, now);

      await tx.auditLog.create({
        data: {
          userId: order.userId,
          action: 'PAYMENT_WEBHOOK_SUCCEEDED',
          resource: 'Order',
          resourceId: order.id,
          metadata: {
            idempotencyKey,
            orderCode: order.orderCode,
            type: order.type,
            finalAmount: order.finalAmount,
            provider,
            transactionId: txId,
          },
          ipAddress: params.ipAddress,
          userAgent: params.userAgent,
        },
      });

      return {
        processed: true,
        alreadyProcessed: false,
        idempotencyKey,
        orderId: order.id,
        orderStatus: OrderStatus.PAID,
      };
    });

    return result;
  } catch (err: any) {
    if (isIdempotencyUniqueViolation(err)) {
      return {
        processed: false,
        alreadyProcessed: true,
        idempotencyKey,
        orderId,
      };
    }
    throw err;
  }
}

export async function simulateSignedWebhookForOrder(params: {
  orderId: string;
  userId: string;
  userRole: Role;
  outcome?: 'succeeded' | 'failed';
  idempotencyKey?: string;
  ipAddress?: string;
  userAgent?: string;
}) {
  if (env.NODE_ENV === 'production') {
    throw {
      status: 403,
      code: 'SANDBOX_DISABLED',
      message: 'Tính năng giả lập webhook chỉ khả dụng ở môi trường phát triển/sandbox',
    };
  }

  const order = await prisma.order.findUnique({ where: { id: params.orderId } });
  if (!order) {
    throw { status: 404, code: 'ORDER_NOT_FOUND', message: 'Không tìm thấy đơn hàng' };
  }

  if (order.userId !== params.userId && params.userRole !== Role.ADMIN) {
    throw { status: 403, code: 'FORBIDDEN', message: 'Bạn không có quyền thao tác đơn hàng này' };
  }

  if (
    order.status === OrderStatus.PENDING &&
    order.expiresAt &&
    order.expiresAt.getTime() < Date.now()
  ) {
    await expireStalePendingOrders(order.userId);
    throw {
      status: 400,
      code: 'ORDER_EXPIRED',
      message: 'Đơn hàng đã quá thời hạn thanh toán (30 phút), vui lòng tạo đơn hàng mới',
    };
  }

  const outcome = params.outcome === 'failed' ? 'failed' : 'succeeded';
  const payload: PaymentWebhookPayload = {
    idempotencyKey: params.idempotencyKey?.trim() || `evt_sandbox_${order.id}_${outcome}`,
    eventType: outcome === 'failed' ? 'payment.failed' : 'payment.succeeded',
    orderId: order.id,
    transactionId: `SANDBOX-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    amount: order.finalAmount,
    timestamp: Math.floor(Date.now() / 1000),
  };

  const rawBody = JSON.stringify(payload);
  const signature = computeWebhookSignature(rawBody);

  return processPaymentWebhook({
    providerParam: order.provider,
    payload,
    rawBody,
    signature,
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });
}

export async function listMyOrders(userId: string): Promise<Order[]> {
  await expireStalePendingOrders(userId);
  const rows = await prisma.order.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    include: { items: true, payments: true, coupon: true },
  });

  return rows.map(mapOrder);
}

export async function getOrderById(
  orderId: string,
  userId: string,
  userRole: Role
): Promise<Order> {
  const existing = await prisma.order.findUnique({
    where: { id: orderId },
    include: { items: true, payments: true, coupon: true },
  });

  if (!existing) {
    throw { status: 404, code: 'ORDER_NOT_FOUND', message: 'Không tìm thấy đơn hàng' };
  }

  if (existing.userId !== userId && userRole !== Role.ADMIN) {
    throw { status: 403, code: 'FORBIDDEN', message: 'Bạn không có quyền xem đơn hàng này' };
  }

  if (
    existing.status === OrderStatus.PENDING &&
    existing.expiresAt &&
    existing.expiresAt.getTime() < Date.now()
  ) {
    await expireStalePendingOrders(existing.userId);
    const refreshed = await prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { items: true, payments: true, coupon: true },
    });
    return mapOrder(refreshed);
  }

  return mapOrder(existing);
}

export async function getMySubscription(userId: string): Promise<SubscriptionInfo> {
  const info = await resolveEffectiveSubscription(userId);
  return {
    tier: info.tier,
    effectiveTier: info.effectiveTier,
    status: info.status,
    autoRenew: info.autoRenew,
    startedAt: info.startedAt?.toISOString() ?? null,
    expiresAt: info.expiresAt?.toISOString() ?? null,
    isExpired: info.isExpired,
    daysRemaining: info.daysRemaining,
  };
}

export async function cancelMySubscription(
  userId: string,
  meta: { ipAddress?: string; userAgent?: string }
): Promise<SubscriptionInfo> {
  const effective = await resolveEffectiveSubscription(userId);
  const existing = await prisma.subscription.findUnique({ where: { userId } });

  if (!existing || effective.effectiveTier !== PlanTier.PREMIUM) {
    throw {
      status: 400,
      code: 'NO_ACTIVE_PREMIUM',
      message: 'Tài khoản hiện không có gói PREMIUM đang hoạt động',
    };
  }

  if (existing.status !== SubscriptionStatus.CANCELED) {
    await prisma.$transaction(async (tx) => {
      await tx.subscription.update({
        where: { userId },
        data: { status: SubscriptionStatus.CANCELED },
      });

      await tx.auditLog.create({
        data: {
          userId,
          action: 'SUBSCRIPTION_CANCELED',
          resource: 'Subscription',
          resourceId: existing.id,
          metadata: {
            previousTier: existing.tier,
            previousStatus: existing.status,
            expiresAt: existing.expiresAt?.toISOString() ?? null,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
      });
    });
  }

  return getMySubscription(userId);
}
