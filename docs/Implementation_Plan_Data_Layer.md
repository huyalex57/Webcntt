# KẾ HOẠCH TRIỂN KHAI (IMPLEMENTATION PLAN)
## Tầng Dữ liệu Chuẩn hoá (Prisma PostgreSQL, Migration + Rollback `down.sql`, `@devstudy/shared` Zod Schemas & Seed Idempotent) — Epic #53

**Dự án:** DevStudy Hub (`d:\WPH\Webcntt`)  
**Tham chiếu:** Workflow §1.2, §5.3, §6.2 & Business Flow §5.1, §7.2, §8  
**Nguyên tắc triển khai:** Ưu tiên thay đổi nhỏ nhất (Minimal Changes — chỉ mở rộng bảng/enum mới, tuyệt đối không phá vỡ các bảng core hiện hữu; tận dụng và rà soát chuẩn hoá các file schema/migration/seed đã khởi tạo trong workspace), không viết/chỉnh sửa mã nguồn ứng dụng khi chưa duyệt kế hoạch.

---

## 1. MỤC TIÊU & TIÊU CHÍ NGHIỆM THU (ACCEPTANCE CRITERIA)

| Mã | Tiêu chí Nghiệm thu | Giải pháp Kỹ thuật Bảo đảm |
|:---:|---|---|
| **AC-01** | Tách biệt độc lập hoàn toàn giữa `User.role`, `Subscription` (`FREE`/`PREMIUM`) và `Enrollment` (quyền sở hữu khoá học mua lẻ) theo Workflow §1.2, §5.3, §6.2 | `Enrollment` liên kết trực tiếp `(userId, courseId)` (`@@unique([userId, courseId])`) và tuỳ chọn `orderId` (`onDelete: SetNull`), **không có bất kỳ khoá ngoại hay ràng buộc nào phụ thuộc bảng `subscriptions`**. `OrderItem` phân biệt rõ `itemType: COURSE \| SUBSCRIPTION` để một hạ tầng `Order`/`Payment`/`WebhookEvent` phục vụ cả hai luồng mà không trộn lẫn quyền lợi. |
| **AC-02** | Migration `up` và `down.sql` chạy sạch trên PostgreSQL mà không ảnh hưởng các bảng core (`users`, `subscriptions`, `resources`, `code_snippets`, `practice_attempts`, ...) | `migration.sql` chỉ sử dụng `CREATE TYPE`, `CREATE TABLE`, `CREATE INDEX` và `ALTER TABLE <bảng_mới> ADD CONSTRAINT` trỏ tới `users(id)` — không chạy bất kỳ lệnh `ALTER`/`DROP` nào lên các bảng core. File `down.sql` bọc trong `BEGIN; ... COMMIT;` gỡ sạch khoá ngoại $\rightarrow$ 12 bảng mới $\rightarrow$ 7 enum mới theo đúng thứ tự phụ thuộc ngược. |
| **AC-03** | `npm run prisma:seed --workspace=@devstudy/api` chạy idempotent nhiều lần liên tiếp không lỗi | Mọi bước seed (`User`, `Subscription`, `Language`, `Resource`, `Tag`, `Course`, `Section`, `Lesson`, `Coupon`, `Enrollment`, `Certificate`) đều dùng `upsert` theo khoá duy nhất (`id`, `slug`, `code`, `userId_courseId`) và `createMany({ skipDuplicates: true })` cho `LessonProgress`. |
| **AC-04** | `npm run build:shared` biên dịch thành công với `0` lỗi TypeScript | Xuất đầy đủ các Zod schemas và TypeScript types của `courses.ts` và `payments.ts` qua `packages/shared/src/schemas/index.ts` và `packages/shared/src/index.ts`, kiểm tra chặt bằng `tsc -p tsconfig.json`. |

---

## 2. KIẾN TRÚC LƯỢC ĐỒ CƠ SỞ DỮ LIỆU (ERD) & TÁCH BIỆT QUYỀN LỢI

