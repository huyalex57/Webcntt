# KẾ HOẠCH TRIỂN KHAI (IMPLEMENTATION PLAN) — PHASE 2B
## Phân hệ Khoá học Trả phí, Tiến độ & Chứng nhận, Cổng Thanh toán & Vòng đời Gói Subscription (FREE / PREMIUM)

**Dự án:** DevStudy Hub (`d:\WPH\Webcntt`)  
**Tham chiếu thiết kế:** Workflow §1.2, §4, §5.3, §6.2, §7 & Business Flow §5.1, §7.2, §8  
**Nguyên tắc cốt lõi:** Ưu tiên thay đổi nhỏ nhất (Minimal Changes), tái sử dụng hạ tầng sẵn có (`requireAuth`, `optionalAuth`, `requireRole`, `requirePlan`, `validateBody`, `s3Client`, `prisma`, `redis`, `AuditLog`, `apiClient`), bảo mật phân quyền tại Backend, không viết code ứng dụng khi chưa chốt kế hoạch.

---

## 1. LÀM RÕ YÊU CẦU & TIÊU CHÍ NGHIỆM THU (REQUIREMENTS & ACCEPTANCE CRITERIA)

### 1.1. Làm rõ yêu cầu nghiệp vụ & kỹ thuật

1. **Độc lập giữa `User.role`, `Subscription.tier` và `Enrollment` (Workflow §1.2 & §5.3)**:
   - `User.role` (`STUDENT`, `LECTURER`, `MODERATOR`, `ADMIN`) quyết định nhóm chức năng nghiệp vụ. Nâng cấp hay hết hạn `PREMIUM` **tuyệt đối không thay đổi `User.role`**.
   - `LECTURER` (dù đang ở gói `FREE` hay `PREMIUM`) đều có quyền tạo và quản lý khoá học của mình. `STUDENT` (kể cả `PREMIUM`) không được tạo khoá học.
   - Quyền truy cập bài giảng trả phí trong một khoá học được quyết định bởi bản ghi `Enrollment` (hoặc chủ sở hữu khoá học / `MODERATOR` / `ADMIN`), không tự động mở khoá toàn bộ khoá trả phí chỉ vì có `PREMIUM`.

2. **Vòng đời Khoá học & Kiểm duyệt (`Course Lifecycle`)**:
   - Giảng viên tạo khoá học ở trạng thái `DRAFT` $\rightarrow$ Thêm chương (`Section`) và bài học (`Lesson`, hỗ trợ gắn video/tài liệu trên S3 qua Presigned URL và cờ học thử `isFreePreview`) $\rightarrow$ Gửi duyệt (`PENDING`).
   - `MODERATOR` hoặc `ADMIN` kiểm duyệt:
     - Duyệt $\rightarrow$ `PUBLISHED` + ghi `AuditLog` (`COURSE_APPROVE`).
     - Từ chối (kèm lý do bắt buộc) $\rightarrow$ `REJECTED` + ghi `AuditLog` (`COURSE_REJECT`).
   - Khách (`Guest`) và sinh viên chỉ nhìn thấy khoá học `PUBLISHED` trên danh mục công khai. Giảng viên thấy thêm các khoá `DRAFT` / `PENDING` / `REJECTED` của chính mình.

3. **Quyền học thử, Bảo vệ bài giảng (`requireEnrollment`) & Tiến độ / Chứng nhận 100%**:
   - Bài học có `isFreePreview = true`: Cho phép người dùng xem nội dung và lấy Presigned GET URL video/học liệu mà không cần `Enrollment`.
   - Bài học có `isFreePreview = false`: Middleware `requireEnrollment` kiểm tra người dùng đã có `Enrollment` của khoá học đó chưa (hoặc là giảng viên tác giả / `ADMIN` / `MODERATOR`). Nếu chưa, trả về `403 ENROLLMENT_REQUIRED`.
   - Khi học viên đánh dấu hoàn thành bài học (`LessonProgress`):
     - Hệ thống ghi nhận `LessonProgress` (`unique(userId, lessonId)`).
     - Tính lại chính xác `completedLessons`, `totalLessons`, `progress = Math.round((completed / total) * 100)` trên `Enrollment`.
     - Khi `progress === 100` và `course.certificate === true`: Tự động cấp `Certificate` (với mã định danh duy nhất `certificateCode`, ví dụ `CERT-2026-XXXXXX`) ngay trong cùng transaction, đảm bảo idempotent (không sinh chứng nhận thứ 2 nếu học viên gọi lại API).

