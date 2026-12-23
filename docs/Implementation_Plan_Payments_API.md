# KẾ HOẠCH TRIỂN KHAI (IMPLEMENTATION PLAN)
## Backend API Đơn hàng, Thanh toán qua Signed Idempotent Webhook & Vòng đời Gói Subscription (FREE ↔ PREMIUM) — Epic #53

**Dự án:** DevStudy Hub (`d:\WPH\Webcntt`)  
**Tham chiếu:** Workflow §1.2, §4, §5.3, §7 & Business Flow §7.2, §8, §9  
**Nguyên tắc triển khai:** Ưu tiên thay đổi nhỏ nhất (Minimal Changes — tận dụng tối đa `payments.service.ts`, `utils/subscription.ts` và `packages/shared/src/schemas/payments.ts` đã có sẵn), không viết/chỉnh sửa mã nguồn ứng dụng khi chưa duyệt kế hoạch.

---

## 1. LÀM RÕ YÊU CẦU & TIÊU CHÍ NGHIỆM THU (ACCEPTANCE CRITERIA)

| Mã | Tiêu chí Nghiệm thu | Cơ chế Kỹ thuật Đảm bảo |
|:---:|---|---|
| **AC-01** | Redirect ở FE không tự kích hoạt `PREMIUM` hay `Enrollment`; chỉ Webhook có chữ ký hợp lệ mới chuyển `Order` $\rightarrow$ `PAID` và cấp quyền | `POST /api/v1/orders` chỉ khởi tạo bản ghi `Order` (`status = 'PENDING'`) + `checkoutUrl`. Không có endpoint client-side nào cho phép tự đánh dấu `PAID`. Chỉ `POST /api/v1/payments/webhook/:provider` sau khi xác thực HMAC-SHA256 (`PAYMENT_WEBHOOK_SECRET`) bằng `crypto.timingSafeEqual` trên raw payload mới thực thi cấp quyền. |
| **AC-02** | Gửi cùng một Webhook lặp lại nhiều lần không lỗi `500`, không tạo trùng `Enrollment`, không cộng dồn sai `expiresAt` | Kết hợp 3 lớp chống lặp (Idempotency):<br/>1) Kiểm tra nhanh `WebhookEvent.idempotencyKey` (`@unique`) trước khi mở transaction.<br/>2) Ghi `WebhookEvent` đầu tiên trong `prisma.$transaction` và bắt lỗi race `P2002` trên `idempotencyKey` trả `200 OK { alreadyProcessed: true }`.<br/>3) Chuyển trạng thái nguyên tử `tx.order.updateMany({ where: { id: orderId, status: 'PENDING' } })`; nếu `count === 0` thì dừng ngay. |
| **AC-03** | Nâng cấp hoặc hết hạn `PREMIUM` không làm thay đổi `User.role` và không thu hồi các `Enrollment` đã mua lẻ | Bảng `Subscription` hoàn toàn độc lập với `User.role` và bảng `Enrollment`. Khi `Subscription.expiresAt < now()`, hàm `resolveEffectiveSubscription` tự động chuyển `status = 'EXPIRED'` và trả `effectiveTier = 'FREE'` trong `requireAuth`, `requirePlan`, `auth.service.ts` mà không chạm vào `users.role` hay `enrollments`. |
| **AC-04** | Toàn bộ giao dịch thanh toán & thay đổi subscription lưu vết `AuditLog` để đối soát | Ghi `AuditLog` trong cùng `$transaction` cho các sự kiện: `PAYMENT_WEBHOOK_SUCCEEDED`, `PAYMENT_WEBHOOK_FAILED`, `ORDER_FREE_FULFILLED` (nếu có), `SUBSCRIPTION_CANCELED`. |

---

## 2. KIẾN TRÚC LUỒNG XỬ LÝ THANH TOÁN & VÒNG ĐỜI SUBSCRIPTION

