# KẾ HOẠCH TRIỂN KHAI (IMPLEMENTATION PLAN)
## Module Quản lý Thư viện Tài liệu Miễn phí (Kiểm duyệt, Full-Text Search, S3/MinIO Presigned URL)

**Dự án:** DevStudy Hub (`d:\WPH\Webcntt`)  
**Tài liệu liên quan:** `apps/api/prisma/schema.prisma`, `packages/shared/src/schemas/resources.ts`, `workflow_capnhat.md`  
**Nguyên tắc triển khai:** Ưu tiên thay đổi nhỏ nhất (Minimal changes), tái sử dụng tối đa kiến trúc hiện có (`validateBody`, `requireAuth`, `requireRole`, `AuditLog`, Redis Client, Prisma Client), không can thiệp code ứng dụng khi chưa duyệt kế hoạch.

---

## 1. MỤC TIÊU VÀ PHẠM VI

1. **Quản lý Vòng đời Tài liệu**: Sinh viên/Giảng viên đóng góp tài liệu -> Trạng thái mặc định `PENDING` -> Moderator/Admin duyệt (`PUBLISHED`) hoặc từ chối (`REJECTED`).
2. **Tìm kiếm Toàn văn (Full-Text Search)**: Tận dụng tính năng native `tsvector` + GIN Index trên PostgreSQL để tìm kiếm tốc độ cao trên hàng triệu bản ghi theo tiêu đề, mô tả và tags.
3. **Phân tải Lưu trữ với Presigned URL**: Tích hợp S3/MinIO (`@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`) để client tải trực tiếp file lên storage (PUT) và lấy link tải có thời hạn ngắn (GET), giải phóng hoàn toàn băng thông và bộ nhớ của API server.
4. **Chống Trùng lặp & Tối ưu Cache**: Chống upload trùng lặp tài liệu bằng mã băm SHA-256 (`fileHash`) hoặc chuẩn hóa URL nguồn; cache danh sách tài liệu thịnh hành trên Redis.
5. **Ghi vết Kiểm duyệt (Audit Trail)**: Mọi thao tác duyệt/từ chối đều được lưu vết chi tiết trong bảng `AuditLog`.

---

## 2. THIẾT KẾ DỮ LIỆU & PRISMA SCHEMA

### 2.1. Cập nhật `apps/api/prisma/schema.prisma`
Tận dụng Enum `ResourceStatus` đã có sẵn trong schema, mở rộng các model quan hệ:

```prisma
// Giữ nguyên các enum và model User, Profile, Subscription, RefreshToken, AuditLog hiện có

enum ResourceType {
  SLIDE
  TEXTBOOK
  EXAM
  EXERCISE
  CHEATSHEET
  VIDEO
  SOURCE
}

enum Topic {
  CTDL
  OOP
  CSDL
  MANG
  HDH
  AI_DS
  WEB_CLOUD
}

enum Level {
  CO_BAN
  TRUNG_BINH
  NANG_CAO
}

enum SourceType {
  OFFICIAL
  COMMUNITY
  LECTURER
}

model Resource {
  id          String         @id @default(cuid())
  title       String
  description String         @db.Text
  topic       Topic
  level       Level          @default(CO_BAN)
  format      ResourceType
  sourceType  SourceType     @default(COMMUNITY)
  url         String?        // Link ngoài nếu là tài liệu web/video
  fileKey     String?        // Đường dẫn định danh trên S3/MinIO
  fileSize    Int?           // Dung lượng tính theo Bytes
  fileHash    String?        // SHA-256 checksum chống trùng lặp
  status      ResourceStatus @default(PENDING)
  rejectReason String?       @db.Text
  authorId    String
  downloads   Int            @default(0)
  views       Int            @default(0)
  rating      Float          @default(0)
  ratingCount Int            @default(0)
  createdAt   DateTime       @default(now())
  updatedAt   DateTime       @updatedAt

  author      User           @relation("UserResources", fields: [authorId], references: [id], onDelete: Cascade)
  tags        ResourceTag[]
  reviews     ResourceReview[]
  reports     Report[]
  collections Collection[]

  @@index([status, createdAt(sort: Desc)])
  @@index([topic, format, level])
  @@index([fileHash])
  @@map("resources")
}

model Tag {
  id        String        @id @default(cuid())
  name      String        @unique
  slug      String        @unique
  createdAt DateTime      @default(now())
  resources ResourceTag[]

  @@map("tags")
}

model ResourceTag {
  resourceId String
  tagId      String
  resource   Resource @relation(fields: [resourceId], references: [id], onDelete: Cascade)
  tag        Tag      @relation(fields: [tagId], references: [id], onDelete: Cascade)

  @@id([resourceId, tagId])
  @@map("resource_tags")
}

model Collection {
  id         String   @id @default(cuid())
  userId     String
  resourceId String
  createdAt  DateTime @default(now())

  user       User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  resource   Resource @relation(fields: [resourceId], references: [id], onDelete: Cascade)

  @@unique([userId, resourceId])
  @@index([userId])
  @@map("collections")
}

model Report {
  id         String   @id @default(cuid())
  resourceId String
  reporterId String?
  reason     String
  detail     String   @db.Text
  status     String   @default("OPEN") // OPEN, RESOLVED, DISMISSED
  createdAt  DateTime @default(now())

  resource   Resource @relation(fields: [resourceId], references: [id], onDelete: Cascade)
  reporter   User?    @relation(fields: [reporterId], references: [id], onDelete: SetNull)

  @@index([resourceId])
  @@index([status])
  @@map("reports")
}

model ResourceReview {
  id         String   @id @default(cuid())
  resourceId String
  userId     String
  rating     Int      // 1 đến 5 sao
  comment    String?  @db.Text
  createdAt  DateTime @default(now())

  resource   Resource @relation(fields: [resourceId], references: [id], onDelete: Cascade)
  user       User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([userId, resourceId])
  @@map("resource_reviews")
}
```