4. **Cổng Thanh toán, Xác thực Webhook, Idempotency & Kích hoạt Quyền lợi**:
   - Hỗ trợ 2 loại đơn hàng (`OrderType`):
     - `COURSE_PURCHASE`: Mua lẻ khoá học (hỗ trợ áp mã giảm giá `Coupon` hợp lệ).
     - `SUBSCRIPTION_UPGRADE`: Mua/gia hạn gói `PREMIUM` (theo chu kỳ tháng 30 ngày hoặc năm 365 ngày).
   - **Chỉ tin cậy Webhook**: Việc tạo `Order` chỉ dừng ở trạng thái `PENDING`. Frontend redirect về trang kết quả chỉ thực hiện **polling** `GET /api/v1/orders/:id`.
   - **Xác thực chữ ký & Chống cộng 2 lần (`Idempotency`)**:
     - Endpoint `POST /api/v1/payments/webhook/:provider` kiểm tra chữ ký HMAC-SHA256 (`x-webhook-signature`) với `PAYMENT_WEBHOOK_SECRET`.
     - Kiểm tra `eventId` (hoặc `idempotencyKey`) trong bảng `WebhookEvent`. Nếu sự kiện đã được xử lý (`PROCESSED`) hoặc `Order.status === 'PAID'`, trả về `200 OK` ngay lập tức (Idempotent No-op).
     - Nếu hợp lệ và chưa xử lý: Thực thi `prisma.$transaction` để lưu `WebhookEvent`, chuyển `Payment` $\rightarrow$ `SUCCEEDED`, `Order` $\rightarrow$ `PAID`, tăng `Coupon.usedCount` (nếu có), tạo `Enrollment` (nếu mua khoá học) hoặc kích hoạt/gia hạn `Subscription` `PREMIUM` (nếu nâng cấp gói), và ghi `AuditLog`.

5. **Quản lý Hết hạn Gói Subscription**:
   - Khi `Subscription.expiresAt < now()` hoặc `status !== 'ACTIVE'`:
     - Trạng thái hiệu lực trả về cho FE (qua `/auth/me`, `/auth/refresh`, `/subscriptions/me`) và kiểm tra tại BE (`requirePlan`, `checkQuota`) tự động hạ về `FREE` ( đồng thời cập nhật懒/lazy `status = EXPIRED` trong DB).
     - Mọi `Enrollment` khoá học đã mua lẻ vẫn giữ nguyên hiệu lực vĩnh viễn.

---

### 1.2. Tiêu chí Nghiệm thu (Acceptance Criteria)

| Mã | Hạng mục | Tiêu chí nghiệm thu cụ thể |
|:---:|---|---|
| **AC-01** | **Schema & Migration** | Prisma migrate thành công toàn bộ 12 bảng mới (`Course`, `Section`, `Lesson`, `Enrollment`, `LessonProgress`, `CourseRating`, `Certificate`, `Order`, `OrderItem`, `Payment`, `Coupon`, `WebhookEvent`), seed sẵn dữ liệu khoá học mẫu, bài học và mã giảm giá. |
| **AC-02** | **Kiểm duyệt Khoá học** | `LECTURER` tạo khoá học (`DRAFT`), thêm chương/bài học, gửi duyệt (`PENDING`). `MODERATOR`/`ADMIN` duyệt (`PUBLISHED`) hoặc từ chối (`REJECTED` có lý do), tạo bản ghi trong `AuditLog`. |
| **AC-03** | **Gating Bài giảng (`requireEnrollment`)** | User chưa mua khoá học xem được bài có `isFreePreview = true`, nhưng gọi lấy nội dung/video bài trả phí (`isFreePreview = false`) bị chặn `403 ENROLLMENT_REQUIRED`. Sau khi có `Enrollment`, gọi lấy được Presigned URL bài giảng. |
| **AC-04** | **Tiến độ & Tự động cấp Chứng nhận** | Đánh dấu hoàn thành từng bài học cập nhật đúng `%` tiến độ trong PostgreSQL. Khi hoàn thành bài cuối cùng (đạt `100%`), bảng `Certificate` tự động có bản ghi mới và `Enrollment.certificateIssued = true`. |
| **AC-05** | **Webhook Bảo mật & Idempotency** | Webhook sai chữ ký HMAC bị từ chối `401 INVALID_WEBHOOK_SIGNATURE`. Webhook đúng chữ ký gửi 2 lần liên tiếp với cùng `eventId` chỉ kích hoạt `Enrollment` / cộng ngày `Subscription` đúng **1 lần duy nhất**. |
| **AC-06** | **Vòng đời Subscription độc lập Role** | Thanh toán gói `PREMIUM` thành công cập nhật `Subscription` (`tier = PREMIUM`, `status = ACTIVE`, `expiresAt = +30 ngày`), giữ nguyên `User.role`. Khi `expiresAt` quá hạn, quyền hiệu lực tự về `FREE`. |
| **AC-07** | **Kết nối Frontend E2E không dùng Mock/localStorage** | `CoursesPage`, `CourseDetailPage`, `MyCoursesPage`, `PricingPage`, `AdminPage` và luồng Checkout hoạt động 100% với PostgreSQL API thật; xoá bỏ hoàn toàn việc đọc/ghi `localStorage` cho `enrollments` và `upgradeToPremium` giả lập. |

---

## 2. THIẾT KẾ CSDL & PRISMA SCHEMA (`apps/api/prisma/schema.prisma`)