```mermaid
sequenceDiagram
    autonumber
    actor User as Học viên / Giảng viên
    participant FE as Frontend SPA
    participant API as Express API (/api/v1)
    participant GW as Payment Gateway / Sandbox
    participant DB as PostgreSQL (Prisma)

    User->>FE: Chọn Mua khoá học (COURSE) hoặc Nâng cấp gói (SUBSCRIPTION)
    opt Áp mã giảm giá
        FE->>API: POST /orders/validate-coupon { code, itemType, ... }
        API-->>FE: { discountAmount, finalAmount }
    end
    FE->>API: POST /orders { itemType, courseId / billingCycle, couponCode, provider }
    API->>DB: Kiểm tra chưa Enrolled -> Tạo Order (PENDING) + OrderItem
    API-->>FE: { orderId, orderCode, finalAmount, status: 'PENDING', checkoutUrl }

    FE->>GW: Chuyển tới cổng thanh toán / Sandbox Checkout
    GW->>API: POST /payments/webhook/:provider (Header: x-webhook-signature + raw JSON)
    API->>API: Xác thực HMAC-SHA256 (timingSafeEqual) & timestamp
    alt Chữ ký sai / hết hạn
        API-->>GW: 401 INVALID_WEBHOOK_SIGNATURE
    else Chữ ký hợp lệ
        API->>DB: Kiểm tra WebhookEvent.idempotencyKey
        alt Đã xử lý trước đó (Retry)
            API-->>GW: 200 OK { alreadyProcessed: true }
        else Sự kiện mới
            API->>DB: Transaction: Ghi WebhookEvent -> Order PAID -> Tạo/Cập nhật Payment -> Tăng Coupon.usedCount -> Tạo Enrollment HOẶC cộng hạn Subscription PREMIUM -> Ghi AuditLog
            API-->>GW: 200 OK { processed: true, orderStatus: 'PAID' }
        end
    end

    FE->>API: Polling GET /orders/:id & GET /subscriptions/me
    API-->>FE: status = 'PAID', effectiveTier = 'PREMIUM' (giữ nguyên User.role)
```

---

## 3. THIẾT KẾ CHI TIẾT CÁC ENDPOINTS & ĐỒNG BỘ HỆ THỐNG

### 3.1. Cập nhật nhỏ trên `@devstudy/shared` (`packages/shared/src/schemas/payments.ts`)
Để khớp 100% với payload đặc tả (`itemType: 'COURSE' | 'SUBSCRIPTION'`) đồng thời giữ tương thích ngược với code đã viết:
- `CreateOrderBodySchema` & `CouponValidateSchema`: Hỗ trợ truyền trực tiếp `itemType: z.enum(['COURSE', 'SUBSCRIPTION'])` (hoặc `type: 'COURSE_PURCHASE' | 'SUBSCRIPTION_UPGRADE'`), validate bắt buộc có `courseId` khi mua khoá học và `billingCycle` (`'MONTHLY' | 'YEARLY'`, mặc định `'MONTHLY'`) khi mua gói `PREMIUM`.
- `SandboxSimulateBodySchema`: `{ orderId: z.string().min(1), outcome: z.enum(['succeeded', 'failed']).default('succeeded'), idempotencyKey: z.string().optional() }`.
- `OrderSchema`: Bổ sung trường `orderId` (alias đồng bộ của `id`) và `checkoutUrl` ở cấp ngoài cùng bên cạnh `payment` để client đọc trực tiếp `{ orderId, finalAmount, status, checkoutUrl }`.
- `SubscriptionInfoSchema`: Bổ sung `autoRenew: z.boolean()` (`status === 'ACTIVE' && effectiveTier === 'PREMIUM'`).

---

### 3.2. Danh sách REST Endpoints triển khai

#### A. Nhóm Đơn hàng (`/api/v1/orders` — toàn bộ gắn `requireAuth`)

