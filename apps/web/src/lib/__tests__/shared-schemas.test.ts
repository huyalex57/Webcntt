import { describe, expect, it } from 'vitest';
import {
  CertificateSchema,
  CouponValidateSchema,
  CourseRatingBodySchema,
  CourseStatusSchema,
  CreateCourseBodySchema,
  CreateLessonBodySchema,
  CreateOrderBodySchema,
  CreateSectionBodySchema,
  OrderSchema,
  PaymentWebhookSchema,
  SubscriptionInfoSchema,
} from '@devstudy/shared';

describe('Shared Courses & Payments Zod Schemas (Epic #53)', () => {
  it('validates CourseStatusSchema and Course/Section/Lesson authoring schemas', () => {
    expect(CourseStatusSchema.parse('DRAFT')).toBe('DRAFT');
    expect(CourseStatusSchema.parse('PENDING')).toBe('PENDING');
    expect(CourseStatusSchema.parse('PUBLISHED')).toBe('PUBLISHED');
    expect(CourseStatusSchema.parse('REJECTED')).toBe('REJECTED');
    expect(CourseStatusSchema.safeParse('ARCHIVED').success).toBe(false);

    const validCourse = CreateCourseBodySchema.safeParse({
      title: 'Kiến trúc Microservices với Go & Kafka',
      description: 'Khoá học chuyên sâu về thiết kế hệ thống phân tán, gRPC và Kubernetes.',
      category: 'Backend & Microservices',
      price: 299000,
      originalPrice: 599000,
      level: 'ADVANCED',
    });
    expect(validCourse.success).toBe(true);

    const negativePriceCourse = CreateCourseBodySchema.safeParse({
      title: 'Khoá học giá âm không hợp lệ',
      description: 'Mô tả đủ hai mươi ký tự để kiểm tra validate giá âm.',
      category: 'Backend & Microservices',
      price: -1000,
    });
    expect(negativePriceCourse.success).toBe(false);

    expect(CreateSectionBodySchema.safeParse({ title: 'Chương 1: Nền tảng' }).success).toBe(true);
    expect(CreateSectionBodySchema.safeParse({ title: 'AB' }).success).toBe(false);

    expect(
      CreateLessonBodySchema.safeParse({
        title: 'Bài 1: Giới thiệu tổng quan',
        durationMin: 20,
        isFreePreview: true,
        videoKey: 'courses/c1/video-1.mp4',
      }).success
    ).toBe(true);
    expect(
      CreateLessonBodySchema.safeParse({
        title: 'Bài 1: Thời lượng sai',
        durationMin: 0,
      }).success
    ).toBe(false);
  });

  it('validates CourseRatingBodySchema and CertificateSchema', () => {
    expect(CourseRatingBodySchema.safeParse({ rating: 5, comment: 'Rất hữu ích!' }).success).toBe(
      true
    );
    expect(CourseRatingBodySchema.safeParse({ rating: 0 }).success).toBe(false);
    expect(CourseRatingBodySchema.safeParse({ rating: 6 }).success).toBe(false);

    const validCert = CertificateSchema.safeParse({
      id: 'cert-1',
      code: 'CERT-2026-CSDL-HUYND',
      userId: 'u-1',
      courseId: 'c7',
      recipientName: 'Nguyễn Đức Huy',
      courseTitle: 'Cơ sở dữ liệu quan hệ & SQL từ cơ bản đến tối ưu',
      instructorName: 'TS. Nguyễn Văn An',
      issuedAt: '2026-11-28T00:00:00.000Z',
    });
    expect(validCert.success).toBe(true);
  });

  it('validates CreateOrderBodySchema, CouponValidateSchema, OrderSchema, PaymentWebhookSchema & SubscriptionInfoSchema', () => {
    // Course order requires courseId
    expect(
      CreateOrderBodySchema.safeParse({
        itemType: 'COURSE',
        courseId: 'c1',
        couponCode: 'DEVSTUDY20',
      }).success
    ).toBe(true);
    expect(CreateOrderBodySchema.safeParse({ itemType: 'COURSE' }).success).toBe(false);

    // Subscription order works without courseId
    expect(
      CreateOrderBodySchema.safeParse({
        itemType: 'SUBSCRIPTION',
        billingCycle: 'YEARLY',
        provider: 'VNPAY',
      }).success
    ).toBe(true);

    // Mismatched itemType & type rejected
    expect(
      CreateOrderBodySchema.safeParse({
        itemType: 'COURSE',
        type: 'SUBSCRIPTION_UPGRADE',
        courseId: 'c1',
      }).success
    ).toBe(false);

    expect(
      CouponValidateSchema.safeParse({
        code: 'DEVSTUDY20',
        itemType: 'COURSE',
        courseId: 'c1',
      }).success
    ).toBe(true);
    expect(
      CouponValidateSchema.safeParse({
        code: 'DEVSTUDY20',
        itemType: 'COURSE',
      }).success
    ).toBe(false);

    expect(
      PaymentWebhookSchema.safeParse({
        idempotencyKey: 'evt_vnpay_123456',
        eventType: 'payment.succeeded',
        orderId: 'ord-1',
        amount: 392000,
      }).success
    ).toBe(true);
    expect(
      PaymentWebhookSchema.safeParse({
        idempotencyKey: 'x',
        orderId: 'ord-1',
        amount: -1,
      }).success
    ).toBe(false);

    expect(
      OrderSchema.safeParse({
        id: 'ord-1',
        orderId: 'ord-1',
        orderCode: 'ORD-20261128-ABC123',
        userId: 'u-1',
        type: 'COURSE_PURCHASE',
        status: 'PENDING',
        totalAmount: 490000,
        discountAmount: 98000,
        finalAmount: 392000,
        provider: 'VNPAY',
        couponCode: 'DEVSTUDY20',
        checkoutUrl: 'http://localhost:5173/checkout/ord-1',
        items: [
          {
            id: 'item-1',
            itemType: 'COURSE',
            courseId: 'c1',
            title: 'Fullstack Web',
            price: 490000,
            quantity: 1,
          },
        ],
        createdAt: '2026-11-28T00:00:00.000Z',
      }).success
    ).toBe(true);

    expect(
      SubscriptionInfoSchema.safeParse({
        tier: 'PREMIUM',
        effectiveTier: 'PREMIUM',
        status: 'ACTIVE',
        autoRenew: true,
        startedAt: '2026-11-01T00:00:00.000Z',
        expiresAt: '2026-12-01T00:00:00.000Z',
        isExpired: false,
        daysRemaining: 3,
      }).success
    ).toBe(true);
  });
});