```mermaid
erDiagram
    USER ||--o{ COURSE : "instructs"
    USER ||--o{ ENROLLMENT : "enrolls"
    USER ||--o{ LESSON_PROGRESS : "tracks"
    USER ||--o{ CERTIFICATE : "earns"
    USER ||--o{ ORDER : "places"
    USER ||--o| SUBSCRIPTION : "holds"

    COURSE ||--o{ SECTION : "contains"
    SECTION ||--o{ LESSON : "contains"
    COURSE ||--o{ ENROLLMENT : "has"
    COURSE ||--o{ COURSE_RATING : "receives"
    COURSE ||--o{ CERTIFICATE : "awards"

    ORDER ||--o{ ORDER_ITEM : "includes"
    ORDER ||--o{ PAYMENT : "paid_by"
    COUPON ||--o{ ORDER : "discounts"
    PAYMENT ||--o{ WEBHOOK_EVENT : "logged_by"
```

###Các Enum & Model bổ sung vào `schema.prisma`:

- **Enums mới**:
  - `CourseStatus`: `DRAFT`, `PENDING`, `PUBLISHED`, `REJECTED`
  - `CourseLevel`: `BEGINNER`, `INTERMEDIATE`, `ADVANCED`
  - `OrderType`: `COURSE_PURCHASE`, `SUBSCRIPTION_UPGRADE`
  - `OrderStatus`: `PENDING`, `PAID`, `FAILED`, `CANCELED`, `REFUNDED`
  - `PaymentProvider`: `MOCK_GATEWAY`, `VNPAY`, `MOMO`, `STRIPE`
  - `PaymentStatus`: `PENDING`, `SUCCEEDED`, `FAILED`, `REFUNDED`
  - `DiscountType`: `PERCENTAGE`, `FIXED_AMOUNT`

- **Models Khoá học**:
  1. `Course`: `id`, `slug` (`@unique`), `title`, `description`, `category`, `price` (Int - VND), `originalPrice` (Int), `level` (`CourseLevel`), `status` (`CourseStatus`, default `DRAFT`), `rejectionReason`, `thumbnailUrl`, `hours` (Float), `labsCount` (Int), `certificate` (Boolean, default `true`), `rating` (Float), `ratingCount` (Int), `studentsCount` (Int), `tags` (`String[]`), `instructorId`, `instructorRole` (String), `reviewedById`, `reviewedAt`, `createdAt`, `updatedAt`.
  2. `Section`: `id`, `courseId`, `title`, `sortOrder` (Int), `createdAt`, `updatedAt`.
  3. `Lesson`: `id`, `sectionId`, `title`, `description`, `durationMin` (Int), `sortOrder` (Int), `isFreePreview` (Boolean, default `false`), `videoKey` (S3 fileKey), `videoUrl` (link ngoài nếu có), `attachmentKey` (tài liệu đính kèm bài học), `contentMd` (nội dung bài đọc/lab), `createdAt`, `updatedAt`.
  4. `Enrollment`: `id`, `userId`, `courseId`, `orderId`, `progress` (Int, 0..100), `completedLessons` (Int), `totalLessons` (Int), `certificateIssued` (Boolean), `enrolledAt`, `completedAt`. (`@@unique([userId, courseId])`).
  5. `LessonProgress`: `id`, `userId`, `courseId`, `lessonId`, `completedAt`. (`@@unique([userId, lessonId])`, `@@index([userId, courseId])`).
  6. `CourseRating`: `id`, `courseId`, `userId`, `rating` (Int 1..5), `comment`, `createdAt`, `updatedAt`. (`@@unique([courseId, userId])`).
  7. `Certificate`: `id`, `certificateCode` (`@unique`), `userId`, `courseId`, `recipientName`, `courseTitle`, `instructorName`, `issuedAt`. (`@@unique([userId, courseId])`).

- **Models Thanh toán & Giao dịch**:
  8. `Coupon`: `id`, `code` (`@unique`), `discountType` (`DiscountType`), `discountValue` (Int), `maxDiscountAmount` (Int?), `minOrderAmount` (Int, default 0), `maxUses` (Int?), `usedCount` (Int, default 0), `expiresAt` (DateTime?), `isActive` (Boolean, default `true`), `createdAt`.
  9. `Order`: `id`, `orderCode` (`@unique`, VD: `ORD-20261126-XXXX`), `userId`, `type` (`OrderType`), `status` (`OrderStatus`, default `PENDING`), `subtotalAmount` (Int), `discountAmount` (Int, default 0), `totalAmount` (Int), `couponId` (String?), `metadata` (Json? — lưu `planTier`, `durationDays` nếu là nâng cấp gói), `paidAt` (DateTime?), `expiresAt` (DateTime?), `createdAt`, `updatedAt`.
  10. `OrderItem`: `id`, `orderId`, `courseId` (String?), `planTier` (`PlanTier`?), `title` (String), `price` (Int), `quantity` (Int, default 1).
  11. `Payment`: `id`, `orderId`, `provider` (`PaymentProvider`), `providerTxId` (String?), `amount` (Int), `status` (`PaymentStatus`, default `PENDING`), `checkoutUrl` (String?), `rawResponse` (Json?), `paidAt` (DateTime?), `createdAt`, `updatedAt`.
  12. `WebhookEvent`: `id`, `eventId` (`@unique` — Idempotency Key), `provider` (`PaymentProvider`), `eventType` (String), `orderId` (String?), `payload` (Json), `signature` (String), `status` (String — `PROCESSED` / `FAILED`), `processedAt` (DateTime), `createdAt`.