| Method | Endpoint | Xử lý chi tiết |
|:---:|---|---|
| `POST` | `/api/v1/orders/validate-coupon` | Kiểm tra mã `Coupon` (`isActive`, `expiresAt`, `usedCount < maxUses`, `minOrderAmount`) và tính toán `totalAmount`, `discountAmount`, `finalAmount` phía server. |
| `POST` | `/api/v1/orders` | • **`itemType: 'COURSE'`**: Kiểm tra khoá học tồn tại & `PUBLISHED`, chặn giảng viên tự mua khoá của mình (`400 CANNOT_BUY_OWN_COURSE`), chặn nếu đã có `Enrollment` (`409 ALREADY_ENROLLED`).<br/>• **`itemType: 'SUBSCRIPTION'`**: Tính giá theo chu kỳ `MONTHLY` (`99.000đ` / `30 ngày`) hoặc `YEARLY` (`990.000đ` / `365 ngày`).<br/>• Huỷ các đơn `PENDING` trùng cũ chưa thanh toán của cùng user & đối tượng.<br/>• Tạo `Order` (`status: 'PENDING'`, `expiresAt: +30 phút`) + `OrderItem`, sinh `checkoutUrl` theo `provider` (`VNPAY` / `MOMO` / `STRIPE` / `MOCK_GATEWAY`). Trả `201` kèm `{ orderId, orderCode, finalAmount, status, checkoutUrl, ... }`. |
| `GET` | `/api/v1/orders/me` *(kèm alias `GET /api/v1/orders`)* | Tự động đóng các đơn `PENDING` đã quá hạn `expiresAt`, trả lịch sử đơn hàng của chính `req.user.userId`. |
| `GET` | `/api/v1/orders/:id` | Chống IDOR: chỉ chủ đơn (`order.userId === req.user.userId`) hoặc `ADMIN` mới được xem (`403 FORBIDDEN` nếu xem đơn người khác). |

---

#### B. Nhóm Thanh toán & Webhook (`/api/v1/payments`)

| Method | Endpoint | Middleware | Xử lý chi tiết |
|:---:|---|---|---|
| `POST` | `/api/v1/payments/webhook/:provider` | Public + Raw Body HMAC Check | 1) Đọc `req.rawBody` (lưu từ `express.json({ verify })`) và header `x-webhook-signature` (hoặc `x-signature`). Kiểm tra HMAC-SHA256 với `env.PAYMENT_WEBHOOK_SECRET` **trước tiên**; nếu thiếu hoặc sai trả `401 INVALID_WEBHOOK_SIGNATURE`.<br/>2) Validate payload bằng `PaymentWebhookSchema` và kiểm tra độ lệch `timestamp` ($\le 300\text{s}$ nếu có).<br/>3) Kiểm tra `WebhookEvent.idempotencyKey`: nếu đã tồn tại $\rightarrow$ trả ngay `200 OK { processed: false, alreadyProcessed: true }`.<br/>4) Trong 1 `prisma.$transaction`:<br/>   • Tạo `WebhookEvent` (`idempotencyKey`).<br/>   • Kiểm tra `order.provider === provider` & `amount === order.finalAmount`.<br/>   • Nếu `payment.succeeded`: cập nhật nguyên tử `Order` (`PENDING` $\rightarrow$ `PAID`), tạo/cập nhật bản ghi `Payment` (`SUCCEEDED`, lưu `transactionId` & `rawPayload`), tăng `Coupon.usedCount`, tạo `Enrollment` (nếu mua khoá) **HOẶC** `upsert` `Subscription` (`tier = PREMIUM`, `status = ACTIVE`, cộng nối tiếp `+durationDays` vào `max(now, existing.expiresAt)`, giữ nguyên `User.role`), ghi `AuditLog` (`PAYMENT_WEBHOOK_SUCCEEDED`).<br/>   • Nếu `payment.failed`: chuyển `Order` $\rightarrow$ `FAILED`, ghi `Payment` (`FAILED`) & `AuditLog` (`PAYMENT_WEBHOOK_FAILED`). |
| `POST` | `/api/v1/payments/sandbox/simulate` | `requireAuth` | • Chặn cứng với `403 SANDBOX_DISABLED` khi `env.NODE_ENV === 'production'`.<br/>• Kiểm tra quyền sở hữu `orderId` (chủ đơn hoặc `ADMIN`).<br/>• Tạo payload chuẩn, ký chữ ký HMAC-SHA256 thật bằng `PAYMENT_WEBHOOK_SECRET` và gọi trực tiếp `processPaymentWebhook` để test trọn vẹn luồng `succeeded` / `failed`. |

---

#### C. Nhóm Quản lý Vòng đời Gói Subscription (`/api/v1/subscriptions` — `requireAuth`)