*Quan hệ bổ sung trong `model User`:*
* `resources Resource[] @relation("UserResources")`
* `collections Collection[]`
* `reviews ResourceReview[]`
* `reports Report[]`

### 2.2. Chiến lược PostgreSQL Full-Text Search (Native & High-Performance)
Để đạt tiêu chí tìm kiếm phản hồi nhanh < 50ms mà không tốn chi phí vận hành Elasticsearch/Meilisearch ở giai đoạn này:
* Trong file migration SQL (sinh bởi `prisma migrate dev --create-only`):
```sql
-- 1. Thêm cột tsvector lưu trữ từ khóa tự động
ALTER TABLE "resources" ADD COLUMN "search_vector" tsvector
GENERATED ALWAYS AS (
  setweight(to_tsvector('simple', coalesce("title", '')), 'A') ||
  setweight(to_tsvector('simple', coalesce("description", '')), 'B')
) STORED;

-- 2. Đánh chỉ mục GIN trên search_vector
CREATE INDEX "resources_search_vector_idx" ON "resources" USING GIN ("search_vector");
```
* Bộ parser `simple` giúp tìm kiếm chuẩn xác cả tiếng Việt không dấu và có dấu (hoặc dùng `pg_trgm` cho tìm kiếm mờ).

---

## 3. THIẾT KẾ DỊCH VỤ S3 / MINIO CLIENT

### 3.1. Cài đặt Package (Chỉ thêm trong `apps/api`)
```bash
npm install @aws-sdk/client-s3 @aws-sdk/s3-request-presigner --workspace=@devstudy/api
```

### 3.2. Cấu hình S3 Client (`apps/api/src/config/s3.ts`)
* Tận dụng các biến môi trường đã có sẵn trong `apps/api/src/config/env.ts` (`S3_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET`, `S3_REGION`).
* Khởi tạo `S3Client` với option `forcePathStyle: true` (bắt buộc đối với MinIO và Scality CloudServer trong Docker).

### 3.3. Dịch vụ S3 Presigned URL (`apps/api/src/services/s3.service.ts`)
1. **Presigned Upload (PUT)**:
   * Nhận `fileName`, `fileType`, `fileSize`, `userId`.
   * Validate whitelist MIME type: `application/pdf`, `application/zip`, `application/x-zip-compressed`, `application/vnd.openxmlformats-officedocument.wordprocessingml.document`.
   * Validate kích thước: `fileSize <= 50 * 1024 * 1024` (50MB).
   * Tạo S3 key an toàn: `resources/${topic}/${Date.now()}-${crypto.randomUUID()}-${cleanFileName}`.
   * Lệnh `PutObjectCommand` có thời hạn 15 phút (900 giây).