---

## 3. DANH SÁCH FILE CẦN SỬA / TẠO MỚI & THỨ TỰ TASK

### 3.1. Bảng liệt kê toàn bộ file tác động (Ưu tiên thay đổi nhỏ nhất)

| STT | Đường dẫn File | Thao tác | Mô tả thay đổi |
|:---:|---|:---:|---|
| **0** | `apps/api/src/modules/admin/*`, `apps/api/src/services/s3.service.ts` | **Xoá file rác** | Dọn dẹp các file local thừa từ lần merge trước đang gây lỗi `tsc` để codebase sạch trước khi lên Phase 2B. |
| **1** | `packages/shared/src/schemas/courses.ts` | **Sửa** | Mở rộng Zod schema cho `Course`, `Section`, `Lesson`, `CreateCourseBodySchema`, `CreateSectionBodySchema`, `CreateLessonBodySchema`, `CourseReviewBodySchema`, `EnrollmentSchema`, `CertificateSchema`, giữ tương thích ngược với các field UI đang dùng (`free`, `done`, `students`, `lessonsCount`, `labs`). |
| **2** | `packages/shared/src/schemas/payments.ts` | **Tạo mới** | Định nghĩa Zod schema cho `CreateOrderBodySchema`, `ApplyCouponBodySchema`, `OrderSchema`, `PaymentWebhookPayloadSchema`, `SubscriptionDetailSchema`. |
| **3** | `packages/shared/src/index.ts` & `packages/shared/src/schemas/index.ts` | **Sửa** | Re-export `./schemas/payments`. |
| **4** | `apps/api/prisma/schema.prisma` | **Sửa** | Bổ sung 12 models và các enums của Khoá học & Thanh toán. |
| **5** | `apps/api/prisma/seed.ts` | **Sửa** | Seed 9 khoá học mẫu (tương ứng với dữ liệu mẫu hiện tại để UI không bị trống), kèm sections, lessons, 2 mã coupon (`SVCNTT50`, `DEVSTUDY100K`) và enrollment mẫu cho tài khoản student demo. |
| **6** | `apps/api/src/config/env.ts` & `apps/api/.env.example` | **Sửa** | Thêm `PAYMENT_WEBHOOK_SECRET` (mặc định dev key có độ dài $\ge 16$ ký tự). |
| **7** | `apps/api/src/middlewares/requireEnrollment.ts` | **Tạo mới** | Middleware kiểm tra quyền học bài giảng: cho qua nếu `lesson.isFreePreview === true`, hoặc user có `Enrollment`, hoặc user là `instructor` của khoá học, hoặc `MODERATOR`/`ADMIN`. |
| **8** | `apps/api/src/middlewares/requirePlan.ts` & `apps/api/src/modules/auth/auth.service.ts` | **Sửa** | Chuẩn hoá hàm kiểm tra hiệu lực `Subscription`: nếu `expiresAt < now()` thì tự động cập nhật `status = EXPIRED` và coi effective plan là `FREE`. Khi `/auth/refresh` hoặc `/users/me` được gọi, luôn lấy effective plan mới nhất từ bảng `Subscription`. |
| **9** | `apps/api/src/modules/courses/courses.service.ts` | **Tạo mới** | Logic CRUD khoá học, chương, bài học; presign upload/download video bài giảng qua `s3.ts`; gửi duyệt & kiểm duyệt (`approve`/`reject` + `AuditLog`); truy vấn chi tiết bài học; đánh dấu hoàn thành bài học (`LessonProgress`) & tự động cấp `Certificate` khi đạt 100%; đánh giá sao `CourseRating`. |
| **10** | `apps/api/src/modules/courses/courses.controller.ts` | **Tạo mới** | Express controllers điều phối request/response cho module Khoá học. |
| **11** | `apps/api/src/modules/courses/courses.routes.ts` | **Tạo mới** | Định nghĩa `coursesRouter` (`/api/v1/courses`) và `adminCoursesRouter` (`/api/v1/admin/courses`). |
| **12** | `apps/api/src/modules/payments/payments.service.ts` | **Tạo mới** | Kiểm tra mã `Coupon`; tạo `Order` (`COURSE_PURCHASE` hoặc `SUBSCRIPTION_UPGRADE`) + `Payment` + sinh `checkoutUrl`; xác thực chữ ký HMAC-SHA256 của Webhook; kiểm tra `WebhookEvent` idempotency; thực thi transaction chuyển `Order` $\rightarrow$ `PAID`, cấp `Enrollment` hoặc kích hoạt `Subscription` `PREMIUM`; quản lý thông tin gói & huỷ gia hạn. |
| **13** | `apps/api/src/modules/payments/payments.controller.ts` | **Tạo mới** | Express controllers cho Orders, Payments, Webhooks và Subscriptions. |
| **14** | `apps/api/src/modules/payments/payments.routes.ts` | **Tạo mới** | Định nghĩa `ordersRouter` (`/api/v1/orders`), `paymentsRouter` (`/api/v1/payments`), `subscriptionsRouter` (`/api/v1/subscriptions`). |
| **15** | `apps/api/src/index.ts` | **Sửa** | Mount `coursesRouter`, `adminCoursesRouter`, `ordersRouter`, `paymentsRouter`, `subscriptionsRouter`. |
| **16** | `apps/web/src/features/courses/api/queries.ts` | **Sửa** | Chuyển toàn bộ hooks (`useCourses`, `useCourse`, `useEnrollments`, `useMarkLessonDone`, `useLessonContent`, `useCertificate`, `useCreateCourse`, `useSubmitCourseForReview`, `useAdminCourses`, `useApproveCourse`, `useRejectCourse`, `useRateCourse`) sang gọi `apiClient` thật; xoá bỏ `loadJSON`/`saveJSON` localStorage. |
| **17** | `apps/web/src/features/courses/components/SyllabusAccordion.tsx` | **Sửa** | Cho phép bấm vào bài học để xem video/nội dung (nếu là bài học thử `free` hoặc đã enrolled), hiển thị trạng thái đã hoàn thành (`done`) và nút đánh dấu hoàn thành từng bài. |
| **18** | `apps/web/src/features/subscription/api/queries.ts` & `index.ts` | **Tạo mới** | Hooks cho Thanh toán & Gói dịch vụ: `useMySubscription`, `useMyOrders`, `useOrderDetail` (hỗ trợ polling `refetchInterval`), `useCreateOrder`, `useValidateCoupon`, `useSimulateWebhook` (dành cho môi trường Dev/Sandbox để kích hoạt webhook thật có chữ ký HMAC từ UI checkout), `useCancelSubscription`. |
| **19** | `apps/web/src/pages/CoursesPage.tsx` | **Sửa** | Kết nối tìm kiếm/lọc theo danh mục/sắp xếp với API thật; hiển thị nút "+ Tạo khoá học mới" nếu `user.role === 'LECTURER' || user.role === 'ADMIN'` kèm Modal tạo khoá học & quản lý bài giảng. |
| **20** | `apps/web/src/pages/CourseDetailPage.tsx` | **Sửa** | Kết nối luồng học thử bài free, trình xem bài giảng & đánh dấu hoàn thành bài học cụ thể, nhập mã Coupon khi mua lẻ, tạo Order `PENDING` và chuyển sang trang Checkout chờ Webhook xác nhận, xem Modal Chứng nhận khi đạt 100%, gửi đánh giá sao khoá học. |
| **21** | `apps/web/src/pages/MyCoursesPage.tsx` | **Sửa** | Lấy danh sách `Enrollment` thật từ API `/api/v1/courses/me/enrollments`, hiển thị tiến độ thực tế và mở Modal Chứng nhận chuẩn với mã `certificateCode` từ DB. |
| **22** | `apps/web/src/pages/PricingPage.tsx` | **Sửa** | Thay thế `upgradeToPremium()` giả lập bằng việc gọi `POST /api/v1/orders` (`type: 'SUBSCRIPTION_UPGRADE'`), chuyển tới giao diện Checkout/Polling trạng thái Webhook, hiển thị thời hạn gói `expiresAt` và lịch sử đơn hàng/gói hiện tại. |
| **23** | `apps/web/src/pages/AdminPage.tsx` | **Sửa** | Bổ sung khu vực "Hàng đợi duyệt khoá học (PENDING)" cho `MODERATOR`/`ADMIN` (Duyệt / Từ chối kèm lý do, tương tự duyệt tài liệu). |
| **24** | `apps/api/src/__tests__/courses-payments.test.ts` | **Tạo mới** | Bộ Integration Tests bằng Vitest + Supertest kiểm thử toàn bộ luồng Khoá học, Gating bài giảng, Tiến độ 100% cấp Chứng nhận, Webhook HMAC, Idempotency chống cộng 2 lần và Vòng đời Subscription. |