| Method | Endpoint | Xử lý chi tiết |
|:---:|---|---|
| `GET` | `/api/v1/subscriptions/me` | Gọi `resolveEffectiveSubscription(userId)`: nếu `expiresAt < now()` tự động chuyển `status = 'EXPIRED'` và trả `effectiveTier = 'FREE'`. Trả đầy đủ `{ tier, effectiveTier, status, autoRenew, startedAt, expiresAt, isExpired, daysRemaining }`. |
| `POST` | `/api/v1/subscriptions/cancel` *(kèm alias `/me/cancel`)* | Đánh dấu huỷ gia hạn (`status = 'CANCELED'`), **giữ nguyên quyền lợi `PREMIUM` cho tới hết `expiresAt`**, và ghi `AuditLog` (`SUBSCRIPTION_CANCELED`). |

---

### 3.3. Đồng bộ Kiểm tra Hết hạn Gói (`expiresAt`) trên toàn hệ thống Auth & Gating
1. **`apps/api/src/middlewares/requireAuth.ts`**:
   - Sau khi `verifyAccessToken(token)` thành công, gọi `resolveEffectiveSubscription(payload.userId)` để đồng bộ `req.user.plan = sub.effectiveTier` theo thời gian thực (giữ nguyên `req.user.role`). Nhờ đó:
     - Ngay khi `expiresAt < now()`, mọi middleware phía sau (`checkQuota`, `/code/run`, `/code/quota`) lập tức áp hạn mức `FREE` dù JWT 15 phút chưa hết hạn.
     - Ngay khi Webhook nâng cấp `PREMIUM`, user không bị kẹt claim `plan: 'FREE'` cũ trong JWT hiện tại.
2. **`apps/api/src/middlewares/requirePlan.ts`**:
   - Thay truy vấn rời rạc bằng `resolveEffectiveSubscription(req.user.userId)`. Nhờ vậy user đã bấm huỷ gia hạn (`CANCELED`) nhưng `expiresAt > now()` vẫn được dùng tính năng `PREMIUM` tới hết hạn, và khi `expiresAt < now()` sẽ nhận `403 UPGRADE_REQUIRED`.
3. **`apps/api/src/modules/auth/auth.service.ts`**:
   - Trong `login`, `refresh`, `getMe`, `updateProfile`: luôn lấy `plan` từ `resolveEffectiveSubscription(user.id).effectiveTier` thay vì đọc thô `user.subscription?.tier` (tránh cấp JWT `PREMIUM` cho tài khoản đã hết hạn).

---

## 4. DANH SÁCH FILE TÁC ĐỘNG & THỨ TỰ THỰC HIỆN (MINIMAL CHANGES)

| Thứ tự | Đường dẫn File | Thao tác | Mô tả ngắn gọn |
|:---:|---|:---:|---|
| **1** | `packages/shared/src/schemas/payments.ts` | **Sửa nhỏ** | Hỗ trợ `itemType: 'COURSE' \| 'SUBSCRIPTION'`, bổ sung `SandboxSimulateBodySchema`, thêm `orderId` & `checkoutUrl` vào `OrderSchema`, `autoRenew` vào `SubscriptionInfoSchema`; chạy `npm run build:shared`. |
| **2** | `apps/api/src/middlewares/requireAuth.ts`, `requirePlan.ts` & `modules/auth/auth.service.ts` | **Sửa nhỏ** | Đồng bộ `resolveEffectiveSubscription` từ `utils/subscription.ts` để tự động hạ quyền hiệu lực về `FREE` ngay khi `expiresAt < now()`, giữ nguyên `User.role`. |
| **3** | `apps/api/src/modules/payments/payments.service.ts` | **Cập nhật** | Tinh chỉnh từ bản sẵn có để khớp 100% contract mới (`itemType`, `orderId`, `checkoutUrl` theo từng cổng, tạo/cập nhật bản ghi `Payment` trong webhook, `autoRenew`, hàm `simulateSandboxWebhook` theo body `{ orderId, outcome }`). |
| **4** | `apps/api/src/modules/payments/payments.controller.ts` | **Tạo mới** | Request handlers cho Orders, Webhook (kiểm tra chữ ký HMAC trên `req.rawBody` trước khi xử lý), Sandbox Simulate và Subscriptions. |
| **5** | `apps/api/src/modules/payments/payments.routes.ts` | **Tạo mới** | Định nghĩa `ordersRouter` (`/validate-coupon`, `/`, `/me`, `/:id`), `paymentsRouter` (`/webhook/:provider`, `/sandbox/simulate`) và `subscriptionsRouter` (`/me`, `/cancel`). |
| **6** | `apps/api/src/index.ts` | **Sửa nhỏ** | Bổ sung `verify` lưu `req.rawBody` trong `express.json()` và mount 3 router `/api/v1/orders`, `/api/v1/payments`, `/api/v1/subscriptions`. |
| **7** | `apps/api/src/__tests__/payments.test.ts` | **Tạo mới** | Bộ Integration Tests bằng Vitest + Supertest kiểm chứng đầy đủ luồng đơn hàng, coupon, chữ ký webhook, idempotency, kích hoạt/cộng dồn/huỷ/hết hạn `PREMIUM` độc lập với `User.role` và `Enrollment`. |

