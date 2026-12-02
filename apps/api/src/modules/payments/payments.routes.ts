import { Router } from 'express';
import { requireAuth } from '../../middlewares/requireAuth.js';
import {
  cancelMySubscriptionHandler,
  createOrderHandler,
  getMySubscriptionHandler,
  getOrderByIdHandler,
  listMyOrdersHandler,
  paymentWebhookHandler,
  sandboxSimulateWebhookHandler,
  validateCouponHandler,
} from './payments.controller.js';

// ==========================================
// 1. Orders Router (/api/v1/orders)
// ==========================================
export const ordersRouter = Router();
ordersRouter.use(requireAuth);

ordersRouter.post('/validate-coupon', validateCouponHandler);
ordersRouter.post('/', createOrderHandler);
ordersRouter.get('/me', listMyOrdersHandler);
ordersRouter.get('/', listMyOrdersHandler);
ordersRouter.get('/:id', getOrderByIdHandler);

// ==========================================
// 2. Payments Router (/api/v1/payments)
// ==========================================
export const paymentsRouter = Router();

paymentsRouter.post('/webhook/:provider', paymentWebhookHandler);
paymentsRouter.post('/sandbox/simulate', requireAuth, sandboxSimulateWebhookHandler);

// ==========================================
// 3. Subscriptions Router (/api/v1/subscriptions)
// ==========================================
export const subscriptionsRouter = Router();
subscriptionsRouter.use(requireAuth);

subscriptionsRouter.get('/me', getMySubscriptionHandler);
subscriptionsRouter.post('/cancel', cancelMySubscriptionHandler);
subscriptionsRouter.post('/me/cancel', cancelMySubscriptionHandler);