---

### 3.2. Thứ tự thực hiện Task (Execution Order)

```mermaid
flowchart LR
    T1[Task 1: Dọn workspace & Shared Zod Schemas] --> T2[Task 2: Prisma Schema, Migration & Seed]
    T2 --> T3[Task 3: Backend API Khoá học, Tiến độ & Chứng nhận]
    T3 --> T4[Task 4: Backend API Order, Webhook HMAC/Idempotency & Subscription]
    T4 --> T5[Task 5: Frontend Khoá học, Giảng viên & Kiểm duyệt]
    T5 --> T6[Task 6: Frontend Checkout Polling, Pricing & Quản lý Gói]
    T6 --> T7[Task 7: Chạy Build, Integration Tests & Nghiệm thu]
```

1. **Task 1 — Dọn dẹp file xung đột cũ & Cập nhật `@devstudy/shared`**:
   - Xoá các file thừa không còn dùng từ lần merge trước (`apps/api/src/modules/admin/*`, `apps/api/src/services/s3.service.ts`), cập nhật test cũ ở `apps/web`, cài đặt đầy đủ dependencies và build `@devstudy/shared`.
   - Viết schema Zod cho Khoá học (`courses.ts`) và Thanh toán/Subscription (`payments.ts`).
2. **Task 2 — Cập nhật Prisma Schema, Migration & Seed Data**:
   - Thêm models vào `apps/api/prisma/schema.prisma`, chạy migration và `prisma generate`.
   - Cập nhật `seed.ts` để nạp 9 khoá học mẫu kèm chương/bài học, coupon và enrollment mẫu.