---

## 5. KẾ HOẠCH KIỂM THỬ (`payments.test.ts`) & PHÂN TÍCH RỦI RO

### 5.1. Ma trận Kịch bản Kiểm thử Tích hợp (`apps/api/src/__tests__/payments.test.ts`)
1. **TC-01 — Tạo đơn hàng Mua khoá học (có và không có Coupon) & Chống IDOR**:
   - Kiểm tra `POST /api/v1/orders/validate-coupon` với mã `DEVSTUDY20` tính đúng `discountAmount` & `finalAmount`.
   - Tạo đơn `POST /api/v1/orders` (`itemType: 'COURSE'`, kèm `couponCode`) $\rightarrow$ trả `status: 'PENDING'`, `checkoutUrl`, kiểm tra DB **chưa** tạo `Enrollment`.
   - User khác cố gọi `GET /api/v1/orders/:id` của đơn trên $\rightarrow$ bị chặn `403 FORBIDDEN` (chống IDOR).
2. **TC-02 — Xác thực Chữ ký Webhook HMAC-SHA256**:
   - Gửi `POST /api/v1/payments/webhook/vnpay` thiếu chữ ký hoặc sai chữ ký HMAC $\rightarrow$ bị từ chối `401 INVALID_WEBHOOK_SIGNATURE`, đơn vẫn giữ `PENDING`.
   - Gửi đúng chữ ký HMAC-SHA256 hợp lệ $\rightarrow$ `200 OK`, `Order` chuyển sang `PAID`, bản ghi `Payment` (`SUCCEEDED`) và `Enrollment` được tạo, `Coupon.usedCount` tăng đúng `1`, `AuditLog` có `PAYMENT_WEBHOOK_SUCCEEDED`.
   - Thử tạo lại đơn mua cùng khoá học đó lần nữa $\rightarrow$ bị chặn `409 ALREADY_ENROLLED`.
3. **TC-03 — Chống xử lý lặp Webhook (Idempotency)**:
   - Bắn lặp lại chính xác request Webhook (cùng `idempotencyKey` và chữ ký) thêm 2 lần liên tiếp (kể cả bắn song song `Promise.all`) $\rightarrow$ trả `200 OK` (`alreadyProcessed: true`), không lỗi `500`, `Coupon.usedCount` và `Course.studentsCount` không bị cộng thêm.