```mermaid
erDiagram
    USERS ||--o| SUBSCRIPTIONS : "1-1 Độc lập (FREE/PREMIUM)"
    USERS ||--o{ COURSES : "instructorId / reviewedById"
    USERS ||--o{ ENROLLMENTS : "Mua lẻ / Ghi danh vĩnh viễn"
    USERS ||--o{ ORDERS : "Đặt mua"
    USERS ||--o{ CERTIFICATES : "Nhận chứng nhận"
    USERS ||--o{ COURSE_RATINGS : "Đánh giá 1-5 sao"

    COURSES ||--o{ SECTIONS : "1-N (onDelete: Cascade)"
    SECTIONS ||--o{ LESSONS : "1-N (onDelete: Cascade)"
    COURSES ||--o{ ENROLLMENTS : "UNIQUE(userId, courseId)"
    ENROLLMENTS ||--o{ LESSON_PROGRESS : "UNIQUE(enrollmentId, lessonId)"
    LESSONS ||--o{ LESSON_PROGRESS : "Theo dõi hoàn thành"
    COURSES ||--o{ COURSE_RATINGS : "UNIQUE(courseId, userId)"
    COURSES ||--o{ CERTIFICATES : "code UNIQUE, UNIQUE(userId, courseId)"

    COUPONS ||--o{ ORDERS : "Áp mã giảm giá (SetNull)"
    ORDERS ||--o{ ORDER_ITEMS : "itemType: COURSE | SUBSCRIPTION"
    ORDERS ||--o{ PAYMENTS : "transactionId, rawPayload"
    ORDERS ||--o{ ENROLLMENTS : "orderId (SetNull)"
    COURSES ||--o{ ORDER_ITEMS : "courseId (SetNull)"
```

---

## 3. HIỆN TRẠNG TRONG WORKSPACE & THIẾT KẾ CHI TIẾT TỪNG HẠNG MỤC

> [!NOTE]
> Qua rà soát mã nguồn hiện tại trong `d:\WPH\Webcntt`, phần lớn cấu trúc Prisma Schema, Migration, `down.sql`, Shared Schemas và Seed đã được khởi tạo đồng bộ cho các module API/FE của Epic #53. Kế hoạch dưới đây đối chiếu chi tiết từng bảng/schema với đặc tả và chỉ rõ **phần tinh chỉnh nhỏ còn thiếu** để đạt chuẩn nghiệm thu 100%.

### 3.1. Prisma Schema (`apps/api/prisma/schema.prisma`)
Chỉ bổ sung mới **7 Enums** và **12 Models** (giữ nguyên vẹn 100% các model core hiện có, chỉ thêm các trường quan hệ ngược dạng mảng trên `model User` — không sinh bất kỳ cột vật lý mới nào trên bảng `users`):

1. **Enums bổ sung**:
   - `CourseStatus`: `DRAFT`, `PENDING`, `PUBLISHED`, `REJECTED`
   - `CourseLevel`: `BEGINNER`, `INTERMEDIATE`, `ADVANCED`
   - `OrderType`: `COURSE_PURCHASE`, `SUBSCRIPTION_UPGRADE`
   - `OrderItemType`: `COURSE`, `SUBSCRIPTION`
   - `OrderStatus`: `PENDING`, `PAID`, `FAILED`, `CANCELED`, `REFUNDED`
   - `PaymentProvider`: `MOCK_GATEWAY`, `VNPAY`, `MOMO`, `STRIPE`
   - `PaymentStatus`: `PENDING`, `SUCCEEDED`, `FAILED`, `REFUNDED`