3. **Task 3 — Xây dựng Backend Module Khoá học (`/api/v1/courses` & `/api/v1/admin/courses`)**:
   - Middleware `requireEnrollment`.
   - Service/Controller/Routes cho danh sách khoá học, chi tiết khoá học, tạo/sửa khoá học & bài học (Lecturer), gửi duyệt & kiểm duyệt (Moderator/Admin + `AuditLog`), lấy nội dung/presigned URL bài học, cập nhật tiến độ `LessonProgress` & tự động phát hành `Certificate` ở mốc 100%.
4. **Task 4 — Xây dựng Backend Module Thanh toán & Subscription (`/api/v1/orders`, `/api/v1/payments`, `/api/v1/subscriptions`)**:
   - API áp mã giảm giá `Coupon`, tạo `Order` (`PENDING`) & khởi tạo phiên thanh toán.
   - API Webhook `POST /api/v1/payments/webhook/:provider` với xác thực chữ ký HMAC-SHA256 + kiểm tra bảng `WebhookEvent` (Idempotency Key).
   - Logic kích hoạt `Enrollment` hoặc nâng cấp/gia hạn `Subscription` (`PREMIUM`) và tự động hạ về `FREE` khi quá hạn `expiresAt` độc lập với `User.role`.
5. **Task 5 — Tích hợp Frontend Phân hệ Khoá học (`apps/web`)**:
   - Cập nhật `features/courses/api/queries.ts`, `CoursesPage.tsx`, `CourseDetailPage.tsx`, `MyCoursesPage.tsx`, `SyllabusAccordion.tsx`, `AdminPage.tsx`.
6. **Task 6 — Tích hợp Frontend Thanh toán, Checkout Polling & Subscription**:
   - Xây dựng `features/subscription/api/queries.ts`, cập nhật `PricingPage.tsx` và giao diện Checkout/Polling trạng thái đơn hàng + lịch sử giao dịch + tự động làm mới token (`/auth/refresh`) ngay khi webhook xác nhận nâng cấp `PREMIUM`.
7. **Task 7 — Kiểm thử tự động & Nghiệm thu**:
   - Viết và chạy `apps/api/src/__tests__/courses-payments.test.ts`, chạy toàn bộ `npm test` và `npm run build` trên cả 3 workspaces.

---

### 3.3. Các trường hợp biên (Edge Cases) & Cách xử lý

| STT | Edge Case | Cách xử lý trong thiết kế |
|:---:|---|---|
| **1** | **Webhook gửi trùng nhiều lần (Duplicate Webhook Delivery)** | Cổng thanh toán retry gửi cùng 1 `eventId` 3-5 lần: Bảng `WebhookEvent` có ràng buộc `@unique` trên `eventId`. Trước khi xử lý hoặc khi bắt lỗi unique constraint `P2002`, hệ thống trả ngay `200 OK { alreadyProcessed: true }`, tuyệt đối không tạo 2 `Enrollment` hay cộng 2 lần 30 ngày `PREMIUM`. |
| **2** | **Học viên bấm "Hoàn thành bài học" nhiều lần liên tiếp hoặc gọi song song** | Bảng `LessonProgress` đặt `@@unique([userId, lessonId])` và dùng `upsert`. Tiến độ `completedLessons` được đếm bằng ` tx.lessonProgress.count({ where: { userId, courseId } })` thực tế trong DB thay vì `completedLessons + 1` cộng dồn mù quáng, nên bấm 10 lần trên cùng 1 bài cũng chỉ tính là 1 bài. |
| **3** | **Khoá học có 0 bài học hoặc Giảng viên thêm bài học mới sau khi học viên đã đạt 100%** | Nếu `totalLessons === 0`, `progress = 0` và không cấp chứng nhận (tránh lỗi chia cho 0 `NaN`). Nếu chứng nhận đã được cấp (`certificateIssued === true`), bảng `Certificate` có `@@unique([userId, courseId])` và dùng `upsert`, giữ nguyên chứng nhận đã cấp. |
| **4** | **Mua khoá học đã sở hữu hoặc tạo nhiều Order `PENDING` cho cùng 1 khoá** | Khi gọi `POST /api/v1/orders` mua khoá học: Nếu user đã có `Enrollment` cho `courseId` đó, chặn ngay với lỗi `409 ALREADY_ENROLLED`. Nếu đã có một `Order` `PENDING` chưa hết hạn cho cùng khoá học và cùng mức giá, tái sử dụng hoặc huỷ đơn `PENDING` cũ để tránh rác đơn hàng. |
| **5** | **Gia hạn Premium khi gói Premium hiện tại vẫn còn hạn** | Khi webhook xác nhận thanh toán gói `PREMIUM` (30 ngày): Nếu `sub.status === 'ACTIVE'` và `sub.expiresAt > now()`, ngày hết hạn mới được tính là `sub.expiresAt + 30 ngày` (cộng nối tiếp thời gian còn lại), thay vì ghi đè `now() + 30 ngày` làm mất ngày cũ của người dùng. |
| **6** | **JWT Access Token còn hạn 15 phút nhưng người dùng vừa nâng cấp Premium (hoặc vừa hết hạn Premium)** | Vì JWT chứa claim `plan`, ngay khi FE polling thấy `Order.status === 'PAID'` cho đơn `SUBSCRIPTION_UPGRADE`, FE tự động gọi `POST /api/v1/auth/refresh` (đã đọc `Subscription` mới nhất từ DB) để nhận Access Token mới mang `plan: 'PREMIUM'` ngay lập tức mà không cần đăng xuất. Ở chiều ngược lại, middleware `requirePlan` luôn truy vấn bảng `Subscription` trong DB để chống dùng JWT cũ khi gói đã hết hạn. |
| **7** | **Khoá học có giá `0đ` (Khoá học miễn phí) hoặc Coupon giảm 100% (`totalAmount === 0`)** | Nếu `totalAmount === 0`, đơn hàng được chuyển thẳng sang `PAID` và tạo `Enrollment` ngay trong transaction tạo đơn mà không cần đẩy qua cổng thanh toán bên ngoài. |