2. **Presigned Download (GET)**:
   * Tạo link tạm thời tải trực tiếp từ bucket thông qua `GetObjectCommand` với thời hạn ngắn (300 giây = 5 phút), kèm header `ResponseContentDisposition` để ép buộc trình duyệt tải xuống thay vì mở xem nếu cần.

---

## 4. THIẾT KẾ CHI TIẾT CÁC ENDPOINTS

Tất cả các route tuân thủ chuẩn phản hồi thống nhất:
* Thành công: `sendSuccess(res, data, statusCode, meta)` -> `{ success: true, data, meta }`
* Thất bại: `sendError(res, message, statusCode, code, details)` -> `{ success: false, error: { message, code, details } }`

### 4.1. Endpoints Công khai & Sinh viên (`/api/v1/resources`)

| Phương thức | Endpoint | Middleware | Mô tả & Xử lý |
|---|---|---|---|
| `GET` | `/resources` | Không bắt buộc auth (Optional) | • **Full-Text Search**: Nhận `q`. Nếu có `q`, dùng `plainto_tsquery` đối soát với `search_vector`.<br/>• **Lọc**: `topic`, `level`, `format`, `sourceType`. Chỉ lấy `status = 'PUBLISHED'`.<br/>• **Phân trang**: Cursor-based (`cursor`, `limit = 10`) hoặc `page`/`limit`.<br/>• **Cache Redis**: Nếu không có từ khoá `q` (lấy danh sách mặc định/thịnh hành), cache kết quả trong 10 phút (`popular_resources`). |
| `GET` | `/resources/:id` | Optional Auth | • Xem chi tiết tài liệu, tăng lượt xem `views`.<br/>• Trả về thông tin tài liệu, tags, tác giả, đánh giá sao.<br/>• **Quyền tải file**: Nếu người dùng đã đăng nhập (`req.user`), sinh thêm `downloadUrl` (presigned GET 5 phút). Nếu là Guest, trường `downloadUrl = null` kèm cờ `requiresAuth: true`. |
| `POST` | `/resources/presign-upload` | `requireAuth` | • Body: `{ fileName, fileType, fileSize }`.<br/>• Trả về `{ uploadUrl, fileKey, expiresAt }`. |
| `POST` | `/resources` | `requireAuth`, `validateBody` | • **Chống trùng lặp**: Kiểm tra `fileHash` (SHA-256) hoặc `url`. Nếu đã tồn tại tài liệu `PUBLISHED` hoặc `PENDING`, trả về `409 CONFLICT`.<br/>• Tạo bản ghi `Resource` với `status = 'PENDING'`.<br/>• Tự động tách chuỗi tags, tìm hoặc tạo mới trong bảng `Tag`, liên kết qua `ResourceTag`. |
| `POST` | `/resources/:id/bookmark` | `requireAuth` | • Toggle lưu/huỷ lưu tài liệu vào bảng `Collection` của user. |
| `POST` | `/resources/:id/reviews` | `requireAuth`, `validateBody` | • Đánh giá 1-5 sao và bình luận. Tính toán lại `rating` trung bình và `ratingCount` trên `Resource`. |
| `POST` | `/resources/:id/report` | `requireAuth`, `validateBody` | • Gửi báo cáo vi phạm (`Report`) với lý do và mô tả tối thiểu 10 ký tự. |

---

### 4.2. Endpoints Kiểm duyệt dành cho Moderator & Admin (`/api/v1/admin/resources`)
Toàn bộ nhóm route này được bảo vệ bởi:
`requireAuth` $\longrightarrow$ `requireRole('MODERATOR', 'ADMIN')`

| Phương thức | Endpoint | Mô tả & Xử lý |
|---|---|---|
| `GET` | `/admin/resources` | Lấy danh sách tài liệu theo `status` (mặc định `status=PENDING`), hỗ trợ sắp xếp theo ngày gửi cũ nhất/mới nhất để xử lý hàng đợi. |
| `PATCH` | `/admin/resources/:id/approve` | • Chuyển `status = 'PUBLISHED'`.<br/>• Ghi vết vào `AuditLog`: `{ action: 'RESOURCE_APPROVE', resource: 'Resource', resourceId: id, userId: req.user.userId }`.<br/>• Xoá cache Redis danh mục thịnh hành để cập nhật tài liệu mới. |
| `PATCH` | `/admin/resources/:id/reject` | • Body: `{ reason: string }` (bắt buộc).<br/>• Cập nhật `status = 'REJECTED'` và lưu `rejectReason`.<br/>• Ghi vết vào `AuditLog`: `{ action: 'RESOURCE_REJECT', resource: 'Resource', resourceId: id, metadata: { reason } }`. |

