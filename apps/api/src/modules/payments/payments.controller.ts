import { Request, Response } from 'express';
import { Role } from '@prisma/client';
import {
  CouponValidateSchema,
  CreateOrderBodySchema,
  PaymentWebhookSchema,
  SandboxSimulateBodySchema,
} from '@devstudy/shared';
import { env } from '../../config/env.js';
import { sendError, sendSuccess } from '../../utils/response.js';
import * as paymentsService from './payments.service.js';

function handleControllerError(res: Response, err: any, fallbackMessage: string) {
  return sendError(
    res,
    err?.message || fallbackMessage,
    err?.status || 500,
    err?.code || 'INTERNAL_ERROR',
    err?.details
  );
}

function getHeaderString(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

// ==========================================
// Orders Handlers (/api/v1/orders)
// ==========================================

export async function validateCouponHandler(req: Request, res: Response) {
  try {
    const parsed = CouponValidateSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(
        res,
        'Dữ liệu kiểm tra mã giảm giá không hợp lệ',
        400,
        'VALIDATION_ERROR',
        parsed.error.flatten()
      );
    }

    const data = await paymentsService.validateCoupon(parsed.data);
    return sendSuccess(res, data);
  } catch (err: any) {
    return handleControllerError(res, err, 'Không thể kiểm tra mã giảm giá');
  }
}

export async function createOrderHandler(req: Request, res: Response) {
  try {
    const parsed = CreateOrderBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(
        res,
        'Dữ liệu tạo đơn hàng không hợp lệ',
        400,
        'VALIDATION_ERROR',
        parsed.error.flatten()
      );
    }

    const order = await paymentsService.createOrder(req.user!.userId, parsed.data);
    return sendSuccess(res, order, 201);
  } catch (err: any) {
    return handleControllerError(res, err, 'Không thể tạo đơn hàng');
  }
}

export async function listMyOrdersHandler(req: Request, res: Response) {
  try {
    const orders = await paymentsService.listMyOrders(req.user!.userId);
    return sendSuccess(res, orders);
  } catch (err: any) {
    return handleControllerError(res, err, 'Không thể tải lịch sử đơn hàng');
  }
}

export async function getOrderByIdHandler(req: Request, res: Response) {
  try {
    const order = await paymentsService.getOrderById(
      String(req.params.id),
      req.user!.userId,
      req.user!.role as Role
    );
    return sendSuccess(res, order);
  } catch (err: any) {
    return handleControllerError(res, err, 'Không thể tải chi tiết đơn hàng');
  }
}

// ==========================================
// Payments & Webhook Handlers (/api/v1/payments)
// ==========================================

export async function paymentWebhookHandler(req: Request, res: Response) {
  try {
    // 1. Verify HMAC-SHA256 signature on raw body FIRST (before schema validation)
    const rawBody =
      typeof req.rawBody === 'string' ? req.rawBody : JSON.stringify(req.body ?? {});
    const signature =
      getHeaderString(req.headers['x-webhook-signature']) ??
      getHeaderString(req.headers['x-signature']);

    if (!paymentsService.verifyWebhookSignature(rawBody, signature)) {
      return sendError(res, 'Chữ ký Webhook không hợp lệ', 401, 'INVALID_WEBHOOK_SIGNATURE');
    }

    // 2. Validate webhook payload schema
    const parsed = PaymentWebhookSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(
        res,
        'Payload Webhook không hợp lệ',
        400,
        'VALIDATION_ERROR',
        parsed.error.flatten()
      );
    }

    // 3. Process idempotently inside atomic Prisma transaction
    const result = await paymentsService.processPaymentWebhook({
      providerParam: String(req.params.provider),
      payload: parsed.data,
      rawBody,
      signature,
      ipAddress: req.ip,
      userAgent: getHeaderString(req.headers['user-agent']),
    });

    return sendSuccess(res, result, 200);
  } catch (err: any) {
    return handleControllerError(res, err, 'Lỗi xử lý Webhook thanh toán');
  }
}

export async function sandboxSimulateWebhookHandler(req: Request, res: Response) {
  try {
    if (env.NODE_ENV === 'production') {
      return sendError(
        res,
        'Tính năng giả lập webhook chỉ khả dụng ở môi trường phát triển/sandbox',
        403,
        'SANDBOX_DISABLED'
      );
    }

    const parsed = SandboxSimulateBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(
        res,
        'Dữ liệu giả lập webhook không hợp lệ',
        400,
        'VALIDATION_ERROR',
        parsed.error.flatten()
      );
    }

    const result = await paymentsService.simulateSignedWebhookForOrder({
      orderId: parsed.data.orderId,
      userId: req.user!.userId,
      userRole: req.user!.role as Role,
      outcome: parsed.data.outcome,
      idempotencyKey: parsed.data.idempotencyKey,
      ipAddress: req.ip,
      userAgent: getHeaderString(req.headers['user-agent']),
    });

    return sendSuccess(res, result, 200);
  } catch (err: any) {
    return handleControllerError(res, err, 'Không thể giả lập Webhook thanh toán');
  }
}

// ==========================================
// Subscriptions Handlers (/api/v1/subscriptions)
// ==========================================

export async function getMySubscriptionHandler(req: Request, res: Response) {
  try {
    const subscription = await paymentsService.getMySubscription(req.user!.userId);
    return sendSuccess(res, subscription);
  } catch (err: any) {
    return handleControllerError(res, err, 'Không thể tải thông tin gói dịch vụ');
  }
}

export async function cancelMySubscriptionHandler(req: Request, res: Response) {
  try {
    const subscription = await paymentsService.cancelMySubscription(req.user!.userId, {
      ipAddress: req.ip,
      userAgent: getHeaderString(req.headers['user-agent']),
    });
    return sendSuccess(res, subscription);
  } catch (err: any) {
    return handleControllerError(res, err, 'Không thể huỷ gia hạn gói PREMIUM');
  }
}