---

## 4. CHIẾN LƯỢC KIỂM THỬ (TESTING) & PHÂN TÍCH RỦI RO (RISKS)

### 4.1. Kế hoạch Kiểm thử (Verification & Testing Plan)

1. **Integration Tests với Vitest + Supertest (`apps/api/src/__tests__/courses-payments.test.ts`)**:
   - **Test 1 (Course Lifecycle & Moderation)**: `LECTURER` tạo khoá học `DRAFT` $\rightarrow$ thêm Section & 2 Lesson (1 bài `isFreePreview: true`, 1 bài `isFreePreview: false`) $\rightarrow$ gửi duyệt `PENDING` $\rightarrow$ `MODERATOR` duyệt `PUBLISHED` $\rightarrow$ kiểm tra `AuditLog` có bản ghi `COURSE_APPROVE`.
   - **Test 2 (Lesson Access Gating)**: `STUDENT` chưa mua khoá học gọi xem bài 1 (`isFreePreview: true`) $\rightarrow$ `200 OK`; gọi xem bài 2 (`isFreePreview: false`) $\rightarrow$ `403 ENROLLMENT_REQUIRED`.
   - **Test 3 (Course Purchase Order & Webhook Signature Verification)**:
     - `STUDENT` tạo Order mua khoá học (có áp mã `Coupon`) $\rightarrow$ nhận `Order` trạng thái `PENDING`, kiểm tra chưa có `Enrollment`.
     - Gọi `POST /api/v1/payments/webhook/mock` với chữ ký HMAC sai $\rightarrow$ bị từ chối `401`.
     - Gọi `POST /api/v1/payments/webhook/mock` với chữ ký HMAC-SHA256 hợp lệ $\rightarrow$ `200 OK`, `Order` chuyển sang `PAID`, `Enrollment` được tạo.
   - **Test 4 (Webhook Idempotency)**: Gửi lại chính xác payload và `eventId` của Test 3 lần thứ 2 $\rightarrow$ trả về `200 OK`, kiểm tra `Course.studentsCount` và `Coupon.usedCount` không bị cộng đôi.
   - **Test 5 (Progress & Auto-Certificate 100%)**:
     - `STUDENT` đã có `Enrollment` đánh dấu hoàn thành bài 1 $\rightarrow$ `progress = 50%`, `certificateIssued = false`.
     - Đánh dấu hoàn thành tiếp bài 1 lần nữa (idempotent) $\rightarrow$ vẫn `50%`.
     - Đánh dấu hoàn thành bài 2 $\rightarrow$ `progress = 100%`, `certificateIssued = true`, truy vấn `GET /api/v1/courses/:id/certificate` trả về mã chứng nhận hợp lệ.
   - **Test 6 (Subscription Upgrade & Expiry Independence from Role)**:
     - `STUDENT` tạo Order nâng cấp `PREMIUM` $\rightarrow$ Webhook xác nhận $\rightarrow$ `Subscription.tier = PREMIUM`, `User.role` vẫn là `STUDENT` (thử gọi `POST /api/v1/courses` vẫn bị chặn `403 FORBIDDEN_ROLE`).
     - Giả lập `Subscription.expiresAt` lùi về quá khứ $\rightarrow$ gọi endpoint yêu cầu `requirePlan(PREMIUM)` bị chặn `403 UPGRADE_REQUIRED` và `/users/me` trả về `plan: 'FREE'`.

2. **Kiểm tra Build & Type-check toàn Monorepo**:
   - Chạy `npm run build` (`@devstudy/shared` $\rightarrow$ `@devstudy/api` $\rightarrow$ `@devstudy/web`) đảm bảo 0 lỗi TypeScript.
   - Chạy `npm test` đảm bảo toàn bộ test của cả Phase 0, Phase 1 và Phase 2B đều PASS.