2. **Nhóm Bảng Khoá học, Tiến độ & Chứng nhận**:
   - `Course` (`@@map("courses")`): `id`, `slug (@unique)`, `title`, `description`, `category`, `price (Int)`, `originalPrice (Int)`, `level (CourseLevel)`, `status (CourseStatus @default(DRAFT))`, `rejectionReason`, `thumbnailUrl`, `hours`, `labsCount`, `certificate`, `rating`, `ratingCount`, `studentsCount`, `tags`, `instructorName`, `instructorRole`, `instructorId`, `reviewedById`, `reviewedAt`, timestamps. Index: `[status, createdAt]`, `[category]`, `[instructorId]`.
   - `Section` (`@@map("sections")`): `id`, `courseId` (`onDelete: Cascade`), `title`, `orderIndex`. Index: `[courseId, orderIndex]`.
   - `Lesson` (`@@map("lessons")`): `id`, `sectionId` (`onDelete: Cascade`), `title`, `description`, `durationMin`, `orderIndex`, `isFreePreview (@default(false))`, `videoKey`, `videoUrl`, `attachmentKey`, `contentMarkdown`. Index: `[sectionId, orderIndex]`.
   - `Enrollment` (`@@map("enrollments")`): `id`, `userId`, `courseId`, `orderId?` (`onDelete: SetNull`), `progress (0..100)`, `completedLessons`, `totalLessons`, `certificateIssued`, `enrolledAt`, `completedAt`. Ràng buộc: `@@unique([userId, courseId])`.
   - `LessonProgress` (`@@map("lesson_progress")`): `id`, `enrollmentId` (`onDelete: Cascade`), `userId`, `courseId`, `lessonId` (`onDelete: Cascade`), `completedAt`. Ràng buộc: `@@unique([enrollmentId, lessonId])`, `@@unique([userId, lessonId])`, `@@index([userId, courseId])`.
   - `CourseRating` (`@@map("course_ratings")`): `id`, `courseId`, `userId`, `rating (1..5)`, `comment`. Ràng buộc: `@@unique([courseId, userId])`, `@@index([courseId, createdAt])`.
   - `Certificate` (`@@map("certificates")`): `id`, `code (@unique)`, `userId`, `courseId`, `recipientName`, `courseTitle`, `instructorName`, `issuedAt`. Ràng buộc: `@@unique([userId, courseId])`.

3. **Nhóm Bảng Đơn hàng, Thanh toán, Coupon & Webhook**:
   - `Coupon` (`@@map("coupons")`): `id`, `code (@unique)`, `discountPercent?`, `discountAmount?`, `maxDiscountAmount?`, `minOrderAmount`, `maxUses?`, `usedCount`, `expiresAt?`, `isActive`.
   - `Order` (`@@map("orders")`): `id`, `orderCode (@unique)`, `userId`, `type`, `status (@default(PENDING))`, `totalAmount`, `discountAmount`, `finalAmount`, `provider`, `couponId?`, `metadata?`, `paidAt?`, `expiresAt?`. Index: `[userId, createdAt]`, `[status, createdAt]`.
   - `OrderItem` (`@@map("order_items")`): `id`, `orderId` (`onDelete: Cascade`), `itemType (COURSE | SUBSCRIPTION)`, `courseId?` (`onDelete: SetNull`), `planTier?`, `durationDays?`, `title`, `price`, `quantity`.
   - `Payment` (`@@map("payments")`): `id`, `orderId` (`onDelete: Cascade`), `provider`, `transactionId?`, `amount`, `status`, `checkoutUrl?`, `rawPayload?`, `paidAt?`. Index: `[orderId]`, `[transactionId]`.
   - `WebhookEvent` (`@@map("webhook_events")`): `id`, `provider`, `idempotencyKey (@unique)`, `eventType`, `orderId?`, `payload (Json)`, `signature`, `status`, `processedAt`. Index: `[orderId]`, thêm chỉ mục tra cứu nhanh `@@index([provider, processedAt])` nếu cần đối soát theo cổng.

---