---

## 5. KẾ HOẠCH BẢO ĐẢM TIÊU CHÍ NGHIỆM THU

| Tiêu chí Nghiệm thu | Cơ chế Kỹ thuật Hiện thực Hóa |
|---|---|
| **1. Tìm kiếm phản hồi nhanh với PostgreSQL FTS** | Sử dụng cột sinh `search_vector` kèm chỉ mục `GIN`. Truy vấn bằng raw SQL kết hợp ranking: `ORDER BY ts_rank(search_vector, query) DESC`. Thời gian phản hồi kỳ vọng < 50ms cho 100.000 bản ghi. |
| **2. Upload file lớn qua Presigned URL không nghẽn API** | Dữ liệu nhị phân (lên tới 50MB) đi trực tiếp từ Browser $\longrightarrow$ MinIO/S3 Storage. Server API Express chỉ đóng vai trò cấp token xác thực (payload < 1KB), hoàn toàn không gánh băng thông I/O của file. |
| **3. Trạng thái PENDING & kiểm soát hiển thị** | Mọi query ở endpoint public (`GET /resources`) đều bắt buộc có mệnh đề cứng `where: { status: 'PUBLISHED' }`. Chỉ riêng Admin/Moderator mới truy vấn được tài liệu `PENDING`. |
| **4. Ghi vết toàn vẹn với AuditLog** | Sử dụng Prisma transaction: Cập nhật trạng thái `Resource` và tạo bản ghi `AuditLog` cùng lúc trong một giao dịch cơ sở dữ liệu (`prisma.$transaction`), đảm bảo không thể duyệt bài mà thiếu log kiểm toán. |

---

## 6. CHIẾN LƯỢC KIỂM THỬ (TESTING STRATEGY)

Tích hợp trực tiếp vào bộ test Vitest + Supertest có sẵn (`apps/api/src/__tests__/resources.test.ts`):

1. **Unit Tests (Kiểm thử đơn vị)**:
   * Validate Zod schemas: Kiểm tra từ chối các fileType không nằm trong whitelist (`.exe`, `.sh`, `.mp4`).
   * Kiểm tra chặn upload file > 50MB.
   * Kiểm tra hàm tạo key S3 không bị trùng lặp và loại bỏ các ký tự đặc biệt nguy hiểm (Path Traversal).
2. **Integration Tests (Kiểm thử tích hợp API & DB)**:
   * **Test Upload Flow**: Gọi `/presign-upload` -> Giả lập client gửi `POST /resources` -> Kiểm tra bản ghi trong DB có `status: 'PENDING'`.
   * **Test Anti-duplicate**: Gửi 2 request có cùng `fileHash` -> Request thứ 2 phải trả về mã `409 Conflict`.
   * **Test Gating & RBAC**:
     * Tài khoản `STUDENT` gọi `/admin/resources/:id/approve` -> Bị chặn `403 FORBIDDEN_ROLE`.
     * Tài khoản `MODERATOR` gọi `/admin/resources/:id/approve` -> Trả về `200 OK`, kiểm tra bảng `AuditLog` có bản ghi mới.
   * **Test Full-Text Search**: Tạo 3 tài liệu mẫu ("Giải thuật Dijkstra C++", "Cơ sở dữ liệu BCNF", "Lập trình mạng") -> Tìm kiếm từ khóa "Dijkstra" chỉ trả về đúng tài liệu số 1.
3. **End-to-End Test tải file**:
   * Kiểm tra liên kết Presigned URL tải file hoạt động với storage MinIO giả lập trong Docker.

---

## 7. PHÂN TÍCH RỦI RO KỸ THUẬT & BIỆN PHÁP PHÒNG NGỪA