---

### 4.2. Rủi ro Kỹ thuật & Biện pháp Giảm thiểu

| Rủi ro | Mức độ | Biện pháp Giảm thiểu |
|---|:---:|---|
| **Giả mạo Webhook thanh toán để kích hoạt chùa khoá học / gói Premium** | **Cao** | Bắt buộc ký và đối chiếu chữ ký `crypto.createHmac('sha256', env.PAYMENT_WEBHOOK_SECRET)` bằng `crypto.timingSafeEqual` trên payload trước khi xử lý bất kỳ logic đơn hàng nào. |
| **Race condition khi 2 tiến trình Webhook cùng xử lý 1 Order tại cùng thời điểm** | **Cao** | Kết hợp ràng buộc `@unique` trên `WebhookEvent.eventId` và điều kiện cập nhật nguyên tử `updateMany({ where: { id: orderId, status: 'PENDING' } })` bên trong `prisma.$transaction`. Nếu `count === 0` thì rollback/bỏ qua. |
| **Lệch quyền `plan` giữa JWT trong bộ nhớ và bảng `Subscription` trong DB** | **Trung bình** | 1) Khi `/auth/refresh` hoặc `/users/me` chạy, luôn tính `effectivePlan` từ bảng `Subscription` (kiểm tra cả `expiresAt > now()`).<br/>2) FE tự động gọi `/auth/refresh` ngay khi Checkout polling nhận trạng thái `PAID`. |
| **Lộ link video bài giảng trả phí trên S3** | **Trung bình** | Không lưu hay trả public URL cố định cho bài giảng trả phí; chỉ khi vượt qua `requireEnrollment` mới ký `GetObjectCommand` Presigned URL có thời hạn ngắn (15 phút). |
| **Codebase hiện tại đang dở trạng thái Git Merge (như đã báo cáo)** | **Cao** | Trước khi thêm code Phase 2B (ở Task 1), dọn sạch 4 file thừa từ local commit cũ và chạy `prisma generate` để đưa workspace về trạng thái compile sạch 100%. |

---

## 5. CÁC QUYẾT ĐỊNH QUAN TRỌNG CẦN BẠN XÁC NHẬN

Để đảm bảo bản triển khai khớp đúng ý bạn nhất mà không phải sửa đi sửa lại, bạn vui lòng xác nhận giúp tôi 3 điểm sau:

1. **Cơ chế Cổng thanh toán & Kích hoạt Webhook trên Giao diện (Dev/Demo E2E)**:
   - *Đề xuất*: Xây dựng cổng thanh toán nội bộ chuẩn (`provider: 'MOCK_GATEWAY'` / tương thích cấu trúc VNPay/Stripe) trả về trang/modal Checkout kèm mã QR/thông tin đơn hàng. Tại màn hình Checkout này:
     - Frontend sẽ tự động **polling** `GET /api/v1/orders/:id` mỗi 2 giây để chờ Webhook.
     - Có nút **"Xác nhận đã thanh toán (Kích hoạt Signed Webhook)"** để khi bạn test trên trình duyệt, hệ thống sẽ ký HMAC-SHA256 hợp lệ và bắn thẳng vào `POST /api/v1/payments/webhook/mock`, giúp bạn kiểm thử trọn vẹn luồng `Order PENDING` $\rightarrow$ `Signed Webhook` $\rightarrow$ `Order PAID` $\rightarrow$ `Polling nhận kết quả` $\rightarrow$ `Mở khoá Enrollment / Premium` ngay trên UI mà không cần dùng Postman hay ngrok bên ngoài.
   - Bạn có đồng ý với phương án này không?

2. **Quyền lợi của gói `PREMIUM` đối với Khoá học trả phí**:
   - Trong Workflow §1.2 và §5.3 có ghi: *"Quyền học một khoá trả phí được quyết định bởi `Enrollment` (mua lẻ hoặc quyền lợi gói nếu sản phẩm quy định)"*.
   - *Đề xuất*: Giữ tách biệt rõ ràng: **Gói `PREMIUM` (99.000đ/tháng)** mở khoá không giới hạn AI, tăng tài nguyên Code Playground và mở quyền tạo bài thi cho Giảng viên; còn **Khoá học trả phí** sẽ cần **Mua lẻ từng khoá (hoặc áp Coupon)** để tạo `Enrollment`.
   - Hay bạn muốn tài khoản đang có `PREMIUM` được bấm "Ghi danh miễn phí theo đặc quyền Premium" vào bất kỳ khoá học nào?

3. **Xử lý trạng thái Git Merge đang dang dở của Repository**:
   - Như trong báo cáo codebase vừa rồi, repo `d:\WPH\Webcntt` đang có merge chưa hoàn tất từ Phase 1 (còn 4 file thừa ở `apps/api/src/modules/admin/*` và `s3.service.ts` làm vướng lỗi build).
   - Khi bạn duyệt kế hoạch này để bắt đầu code, bạn có muốn tôi dọn luôn 4 file thừa đó và chạy `prisma generate` ở bước đầu tiên để toàn bộ monorepo build sạch sẽ không?