### 3.2. Migration & Rollback `down.sql` (`apps/api/prisma/migrations/20261127023000_add_courses_and_payments_modules/`)
- `migration.sql`: Tạo 7 enum, 12 bảng, toàn bộ unique/composite indexes và 20 khoá ngoại.
- `down.sql`: Đặt trong khối giao dịch nguyên tử `BEGIN; ... COMMIT;`:
  1. `ALTER TABLE IF EXISTS ... DROP CONSTRAINT IF EXISTS ...` cho toàn bộ 20 khoá ngoại.
  2. `DROP TABLE IF EXISTS` theo thứ tự bảng lá trước, bảng gốc sau: `lesson_progress` $\rightarrow$ `course_ratings` $\rightarrow$ `certificates` $\rightarrow$ `enrollments` $\rightarrow$ `lessons` $\rightarrow$ `sections` $\rightarrow$ `order_items` $\rightarrow$ `payments` $\rightarrow$ `webhook_events` $\rightarrow$ `orders` $\rightarrow$ `coupons` $\rightarrow$ `courses`.
  3. `DROP TYPE IF EXISTS` cho đúng 7 enum mới (không chạm vào `PlanTier`, `Role`, `SubscriptionStatus` hay bất kỳ enum core nào).

---

### 3.3. Shared Zod Schemas (`packages/shared/src/schemas/`)
1. **`courses.ts`**:
   - Đầy đủ `CourseStatusSchema`, `CourseLevelSchema`, `LessonSchema`, `LessonDetailSchema`, `SectionSchema`, `CourseSchema`, `EnrollmentSchema`, `CertificateSchema`, `CourseReviewItemSchema`.
   - Đầy đủ các schema validate input dùng chung FE/BE: `CreateCourseBodySchema`, `UpdateCourseBodySchema`, `CreateSectionBodySchema`, `UpdateSectionBodySchema`, `CreateLessonBodySchema`, `UpdateLessonBodySchema`, `LessonPresignUploadBodySchema`, `CourseRatingBodySchema`, `RejectCourseBodySchema`.
2. **`payments.ts`**:
   - Đầy đủ `OrderTypeSchema`, `OrderItemTypeSchema`, `OrderStatusSchema`, `PaymentProviderSchema`, `PaymentStatusSchema`, `CreateOrderBodySchema`, `CouponValidateSchema`, `PaymentWebhookSchema`, `SandboxSimulateBodySchema`, `OrderSchema`, `SubscriptionInfoSchema`.
   - Export tập trung tại `packages/shared/src/schemas/index.ts` và `packages/shared/src/index.ts`.

---

### 3.4. Seed Idempotent (`apps/api/prisma/seed.ts` & `apps/api/package.json`)
- **Dữ liệu seed bao gồm**:
  - `9` khoá học xuất bản (`c1` $\rightarrow$ `c9`) khớp hoàn toàn ID, tiêu đề, giảng viên, giá bán, danh mục, trình độ và đề cương `Section`/`Lesson` với `apps/web/src/lib/seed/courses.ts` (có các bài `isFreePreview = true` kèm `contentMarkdown`).
  - `1` khoá học trạng thái `PENDING` (`c-pending-1`) của `tuan.tm@hust.edu.vn` để Moderator/Admin test hàng đợi kiểm duyệt ngay sau khi seed.
  - `2` mã giảm giá mẫu (`DEVSTUDY20` giảm 20% tối đa 150.000đ, `DEVSTUDY50K` giảm 50.000đ).
  - `2` `Enrollment` mẫu cho `huy.nd@edu.vn`: khoá `c1` (đang học dở `2/8` bài — `25%`) và khoá `c7` (hoàn thành `4/4` bài — `100%`, kèm bản ghi `Certificate` hợp lệ để test tra cứu công khai).
- **Tinh chỉnh nhỏ cần bổ sung**:
  1. Trong `apps/api/package.json`: Hiện đã có `"prisma:seed": "tsx prisma/seed.ts"`, cần bổ sung thêm cấu hình chuẩn `"prisma": { "seed": "tsx prisma/seed.ts" }` để cả `npm run prisma:seed --workspace=@devstudy/api` lẫn `npx prisma db seed` / `prisma migrate reset` đều hoạt động đồng nhất.
  2. Trong `apps/api/prisma/seed.ts` (chỗ `c1Enrollment` & `c7Enrollment`): Bổ sung cập nhật đồng bộ trong nhánh `update` của `upsert` (hoặc giữ nguyên trạng thái nếu đã tồn tại nhưng đảm bảo `lessonProgress.createMany({ skipDuplicates: true })` và `certificate.upsert` không bao giờ gây xung đột `code @unique` khi chạy lặp nhiều lần).