| Rủi ro Kỹ thuật | Mức độ | Biện pháp Phòng ngừa & Xử lý |
|---|:---:|---|
| **File mồ côi (Orphaned Files trên S3)**: Client xin presigned URL nhưng không bao giờ hoàn tất `POST /resources`. | Trung bình | Đặt S3 Lifecycle Rule trên bucket: Tự động xóa các file trong thư mục tạm sau 24h nếu không có bản ghi tương ứng được xác nhận trong cơ sở dữ liệu. |
| **Giả mạo SHA-256 Hash**: Client cố tình gửi `fileHash` giả mạo để vượt qua bước chống trùng. | Thấp | Ở giai đoạn MVP chấp nhận hash từ client. Giai đoạn mở rộng: Thiết lập S3 Event Notification hoặc lambda worker tính toán hash thực tế của file trên storage sau khi upload. |
| **Spam presigned URL**: Kẻ tấn công gọi liên tục endpoint upload gây nghẽn S3 key. | Cao | Gắn middleware `checkQuota` hoặc áp dụng Rate Limit (tối đa 10 lần xin URL upload/giờ đối với mỗi user). |
| **Xung đột CORS khi upload trực tiếp từ Browser lên S3/MinIO**: Trình duyệt chặn upload vì thiếu cấu hình CORS trên bucket. | Cao | Khởi tạo cấu hình CORS cho bucket S3 trong script khởi động: Cho phép method `PUT`, `GET` từ `http://localhost:5173`. |

---

## 8. CÁC QUYẾT ĐỊNH QUAN TRỌNG CẦN XÁC NHẬN TRƯỚC KHI THỰC HIỆN

Trước khi bắt tay vào triển khai mã nguồn, xin xác nhận 3 điểm kỹ thuật quan trọng sau:

1. **Khởi tạo Bucket MinIO/S3**:
   * Trong `docker-compose.yml`, dịch vụ storage hiện đang dùng image `zenko/cloudserver:latest` (Scality). Image này có thể chưa tự động tạo sẵn bucket `devstudy-uploads` khi khởi động.
   * *Đề xuất*: Thêm một service container ngắn hạn `createbuckets` chạy `aws-cli` / `mc` (MinIO Client) trong docker-compose để tự động tạo bucket và set CORS policy khi chạy `docker compose up`. Bạn có đồng ý với đề xuất này?
2. **Cơ chế tải file cho Khách vãng lai (Guest)**:
   * Theo yêu cầu: *"Guest được xem, nhưng tải file yêu cầu đăng nhập requireAuth"*.
   * *Đề xuất*: Với request của Guest, trường `downloadUrl` sẽ trả về `null` kèm thuộc tính `requireAuth: true` để Frontend hiển thị pop-up mở modal đăng nhập. Bạn có muốn cho phép Guest tải thử giới hạn (ví dụ 1 file/ngày) hay chặn hoàn toàn việc tải file của Guest?
3. **Cơ chế xử lý khi trùng lặp tài liệu (`409 Conflict`)**:
   * Khi phát hiện tài liệu có cùng `fileHash` đã tồn tại trên hệ thống, API nên:
     * **Lựa chọn A (Khuyến nghị)**: Trả về lỗi `409 Conflict` kèm thông báo *"Tài liệu này đã tồn tại trên hệ thống"* và dẫn link tới tài liệu gốc.
     * **Lựa chọn B**: Tự động liên kết người đóng góp vào danh sách cộng tác viên của tài liệu hiện có.

---

## 9. LỘ TRÌNH CÁC BƯỚC THỰC HIỆN CHI TIẾT

```mermaid
flowchart LR
    Step1[1. Mở rộng Prisma Schema & Migration FTS] --> Step2[2. Cài đặt AWS SDK & Viết S3 Config]
    Step2 --> Step3[3. Cập nhật Shared Zod Schemas]
    Step3 --> Step4[4. Viết Service & Controller Resources]
    Step4 --> Step5[5. Viết Controller Admin Moderation & AuditLog]
    Step5 --> Step6[6. Viết Integration Tests Vitest & Kiểm thử]
```

* **Bước 1**: Mở rộng `apps/api/prisma/schema.prisma`, chạy `prisma migrate dev` và cấu hình trigger / generated column cho `search_vector`.
* **Bước 2**: Cài đặt `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`, tạo `apps/api/src/config/s3.ts` và `apps/api/src/services/s3.service.ts`.
* **Bước 3**: Đồng bộ các Schema Zod mới vào `packages/shared/src/schemas/resources.ts`.
* **Bước 4**: Xây dựng module `apps/api/src/modules/resources/` (Routes, Controller, Service).
* **Bước 5**: Xây dựng module `apps/api/src/modules/admin/admin-resources.*` kết nối AuditLog.
* **Bước 6**: Viết bộ test `resources.test.ts` để nghiệm thu toàn bộ 4 tiêu chí đề ra.