4. **TC-04 — Nâng cấp, Cộng dồn, Huỷ gia hạn & Hết hạn `Subscription` độc lập với `User.role` & `Enrollment`**:
   - Sinh viên (`role = STUDENT`, `plan = FREE`) tạo đơn `itemType: 'SUBSCRIPTION'` (`MONTHLY`) $\rightarrow$ kích hoạt qua `/api/v1/payments/sandbox/simulate` (hoặc signed webhook) $\rightarrow$ `GET /api/v1/subscriptions/me` trả `effectiveTier: 'PREMIUM'`, `GET /api/v1/users/me` trả `plan: 'PREMIUM'` nhưng **`role` vẫn là `'STUDENT'`** (gọi thử `/api/v1/test/premium-only` trả `200 OK`, gọi `/api/v1/test/lecturer-only` vẫn bị chặn `403 FORBIDDEN_ROLE`).
   - Mua gia hạn thêm 1 gói `MONTHLY` khi gói cũ còn hạn $\rightarrow$ `expiresAt` mới được cộng nối tiếp `+30 ngày` (~60 ngày còn lại); gửi trùng webhook gia hạn không cộng thành 90 ngày.
   - Gọi `POST /api/v1/subscriptions/cancel` $\rightarrow$ `status = 'CANCELED'`, `autoRenew = false`, ghi `AuditLog` (`SUBSCRIPTION_CANCELED`), nhưng khi `expiresAt > now()` vẫn giữ `effectiveTier: 'PREMIUM'`.
   - Cập nhật `Subscription.expiresAt` lùi về quá khứ (`now - 1 ngày`) $\rightarrow$ gọi lại `/api/v1/test/premium-only` lập tức bị chặn `403 UPGRADE_REQUIRED`, `/api/v1/subscriptions/me` & `/api/v1/users/me` tự động hạ về `FREE`, trong khi `User.role` không đổi và `Enrollment` khoá học đã mua ở TC-02 vẫn còn nguyên tại `/api/v1/enrollments/me`!

---

### 5.2. Rủi ro Kỹ thuật & Biện pháp Giảm thiểu

| Rủi ro | Mức độ | Biện pháp Giảm thiểu |
|---|:---:|---|
| **Lệch chuỗi JSON khi tính HMAC do `JSON.stringify(req.body)` khác thứ tự khoảng trắng so với payload gốc của Cổng thanh toán** | **Cao** | Lưu nguyên vẹn Buffer gốc vào `req.rawBody` trong hook `verify` của `express.json()` tại `apps/api/src/index.ts`, và xác thực HMAC trực tiếp trên `req.rawBody` **trước** bước parse/validate schema. |
| **Validate Zod chạy trước bước kiểm tra chữ ký làm lộ cấu trúc schema cho kẻ tấn công không có secret** | **Trung bình** | Đặt bước kiểm tra chữ ký HMAC ngay đầu pipeline xử lý Webhook (trả `401` ngay nếu chữ ký không hợp lệ), sau đó mới parse `PaymentWebhookSchema.safeParse`. |
| **JWT Access Token còn hạn 15 phút giữ `plan: 'PREMIUM'` cũ sau khi gói đã hết hạn** | **Trung bình** | Đồng bộ `resolveEffectiveSubscription` ngay trong `requireAuth` và `requirePlan` để mọi kiểm tra quyền lợi và quota đều phản ánh tức thì trạng thái thực tế trong PostgreSQL. |
| **Lộ endpoint giả lập `/payments/sandbox/simulate` lên môi trường thật** | **Cao** | Kiểm tra cứng `if (env.NODE_ENV === 'production')` trả `403 SANDBOX_DISABLED` ở cả controller và service. |

---

## 6. QUYẾT ĐỊNH QUAN TRỌNG CẦN BẠN XÁC NHẬN

Mọi quy tắc cốt lõi đã rất rõ ràng; bạn chỉ cần xác nhận giúp tôi **1 quyết định nghiệp vụ duy nhất** sau trước khi bắt đầu triển khai code:

1. **Xử lý khi tạo Đơn hàng có `finalAmount === 0` (Khoá học miễn phí `price = 0` hoặc áp mã Coupon giảm 100%)**:
   - **Phương án A (Khuyến nghị — Chuẩn thực tế)**: Khi `POST /api/v1/orders` tính ra `finalAmount === 0`, hệ thống chuyển thẳng `Order` $\rightarrow$ `PAID`, tạo `Payment` (`SUCCEEDED`, `0đ`), cấp ngay `Enrollment` và ghi `AuditLog` (`ORDER_FREE_FULFILLED`) mà không bắt người dùng chuyển hướng sang cổng thanh toán `0đ`. (Với mọi đơn có `finalAmount > 0`, luôn giữ cứng `status: 'PENDING'` và bắt buộc chờ Webhook có chữ ký).
   - **Phương án B**: Kể cả đơn `0đ` vẫn giữ `status: 'PENDING'` và bắt buộc phải gọi qua Webhook / Sandbox Simulate mới chuyển sang `PAID`.
   $\rightarrow$ Bạn chọn **Phương án A** hay **Phương án B**?