---

## 4. DANH SÁCH FILE TÁC ĐỘNG & THỨ TỰ THỰC HIỆN (MINIMAL CHANGES)

| STT | Đường dẫn File | Hiện trạng | Thao tác khi triển khai |
|:---:|---|:---:|---|
| **1** | `apps/api/prisma/schema.prisma` | Đã có 7 enums & 12 models | Rà soát lần cuối `prisma validate` & `prisma generate`, đảm bảo không phát sinh drift với `migration.sql`. |
| **2** | `apps/api/prisma/migrations/20261127023000_add_courses_and_payments_modules/{migration.sql,down.sql}` | Đã tạo | Giữ nguyên cấu trúc chuẩn, kiểm chứng thực thi `up` $\rightarrow$ `down.sql` $\rightarrow$ `up` trên PostgreSQL khi DB bật. |
| **3** | `packages/shared/src/schemas/courses.ts` & `payments.ts` | Đã cập nhật | Giữ tương thích 100% với API & FE, bổ sung unit test kiểm chứng toàn bộ Zod schemas. |
| **4** | `apps/api/package.json` & `apps/api/prisma/seed.ts` | Đã có `prisma:seed` & dữ liệu mẫu | Thêm `"prisma": { "seed": "tsx prisma/seed.ts" }` vào `apps/api/package.json`; rà soát tính idempotent tuyệt đối của `certificate.upsert` trong `seed.ts`. |
| **5** | `apps/web/src/lib/__tests__/shared-schemas.test.ts` *(hoặc test trong `@devstudy/api`)* | **Tạo mới** | Unit test tự động kiểm chứng toàn bộ Zod schemas mới (`courses.ts`, `payments.ts`) và kịch bản test kiểm chứng Migration Rollback + Seed Idempotency. |

---

## 5. KẾ HOẠCH KIỂM THỬ & PHÂN TÍCH RỦI RO

### 5.1. Kế hoạch Kiểm thử (Testing Plan)
1. **Kiểm tra Tĩnh & Biên dịch Offline (chạy được ngay không cần Docker)**:
   - `npx --workspace=@devstudy/api prisma validate` & `npm run prisma:generate --workspace=@devstudy/api`: Xác nhận Prisma schema hợp lệ 100% và sinh Prisma Client thành công.
   - `npx --workspace=@devstudy/api prisma migrate diff --from-migrations apps/api/prisma/migrations --to-schema-datamodel apps/api/prisma/schema.prisma` *(khi có shadow DB)* hoặc kiểm tra đối chiếu AST đảm bảo `migration.sql` khớp hoàn toàn với `schema.prisma`.
   - `npm run build:shared` & `npm run build`: Đảm bảo `@devstudy/shared`, `@devstudy/api`, `@devstudy/web` biên dịch `0` lỗi TypeScript.
   - Chạy unit tests kiểm chứng tất cả Zod schemas mới trong `@devstudy/shared` (validate dữ liệu hợp lệ & từ chối dữ liệu biên sai như `price < 0`, `rating > 5`, thiếu `courseId` khi `itemType = 'COURSE'`, thiếu `idempotencyKey` trong webhook).

2. **Kiểm chứng Migration Up / Rollback `down.sql` & Seed Idempotent trên PostgreSQL (khi PostgreSQL `localhost:5432` hoạt động)**:
   - **Bước 1 (Migrate Up)**: Chạy `npx --workspace=@devstudy/api prisma migrate deploy`. Kiểm tra 12 bảng mới được tạo.
   - **Bước 2 (Seed lần 1)**: Chạy `npm run prisma:seed --workspace=@devstudy/api`. Ghi nhận số bản ghi bảng core (`users`, `subscriptions`, `resources`, `languages`).
   - **Bước 3 (Test Rollback `down.sql`)**: Thực thi `npx --workspace=@devstudy/api prisma db execute --file prisma/migrations/20261127023000_add_courses_and_payments_modules/down.sql --schema prisma/schema.prisma` (và xoá dòng migration tương ứng trong `_prisma_migrations`). Kiểm chứng:
     - Toàn bộ 12 bảng mới & 7 enum mới đã bị xoá sạch hoàn toàn.
     - Các bảng core (`users`, `subscriptions`, `resources`, `code_snippets`, ...) còn nguyên 100% cấu trúc và dữ liệu.
   - **Bước 4 (Re-apply Up & Seed Idempotent 2 lần liên tiếp)**:
     - Chạy lại `prisma migrate deploy`.
     - Chạy `npm run prisma:seed --workspace=@devstudy/api` **lần 1** và **lần 2 liên tiếp** $\rightarrow$ cả 2 lần đều exit `0`, không nhân đôi dữ liệu (`courses = 10`, `coupons = 2`, `enrollments` của `huy.nd@edu.vn = 2`).

