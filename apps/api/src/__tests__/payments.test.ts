import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { PlanTier, SubscriptionStatus } from '@prisma/client';
import { app } from '../index.js';
import { prisma } from '../config/prisma.js';
import { redis } from '../config/redis.js';
import { computeWebhookSignature } from '../modules/payments/payments.service.js';

describe('Orders, Signed Idempotent Webhooks & Subscription Lifecycle Tests (Epic #53)', () => {
  let studentFreeToken: string;
  let studentFreeId: string;
  let otherStudentToken: string;
  let testCourseId: string;
  let createdFixtureCourseId: string | null = null;
  let initialCourseStudentsCount = 0;
  let initialCouponUsedCount = 0;
  let initialSubSnapshot: {
    tier: PlanTier;
    status: SubscriptionStatus;
    startedAt: Date;
    expiresAt: Date | null;
  } | null = null;

  const createdOrderIds: string[] = [];
  const createdIdempotencyKeys: string[] = [];
  let purchasedCourseOrderId = '';
  let purchasedCourseFinalAmount = 0;
  let courseWebhookRawBody = '';
  let courseWebhookSig = '';
  let courseWebhookIdempotencyKey = '';

  beforeAll(async () => {
    const [stuFree, otherStu] = await Promise.all([
      request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'huy.nd@edu.vn', password: 'password123' }),
      request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'linh.tt@edu.vn', password: 'password123' }),
    ]);

    expect(stuFree.status).toBe(200);
    expect(otherStu.status).toBe(200);

    studentFreeToken = stuFree.body.data.accessToken;
    studentFreeId = stuFree.body.data.user.id;
    otherStudentToken = otherStu.body.data.accessToken;

    // Pick a published paid course that huy.nd@edu.vn is not yet enrolled in
    const enrolled = await prisma.enrollment.findMany({
      where: { userId: studentFreeId },
      select: { courseId: true },
    });
    const enrolledIds = enrolled.map((e) => e.courseId);

    let candidateCourse = await prisma.course.findFirst({
      where: {
        status: 'PUBLISHED',
        price: { gt: 0 },
        instructorId: { not: studentFreeId },
        ...(enrolledIds.length > 0 ? { id: { notIn: enrolledIds } } : {}),
      },
      orderBy: { price: 'desc' },
    });

    if (!candidateCourse) {
      const instructor = await prisma.user.findUnique({
        where: { email: 'bao.tq@hust.edu.vn' },
      });
      expect(instructor).not.toBeNull();
      candidateCourse = await prisma.course.create({
        data: {
          slug: `payments-test-course-${Date.now()}`,
          title: 'Khoá học Thanh toán Thực chiến (Fixture)',
          description: 'Khoá học tạm phục vụ kiểm thử đơn hàng và webhook thanh toán.',
          category: 'Backend & Microservices',
          price: 499000,
          originalPrice: 899000,
          level: 'INTERMEDIATE',
          status: 'PUBLISHED',
          instructorId: instructor!.id,
          instructorName: instructor!.displayName,
        },
      });
      createdFixtureCourseId = candidateCourse.id;
    }

    expect(candidateCourse).not.toBeNull();
    testCourseId = candidateCourse.id;
    initialCourseStudentsCount = candidateCourse.studentsCount;

    const coupon = await prisma.coupon.findUnique({ where: { code: 'DEVSTUDY20' } });
    expect(coupon).not.toBeNull();
    initialCouponUsedCount = coupon!.usedCount;

    const existingSub = await prisma.subscription.findUnique({
      where: { userId: studentFreeId },
    });
    if (existingSub) {
      initialSubSnapshot = {
        tier: existingSub.tier,
        status: existingSub.status,
        startedAt: existingSub.startedAt,
        expiresAt: existingSub.expiresAt,
      };
    }

    // Ensure student starts on FREE for TC-04 assertions
    await prisma.subscription.upsert({
      where: { userId: studentFreeId },
      update: {
        tier: PlanTier.FREE,
        status: SubscriptionStatus.ACTIVE,
        expiresAt: null,
      },
      create: {
        userId: studentFreeId,
        tier: PlanTier.FREE,
        status: SubscriptionStatus.ACTIVE,
        expiresAt: null,
      },
    });
  });

  afterAll(async () => {
    if (createdIdempotencyKeys.length > 0) {
      await prisma.webhookEvent.deleteMany({
        where: { idempotencyKey: { in: createdIdempotencyKeys } },
      });
    }

    if (createdOrderIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: { resource: 'Order', resourceId: { in: createdOrderIds } },
      });
      await prisma.enrollment.deleteMany({
        where: { userId: studentFreeId, courseId: testCourseId },
      });
      await prisma.order.deleteMany({
        where: { id: { in: createdOrderIds } },
      });
    }

    await prisma.auditLog.deleteMany({
      where: {
        userId: studentFreeId,
        action: 'SUBSCRIPTION_CANCELED',
      },
    });

    if (createdFixtureCourseId) {
      await prisma.course.deleteMany({
        where: { id: createdFixtureCourseId },
      });
    } else if (testCourseId) {
      await prisma.course.update({
        where: { id: testCourseId },
        data: { studentsCount: initialCourseStudentsCount },
      });
    }

    await prisma.coupon.updateMany({
      where: { code: 'DEVSTUDY20' },
      data: { usedCount: initialCouponUsedCount },
    });

    if (initialSubSnapshot) {
      await prisma.subscription.update({
        where: { userId: studentFreeId },
        data: {
          tier: initialSubSnapshot.tier,
          status: initialSubSnapshot.status,
          startedAt: initialSubSnapshot.startedAt,
          expiresAt: initialSubSnapshot.expiresAt,
        },
      });
    }

    await prisma.$disconnect();
    redis.disconnect();
  });

  it('TC-01: Tạo đơn mua khoá học (có và không có Coupon), không tự cấp Enrollment, và chặn IDOR khi user khác xem đơn', async () => {
    // 1. Validate coupon DEVSTUDY20
    const couponRes = await request(app)
      .post('/api/v1/orders/validate-coupon')
      .set('Authorization', `Bearer ${studentFreeToken}`)
      .send({
        code: 'DEVSTUDY20',
        itemType: 'COURSE',
        courseId: testCourseId,
      });

    expect(couponRes.status).toBe(200);
    expect(couponRes.body.data.code).toBe('DEVSTUDY20');
    expect(couponRes.body.data.discountAmount).toBeGreaterThan(0);
    expect(couponRes.body.data.finalAmount).toBe(
      couponRes.body.data.totalAmount - couponRes.body.data.discountAmount
    );

    // 2. Create order WITHOUT coupon
    const noCouponRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${studentFreeToken}`)
      .send({
        itemType: 'COURSE',
        courseId: testCourseId,
        provider: 'VNPAY',
      });

    expect(noCouponRes.status).toBe(201);
    expect(noCouponRes.body.data.status).toBe('PENDING');
    expect(noCouponRes.body.data.discountAmount).toBe(0);
    expect(noCouponRes.body.data.checkoutUrl).toContain(`/checkout/${noCouponRes.body.data.orderId}`);
    createdOrderIds.push(noCouponRes.body.data.orderId);

    // 3. Create order WITH coupon DEVSTUDY20 (auto-cancels previous pending order for same course)
    const withCouponRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${studentFreeToken}`)
      .send({
        itemType: 'COURSE',
        courseId: testCourseId,
        couponCode: 'DEVSTUDY20',
        provider: 'VNPAY',
      });

    expect(withCouponRes.status).toBe(201);
    expect(withCouponRes.body.data.status).toBe('PENDING');
    expect(withCouponRes.body.data.orderId).toBe(withCouponRes.body.data.id);
    expect(withCouponRes.body.data.discountAmount).toBe(couponRes.body.data.discountAmount);
    expect(withCouponRes.body.data.finalAmount).toBe(couponRes.body.data.finalAmount);
    expect(withCouponRes.body.data.checkoutUrl).toBeTruthy();

    purchasedCourseOrderId = withCouponRes.body.data.orderId;
    purchasedCourseFinalAmount = withCouponRes.body.data.finalAmount;
    createdOrderIds.push(purchasedCourseOrderId);

    // Confirm NO enrollment was created yet (only signed webhook can grant enrollment)
    const enrollmentBefore = await prisma.enrollment.findUnique({
      where: { userId_courseId: { userId: studentFreeId, courseId: testCourseId } },
    });
    expect(enrollmentBefore).toBeNull();

    // 4. Anti-IDOR: another student cannot read this order
    const idorRes = await request(app)
      .get(`/api/v1/orders/${purchasedCourseOrderId}`)
      .set('Authorization', `Bearer ${otherStudentToken}`);
    expect(idorRes.status).toBe(403);
    expect(idorRes.body.error?.code).toBe('FORBIDDEN');

    // Owner can view order history and detail
    const myOrdersRes = await request(app)
      .get('/api/v1/orders/me')
      .set('Authorization', `Bearer ${studentFreeToken}`);
    expect(myOrdersRes.status).toBe(200);
    expect(myOrdersRes.body.data.some((o: any) => o.orderId === purchasedCourseOrderId)).toBe(true);
  });

  it('TC-02: Chặn Webhook thiếu/sai chữ ký HMAC (401), chấp nhận chữ ký hợp lệ để cập nhật PAID + Enrollment + Coupon + AuditLog', async () => {
    courseWebhookIdempotencyKey = `evt_test_course_${Date.now()}`;
    createdIdempotencyKeys.push(courseWebhookIdempotencyKey);

    const payload = {
      idempotencyKey: courseWebhookIdempotencyKey,
      eventType: 'payment.succeeded',
      orderId: purchasedCourseOrderId,
      transactionId: `VNPAY-TEST-${Date.now()}`,
      amount: purchasedCourseFinalAmount,
      timestamp: Math.floor(Date.now() / 1000),
    };
    courseWebhookRawBody = JSON.stringify(payload);
    courseWebhookSig = computeWebhookSignature(courseWebhookRawBody);

    // 1. Missing signature -> 401
    const noSigRes = await request(app)
      .post('/api/v1/payments/webhook/vnpay')
      .set('Content-Type', 'application/json')
      .send(courseWebhookRawBody);
    expect(noSigRes.status).toBe(401);
    expect(noSigRes.body.error?.code).toBe('INVALID_WEBHOOK_SIGNATURE');

    // 2. Wrong signature -> 401
    const badSigRes = await request(app)
      .post('/api/v1/payments/webhook/vnpay')
      .set('Content-Type', 'application/json')
      .set('x-webhook-signature', '0'.repeat(64))
      .send(courseWebhookRawBody);
    expect(badSigRes.status).toBe(401);
    expect(badSigRes.body.error?.code).toBe('INVALID_WEBHOOK_SIGNATURE');

    // Order must still be PENDING
    const pendingOrder = await prisma.order.findUnique({ where: { id: purchasedCourseOrderId } });
    expect(pendingOrder?.status).toBe('PENDING');

    // 3. Valid HMAC-SHA256 signature -> 200 OK
    const validRes = await request(app)
      .post('/api/v1/payments/webhook/vnpay')
      .set('Content-Type', 'application/json')
      .set('x-webhook-signature', courseWebhookSig)
      .send(courseWebhookRawBody);

    expect(validRes.status).toBe(200);
    expect(validRes.body.data.processed).toBe(true);
    expect(validRes.body.data.alreadyProcessed).toBe(false);
    expect(validRes.body.data.orderStatus).toBe('PAID');

    // Verify DB state atomically updated
    const [paidOrder, payment, enrollment, coupon, auditLog] = await Promise.all([
      prisma.order.findUnique({ where: { id: purchasedCourseOrderId } }),
      prisma.payment.findFirst({ where: { orderId: purchasedCourseOrderId } }),
      prisma.enrollment.findUnique({
        where: { userId_courseId: { userId: studentFreeId, courseId: testCourseId } },
      }),
      prisma.coupon.findUnique({ where: { code: 'DEVSTUDY20' } }),
      prisma.auditLog.findFirst({
        where: {
          resource: 'Order',
          resourceId: purchasedCourseOrderId,
          action: 'PAYMENT_WEBHOOK_SUCCEEDED',
        },
      }),
    ]);

    expect(paidOrder?.status).toBe('PAID');
    expect(payment?.status).toBe('SUCCEEDED');
    expect(enrollment).not.toBeNull();
    expect(coupon?.usedCount).toBe(initialCouponUsedCount + 1);
    expect(auditLog).not.toBeNull();

    // 4. Attempting to re-buy an already enrolled course -> 409 ALREADY_ENROLLED
    const dupOrderRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${studentFreeToken}`)
      .send({
        itemType: 'COURSE',
        courseId: testCourseId,
      });
    expect(dupOrderRes.status).toBe(409);
    expect(dupOrderRes.body.error?.code).toBe('ALREADY_ENROLLED');
  });

  it('TC-03: Idempotency — Gửi trùng Webhook tuần tự và song song không lỗi 500 và không cộng dồn Coupon/Enrollment', async () => {
    const [replay1, replay2] = await Promise.all([
      request(app)
        .post('/api/v1/payments/webhook/vnpay')
        .set('Content-Type', 'application/json')
        .set('x-webhook-signature', courseWebhookSig)
        .send(courseWebhookRawBody),
      request(app)
        .post('/api/v1/payments/webhook/vnpay')
        .set('Content-Type', 'application/json')
        .set('x-webhook-signature', courseWebhookSig)
        .send(courseWebhookRawBody),
    ]);

    expect(replay1.status).toBe(200);
    expect(replay2.status).toBe(200);
    expect(replay1.body.data.alreadyProcessed).toBe(true);
    expect(replay2.body.data.alreadyProcessed).toBe(true);

    const [coupon, course] = await Promise.all([
      prisma.coupon.findUnique({ where: { code: 'DEVSTUDY20' } }),
      prisma.course.findUnique({ where: { id: testCourseId } }),
    ]);
    expect(coupon?.usedCount).toBe(initialCouponUsedCount + 1);
    expect(course?.studentsCount).toBe(initialCourseStudentsCount + 1);
  });

  it('TC-04: Vòng đời Subscription — Nâng cấp PREMIUM giữ nguyên role STUDENT, cộng dồn gia hạn, huỷ gia hạn giữ quyền tới expiresAt, và tự hạ về FREE khi hết hạn mà không mất Enrollment', async () => {
    // 1. Create SUBSCRIPTION order (MONTHLY)
    const subOrder1Res = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${studentFreeToken}`)
      .send({
        itemType: 'SUBSCRIPTION',
        billingCycle: 'MONTHLY',
        provider: 'MOCK_GATEWAY',
      });
    expect(subOrder1Res.status).toBe(201);
    expect(subOrder1Res.body.data.status).toBe('PENDING');
    const subOrder1Id = subOrder1Res.body.data.orderId;
    createdOrderIds.push(subOrder1Id);

    // 2. Confirm via /api/v1/payments/sandbox/simulate
    const simKey1 = `evt_sandbox_sub1_${Date.now()}`;
    createdIdempotencyKeys.push(simKey1);
    const simRes = await request(app)
      .post('/api/v1/payments/sandbox/simulate')
      .set('Authorization', `Bearer ${studentFreeToken}`)
      .send({
        orderId: subOrder1Id,
        outcome: 'succeeded',
        idempotencyKey: simKey1,
      });

    expect(simRes.status).toBe(200);
    expect(simRes.body.data.orderStatus).toBe('PAID');

    // Verify subscription is PREMIUM, autoRenew = true, role remains STUDENT
    const [subMe1, userMe1, premTest1, lecTest1] = await Promise.all([
      request(app)
        .get('/api/v1/subscriptions/me')
        .set('Authorization', `Bearer ${studentFreeToken}`),
      request(app)
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${studentFreeToken}`),
      request(app)
        .get('/api/v1/test/premium-only')
        .set('Authorization', `Bearer ${studentFreeToken}`),
      request(app)
        .get('/api/v1/test/lecturer-only')
        .set('Authorization', `Bearer ${studentFreeToken}`),
    ]);

    expect(subMe1.status).toBe(200);
    expect(subMe1.body.data.effectiveTier).toBe('PREMIUM');
    expect(subMe1.body.data.status).toBe('ACTIVE');
    expect(subMe1.body.data.autoRenew).toBe(true);
    expect(subMe1.body.data.expiresAt).toBeTruthy();

    expect(userMe1.status).toBe(200);
    expect(userMe1.body.data.plan).toBe('PREMIUM');
    expect(userMe1.body.data.role).toBe('STUDENT');

    expect(premTest1.status).toBe(200);
    expect(lecTest1.status).toBe(403);

    const firstExpiresAtMs = new Date(subMe1.body.data.expiresAt).getTime();

    // 3. Renew +30 days while active -> expiresAt must stack (+30d)
    const subOrder2Res = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${studentFreeToken}`)
      .send({
        itemType: 'SUBSCRIPTION',
        billingCycle: 'MONTHLY',
        provider: 'MOCK_GATEWAY',
      });
    expect(subOrder2Res.status).toBe(201);
    const subOrder2Id = subOrder2Res.body.data.orderId;
    createdOrderIds.push(subOrder2Id);

    const simKey2 = `evt_sandbox_sub2_${Date.now()}`;
    createdIdempotencyKeys.push(simKey2);
    const simRes2 = await request(app)
      .post('/api/v1/payments/sandbox/simulate')
      .set('Authorization', `Bearer ${studentFreeToken}`)
      .send({
        orderId: subOrder2Id,
        outcome: 'succeeded',
        idempotencyKey: simKey2,
      });
    expect(simRes2.status).toBe(200);
    expect(simRes2.body.data.orderStatus).toBe('PAID');

    // Replay same renewal idempotencyKey -> must NOT add another 30 days
    const simRes2Replay = await request(app)
      .post('/api/v1/payments/sandbox/simulate')
      .set('Authorization', `Bearer ${studentFreeToken}`)
      .send({
        orderId: subOrder2Id,
        outcome: 'succeeded',
        idempotencyKey: simKey2,
      });
    expect(simRes2Replay.status).toBe(200);
    expect(simRes2Replay.body.data.alreadyProcessed).toBe(true);

    const subMe2 = await request(app)
      .get('/api/v1/subscriptions/me')
      .set('Authorization', `Bearer ${studentFreeToken}`);
    const secondExpiresAtMs = new Date(subMe2.body.data.expiresAt).getTime();
    const addedDays = Math.round((secondExpiresAtMs - firstExpiresAtMs) / (24 * 60 * 60 * 1000));
    expect(addedDays).toBe(30);

    // 4. Cancel auto-renewal -> status = CANCELED, autoRenew = false, still PREMIUM until expiresAt
    const cancelRes = await request(app)
      .post('/api/v1/subscriptions/cancel')
      .set('Authorization', `Bearer ${studentFreeToken}`);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.status).toBe('CANCELED');
    expect(cancelRes.body.data.autoRenew).toBe(false);
    expect(cancelRes.body.data.effectiveTier).toBe('PREMIUM');

    const cancelAudit = await prisma.auditLog.findFirst({
      where: { userId: studentFreeId, action: 'SUBSCRIPTION_CANCELED' },
    });
    expect(cancelAudit).not.toBeNull();

    const premWhileCanceled = await request(app)
      .get('/api/v1/test/premium-only')
      .set('Authorization', `Bearer ${studentFreeToken}`);
    expect(premWhileCanceled.status).toBe(200);

    // 5. Backdate expiresAt to the past -> immediately downgraded to FREE, role & Enrollments intact
    await prisma.subscription.update({
      where: { userId: studentFreeId },
      data: { expiresAt: new Date(Date.now() - 24 * 60 * 60 * 1000) },
    });

    const [premExpired, subExpired, userExpired, enrollmentsAfter] = await Promise.all([
      request(app)
        .get('/api/v1/test/premium-only')
        .set('Authorization', `Bearer ${studentFreeToken}`),
      request(app)
        .get('/api/v1/subscriptions/me')
        .set('Authorization', `Bearer ${studentFreeToken}`),
      request(app)
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${studentFreeToken}`),
      request(app)
        .get('/api/v1/enrollments/me')
        .set('Authorization', `Bearer ${studentFreeToken}`),
    ]);

    expect(premExpired.status).toBe(403);
    expect(premExpired.body.error?.code).toBe('UPGRADE_REQUIRED');

    expect(subExpired.status).toBe(200);
    expect(subExpired.body.data.effectiveTier).toBe('FREE');
    expect(subExpired.body.data.status).toBe('EXPIRED');
    expect(subExpired.body.data.isExpired).toBe(true);
    expect(subExpired.body.data.autoRenew).toBe(false);

    expect(userExpired.status).toBe(200);
    expect(userExpired.body.data.plan).toBe('FREE');
    expect(userExpired.body.data.role).toBe('STUDENT');

    expect(enrollmentsAfter.status).toBe(200);
    expect(enrollmentsAfter.body.data.some((e: any) => e.courseId === testCourseId)).toBe(true);
  });
});