---

### 5.2. Phân tích Rủi ro & Biện pháp Giảm thiểu

| Rủi ro | Mức độ | Biện pháp Giảm thiểu |
|---|:---:|---|
| **Lỗi thứ tự khoá ngoại khi chạy `down.sql` khiến rollback bị dừng giữa chừng** | **Cao** | Bọc toàn bộ `down.sql` trong `BEGIN; ... COMMIT;`, chủ động `DROP CONSTRAINT IF EXISTS` tất cả 20 khoá ngoại trước khi `DROP TABLE IF EXISTS` theo đúng thứ tự từ bảng con tới bảng cha. |
| **`down.sql` vô tình xoá nhầm enum dùng chung như `PlanTier` (được tham chiếu bởi `OrderItem.planTier` và `Subscription.tier`)** | **Cao** | Tuyệt đối **không** đưa `PlanTier`, `Role`, `SubscriptionStatus` vào danh sách `DROP TYPE` của `down.sql`; chỉ xoá đúng 7 enum mới được tạo trong `migration.sql`. |
| **Chạy lại `prisma:seed` gây lỗi `Unique constraint failed on the fields: (code)` ở bảng `certificates` nếu `studentId` thay đổi** | **Trung bình** | Định danh `certCode` cố định (`CERT-2026-CSDL-HUYND`) hoặc tra cứu theo `userId_courseId` không ghi đè `code` nếu bản ghi đã tồn tại, đảm bảo chạy `prisma:seed` bao nhiêu lần cũng an toàn tuyệt đối. |
| **Sai số làm tròn tiền tệ VNĐ nếu dùng kiểu số thực (`Float`)** | **Trung bình** | Toàn bộ cột tiền tệ (`price`, `originalPrice`, `totalAmount`, `discountAmount`, `finalAmount`, `minOrderAmount`, `maxDiscountAmount`, `Payment.amount`) đều chuẩn hoá kiểu số nguyên `Int` (đơn vị đồng VNĐ) ở cả Prisma và Zod (`.int().nonnegative()`). |
| **PostgreSQL đang tắt trên máy dev (`localhost:5432`) làm gián đoạn việc kiểm chứng live DB** | **Thấp** | Tách bạch kiểm thử offline (`prisma validate`, `prisma generate`, `build:shared`, unit tests cho Zod schemas) và kịch bản kiểm chứng live PostgreSQL ngay khi container DB được bật. |

---

## 6. XÁC NHẬN TRƯỚC KHI TRIỂN KHAI

Vì các module Backend API (`courses`, `payments`) và Frontend vừa triển khai đang hoạt động đồng bộ trực tiếp trên migration `20261127023000_add_courses_and_payments_modules` và các Zod schemas hiện có trong workspace:

1. **Giữ nguyên tên & cấu trúc migration `20261127023000_add_courses_and_payments_modules` hiện tại** (chỉ bổ sung cấu hình `"prisma": { "seed": "tsx prisma/seed.ts" }` trong `apps/api/package.json`, gia cố idempotency cho `certificate` trong `seed.ts` và viết bộ test kiểm chứng Zod schemas + kịch bản test `up`/`down.sql`/seed) — bạn đồng ý hướng **thay đổi nhỏ nhất** này chứ?
