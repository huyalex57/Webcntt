# KẾ HOẠCH TRIỂN KHAI (IMPLEMENTATION PLAN)
## Backend REST API Khoá học Trả phí, Bảo mật Bài giảng S3, Tiến độ / Chứng nhận 100%, Giảng viên & Kiểm duyệt (Epic #53)

**Dự án:** DevStudy Hub (`d:\WPH\Webcntt`)  
**Tham chiếu:** Workflow §1.2, §4, §5.3, §7 & Business Flow §5.1, §6.1  
**Nguyên tắc triển khai:** Ưu tiên thay đổi nhỏ nhất (Minimal Changes), tái sử dụng tối đa tầng CSDL Prisma, Redis, S3 Client, `AuditLog` và bộ middleware hiện có; không viết/sửa mã nguồn ứng dụng khi chưa duyệt kế hoạch.

---

## 1. MỤC TIÊU & TIÊU CHÍ NGHIỆM THU (ACCEPTANCE CRITERIA)

| Mã | Tiêu chí Nghiệm thu | Giải pháp Kỹ thuật Bảo đảm |
|:---:|---|---|
| **AC-01** | Người dùng chưa có `Enrollment` bị chặn `403 ENROLLMENT_REQUIRED` khi truy cập bài trả phí, nhưng xem được bài `isFreePreview = true` | Tách rõ chế độ kiểm tra: tại `GET .../lessons/:lessonId/access`, nếu `lesson.isFreePreview === true` (và khoá học `PUBLISHED`) thì mở cho cả Guest và User chưa mua; nếu `isFreePreview === false` thì bắt buộc có `Enrollment` (hoặc là `instructorId` / `MODERATOR` / `ADMIN`), trả `401` nếu chưa đăng nhập và `403 ENROLLMENT_REQUIRED` nếu chưa ghi danh. |
| **AC-02** | Hoàn thành 100% số bài tự động sinh `Certificate` tra cứu hợp lệ tại `/api/v1/certificates/:code` | Trong `prisma.$transaction`, ghi `LessonProgress` (`@@unique([enrollmentId, lessonId])`), đếm thực tế `completedLessons / totalLessons`. Khi đạt `100%` (`totalLessons > 0` và `course.certificate === true`), tự động tạo bản ghi `Certificate` với mã duy nhất (`CERT-YYYY-XXXXXXXX`) một cách idempotent. |
| **AC-03** | `LECTURER` (cả `FREE` và `PREMIUM`) tạo/sửa/gửi duyệt được khoá học của chính mình; không sửa được khoá của giảng viên khác (chống IDOR) | Nhóm `/api/v1/lecturer/courses` chỉ gắn `requireAuth` + `requireRole('LECTURER', 'ADMIN')` (**không** gắn `requirePlan(PREMIUM)`). Mọi thao tác đọc nháp/sửa/xoá/upload video/gửi duyệt đều kiểm tra `course.instructorId === req.user.userId || req.user.role === 'ADMIN'`, trả `403 FORBIDDEN` nếu vi phạm. |
| **AC-04** | Duyệt / Từ chối của `MODERATOR` / `ADMIN` lưu vết đầy đủ trong `AuditLog` và xoá cache Redis | `PATCH /api/v1/admin/courses/:id/approve` và `reject` cập nhật trạng thái khoá học cùng lúc với `tx.auditLog.create` (`COURSE_APPROVE` / `COURSE_REJECT`) trong một transaction nguyên tử, sau đó xoá key cache Redis `courses:popular:v1`. |

---

## 2. KIẾN TRÚC LUỒNG XỬ LÝ & PHÂN QUYỀN

```mermaid
sequenceDiagram
    autonumber
    actor Lec as Giảng viên (LECTURER)
    actor Mod as Kiểm duyệt (MODERATOR/ADMIN)
    actor Stu as Học viên / Guest
    participant API as Express API (/api/v1)
    participant S3 as S3 Storage
    participant Redis as Redis Cache
    participant DB as PostgreSQL (Prisma)

    rect rgb(240, 248, 255)
    note over Lec,DB: 1. Luồng Giảng viên Tạo khoá học & Gửi duyệt
    Lec->>API: POST /lecturer/courses (DRAFT)
    Lec->>API: POST /lecturer/courses/:id/presign-video
    API-->>Lec: S3 Presigned PUT URL (courses/{courseId}/...)
    Lec->>S3: PUT binary video/tài liệu
    Lec->>API: POST /lecturer/courses/:id/sections & lessons (videoKey, isFreePreview)
    Lec->>API: PATCH /lecturer/courses/:id/submit
    API->>DB: Kiểm tra >= 1 bài học -> Cập nhật status = PENDING
    end

    rect rgb(245, 255, 245)
    note over Mod,DB: 2. Luồng Kiểm duyệt Khoá học
    Mod->>API: PATCH /admin/courses/:id/approve (hoặc /reject kèm reason)
    API->>DB: Transaction: status = PUBLISHED/REJECTED + ghi AuditLog
    API->>Redis: DEL courses:popular:v1
    end

    rect rgb(255, 250, 240)
    note over Stu,DB: 3. Luồng Học thử, Học bài trả phí & Tự động cấp Chứng nhận 100%
    Stu->>API: GET /courses/:id/lessons/:lessonId/access
    API->>DB: Kiểm tra isFreePreview hoặc Enrollment
    alt Chưa có Enrollment & bài trả phí
        API-->>Stu: 403 ENROLLMENT_REQUIRED (hoặc 401 nếu Guest)
    else Hợp lệ (isFreePreview hoặc đã có Enrollment)
        API->>S3: Ký GetObjectCommand ngắn hạn (15 phút)
        API-->>Stu: Trả videoUrl presigned + contentMarkdown
    end
    Stu->>API: POST /courses/:id/lessons/:lessonId/complete
    API->>DB: Transaction: Upsert LessonProgress -> Tính progress % -> Nếu 100% sinh Certificate
    Stu->>API: GET /certificates/:code (Tra cứu công khai)
    API-->>Stu: Thông tin xác thực Chứng nhận hợp lệ
    end
```

---

## 3. THIẾT KẾ CHI TIẾT ENDPOINTS & MIDDLEWARE

### 3.1. Chuẩn hoá Middleware `apps/api/src/middlewares/requireEnrollment.ts`

Hiện file `requireEnrollment.ts` đã có khung cơ bản. Cần tinh chỉnh nhỏ để phục vụ chính xác cả 2 ngữ cảnh mà không mở hổng bảo mật:
1. **Hỗ trợ định danh khoá học linh hoạt (`id` hoặc `slug`)**: Tra cứu khoá học bằng `OR: [{ id: paramCourseId }, { slug: paramCourseId }]` và gán `courseId` chuẩn (CUID) vào `req.enrollmentAccess.courseId`.
2. **Tách bạch 2 chế độ kiểm tra**:
   - `requireEnrollment` *(mặc định — nghiêm ngặt)*: Dùng cho `POST .../complete` và `POST .../ratings`. Bắt buộc đã đăng nhập (`req.user`) và có bản ghi `Enrollment` hợp lệ (hoặc `instructorId` / `ADMIN` tuỳ endpoint; lưu ý với `complete` và `ratings` tầng service kiểm tra có `Enrollment` thực sự). Tuyệt đối **không** cho qua chỉ vì bài học có `isFreePreview = true`.
   - `requireLessonAccess` *(chế độ xem bài giảng)*: Dùng cho `GET /api/v1/courses/:id/lessons/:lessonId/access`. Cho phép qua nếu `lesson.isFreePreview === true` (trên khoá `PUBLISHED`), hoặc có `Enrollment`, hoặc là `instructorId` / `MODERATOR` / `ADMIN`.

---

### 3.2. Danh mục đầy đủ các REST Endpoints

#### A. Nhóm Công khai & Học viên (`/api/v1/courses`, `/api/v1/enrollments`, `/api/v1/certificates`)

| Method | Endpoint | Middleware | Xử lý chi tiết |
|:---:|---|---|---|
| `GET` | `/api/v1/courses` | `optionalAuth` | • Tìm kiếm `q` (theo `title`, `description`, `category`, `tags`), lọc `category`, `level`, sắp xếp `sort` (`popular`/`students`, `rating`, `price-asc`, `newest`).<br/>• Chỉ trả các khoá `status = 'PUBLISHED'`.<br/>• Phân trang: Hỗ trợ cả `cursor` (`cursor`, `limit`) và offset (`page`, `limit`), trả kèm `meta: { page, limit, total, cursor, hasNext }`.<br/>• **Redis Cache**: Khi truy vấn danh sách mặc định/phổ biến không kèm bộ lọc cá nhân và chưa đăng nhập (hoặc tách phần danh sách khoá học phổ biến), đọc/ghi key `courses:popular:v1` (TTL 120s). Nếu user đã đăng nhập, gắn thêm cờ `isEnrolled` cho từng khoá. |
| `GET` | `/api/v1/courses/:id` | `optionalAuth` | • Tìm theo `id` hoặc `slug`. Nếu chưa `PUBLISHED`, chỉ `instructorId` / `MODERATOR` / `ADMIN` được xem (người khác nhận `404 COURSE_NOT_FOUND`).<br/>• Trả thông tin khoá học + danh sách `Section` / `Lesson` đã sắp theo `orderIndex` (gồm `id`, `title`, `durationMin`, `isFreePreview`, `done`, `hasVideo`, `hasAttachment` — **ẩn `videoKey`, `attachmentKey` và `contentMarkdown` tại endpoint đề cương**).<br/>• Nếu đã đăng nhập, trả kèm trạng thái `isEnrolled` và chi tiết `enrollment` hiện tại. |
| `GET` | `/api/v1/courses/:id/lessons/:lessonId/access` | `optionalAuth`, `requireLessonAccess` | • Cho phép học thử nếu `isFreePreview = true`; bài trả phí bắt buộc đã đăng nhập + có `Enrollment` (hoặc `instructorId`/`MODERATOR`/`ADMIN`).<br/>• Nếu bài học có `videoKey`, ký S3 Presigned GET URL thời hạn ngắn (15 phút = 900s, không ép `attachment` để phát video trực tiếp). Nếu có `attachmentKey`, ký Presigned GET URL tải tài liệu đính kèm.<br/>• Trả về `{ lesson, videoUrl, attachmentUrl, contentMarkdown, expiresIn, done }`. |
| `POST` | `/api/v1/courses/:id/lessons/:lessonId/complete` | `requireAuth`, `requireEnrollment` | • Kiểm tra bài học thuộc đúng khoá học `:id` và người dùng có `Enrollment`.<br/>• Trong `prisma.$transaction`:<br/>  1) `upsert` vào `LessonProgress` theo `enrollmentId_lessonId`.<br/>  2) Đếm `totalLessons` của khoá học và `completedLessons` thực tế của `enrollmentId`.<br/>  3) Tính `progress = totalLessons > 0 ? Math.min(100, Math.round((completedLessons / totalLessons) * 100)) : 0`.<br/>  4) Nếu `progress === 100` (`totalLessons > 0` & `course.certificate === true`) và chưa có chứng nhận: tạo bản ghi `Certificate` (`code: CERT-YYYY-XXXXXXXX`) + bật `certificateIssued = true`, `completedAt = now`.<br/>• Trả về `{ enrollment, certificate }`. |
| `GET` | `/api/v1/courses/:id/ratings` | Public | • Danh sách đánh giá sao & nhận xét của học viên trên khoá học. |
| `POST` | `/api/v1/courses/:id/ratings` | `requireAuth`, `requireEnrollment`, `validateBody` | • Bắt buộc học viên thực sự có `Enrollment` (chặn giảng viên tự đánh giá khoá của mình).<br/>• Trong `$transaction`: `upsert` `CourseRating` (`courseId_userId`, `rating: 1..5`, `comment`), tính lại `_avg.rating` và `_count.rating` cập nhật vào `Course`, xoá cache Redis `courses:popular:v1`. |
| `GET` | `/api/v1/enrollments/me` | `requireAuth` | • Trả danh sách toàn bộ `Enrollment` của user kèm `%` tiến độ, `completedLessons`, `totalLessons`, `certificateIssued`, `certificateCode` và thông tin khoá học. |
| `GET` | `/api/v1/certificates/:code` | Public | • Tra cứu công khai chứng nhận theo mã `code` (không phân biệt hoa/thường khi nhập mã, chuẩn hoá `.trim().toUpperCase()`). Trả thông tin người nhận, tên khoá học, giảng viên, ngày cấp; nếu không có trả `404 CERTIFICATE_NOT_FOUND`. |

---

#### B. Nhóm Giảng viên Quản lý Khoá học (`/api/v1/lecturer/courses`)
Bảo vệ toàn nhóm bằng: `requireAuth` $\rightarrow$ `requireRole('LECTURER', 'ADMIN')`.  
Mọi thao tác trên `:id` đều qua hàm bảo vệ `assertCourseOwnerOrAdmin(courseId, userId, role)` để chống IDOR (`403 FORBIDDEN` nếu sửa khoá của giảng viên khác).

| Method | Endpoint | Xử lý chi tiết |
|:---:|---|---|
| `GET` | `/api/v1/lecturer/courses` | Danh sách các khoá học do chính giảng viên tạo (mọi trạng thái `DRAFT`, `PENDING`, `PUBLISHED`, `REJECTED`). |
| `POST` | `/api/v1/lecturer/courses` | Validate `CreateCourseBodySchema`, sinh `slug` duy nhất, tạo khoá học ở trạng thái `DRAFT`. |
| `PATCH` | `/api/v1/lecturer/courses/:id` | Validate `UpdateCourseBodySchema`, cập nhật thông tin khoá học (chặn sửa khi đang `PENDING` chờ duyệt, trừ `ADMIN`). |
| `POST` | `/api/v1/lecturer/courses/:id/sections` | Thêm chương học mới (`orderIndex` tự động nối tiếp nếu không truyền). |
| `PATCH` | `/api/v1/lecturer/courses/:id/sections/:sectionId` | Cập nhật tiêu đề / thứ tự `orderIndex` của chương học (đối chiếu `section.courseId === course.id`). |
| `DELETE` | `/api/v1/lecturer/courses/:id/sections/:sectionId` | Xoá chương học thuộc khoá học của mình. |
| `POST` | `/api/v1/lecturer/courses/:id/sections/:sectionId/lessons` | Thêm bài học mới vào chương (`title`, `durationMin`, `orderIndex`, `isFreePreview`, `videoKey`, `videoUrl`, `attachmentKey`, `contentMarkdown`). Kiểm tra tiền tố `videoKey` thuộc `courses/${courseId}/` nếu có truyền `videoKey`. |
| `PATCH` | `/api/v1/lecturer/courses/:id/lessons/:lessonId` | Cập nhật nội dung / cờ học thử / `videoKey` của bài học (đối chiếu bài học thuộc khoá `:id`). |
| `DELETE` | `/api/v1/lecturer/courses/:id/lessons/:lessonId` | Xoá bài học thuộc khoá học của mình. |
| `POST` | `/api/v1/lecturer/courses/:id/presign-video` | Validate `LessonPresignUploadBodySchema` (`video/mp4`, `video/webm`, `application/pdf`, `application/zip`, $\le 500\text{MB}$), trả `{ uploadUrl, fileKey, bucket, expiresIn }` với key `courses/${courseId}/${userId}/...`. |
| `PATCH` | `/api/v1/lecturer/courses/:id/submit` | Kiểm tra khoá học có ít nhất 1 `Section` và 1 `Lesson`; chuyển trạng thái từ `DRAFT` / `REJECTED` $\rightarrow$ `PENDING` và xoá `rejectionReason` cũ. |

---

#### C. Nhóm Kiểm duyệt Moderator / Admin (`/api/v1/admin/courses`)
Bảo vệ toàn nhóm bằng: `requireAuth` $\rightarrow$ `requireRole('MODERATOR', 'ADMIN')`.

| Method | Endpoint | Xử lý chi tiết |
|:---:|---|---|
| `GET` | `/api/v1/admin/courses` | Lọc theo `status` (mặc định `PENDING`), sắp xếp ưu tiên đơn gửi duyệt để xử lý hàng đợi. |
| `PATCH` | `/api/v1/admin/courses/:id/approve` | Trong `$transaction`: chuyển `status = 'PUBLISHED'`, `rejectionReason = null`, lưu `reviewedById`, `reviewedAt` và ghi `AuditLog` (`action: 'COURSE_APPROVE'`, `resource: 'Course'`). Xoá cache Redis `courses:popular:v1`. |
| `PATCH` | `/api/v1/admin/courses/:id/reject` | Validate `RejectCourseBodySchema` (`reason` tối thiểu 5 ký tự). Trong `$transaction`: chuyển `status = 'REJECTED'`, lưu `rejectionReason`, `reviewedById`, `reviewedAt` và ghi `AuditLog` (`action: 'COURSE_REJECT'`, kèm `reason` trong `metadata`). Xoá cache Redis. |

---

## 4. DANH SÁCH FILE CẦN TẠO / SỬA & THỨ TỰ THỰC HIỆN (MINIMAL CHANGES)

| Thứ tự | Đường dẫn File | Thao tác | Nội dung thay đổi |
|:---:|---|:---:|---|
| **1** | `packages/shared/src/schemas/courses.ts` | **Sửa nhỏ** | Bổ sung `UpdateSectionBodySchema` và `UpdateLessonBodySchema` (`.partial()` từ schema tạo sẵn), sau đó build lại `@devstudy/shared`. |
| **2** | `apps/api/src/config/s3.ts` | **Sửa nhỏ** | 1) Thêm tham số tuỳ chọn `expiresIn = 300` cho `createPresignedDownloadUrl` (giữ nguyên tương thích 100% với module `resources`).<br/>2) Bổ sung hàm `createPresignedCourseAssetUploadUrl` tạo Presigned PUT URL cho video/tài liệu bài giảng (`courses/${courseId}/${userId}/...`). |
| **3** | `apps/api/src/middlewares/requireEnrollment.ts` | **Sửa** | Tách rõ `requireEnrollment` (bắt buộc Enrollment/Owner/Admin) và `requireLessonAccess` (mở thêm cho bài `isFreePreview = true` và `MODERATOR` xem kiểm duyệt); hỗ trợ khớp khoá học theo cả `id` và `slug`. |
| **4** | `apps/api/src/modules/courses/courses.service.ts` | **Tạo mới** | Toàn bộ business logic của Khoá học, Redis cache `courses:popular:v1`, truy cập bài giảng S3 presigned GET, tính tiến độ `LessonProgress`, phát hành & tra cứu `Certificate`, đánh giá `CourseRating`, CRUD của Giảng viên (chống IDOR) và Kiểm duyệt + `AuditLog`. |
| **5** | `apps/api/src/modules/courses/courses.controller.ts` | **Tạo mới** | Các Express request handlers đồng nhất chuẩn phản hồi `sendSuccess` / `sendError`. |
| **6** | `apps/api/src/modules/courses/courses.routes.ts` | **Tạo mới** | Định nghĩa 5 router tách biệt đúng prefix yêu cầu: `coursesRouter`, `enrollmentsRouter`, `certificatesRouter`, `lecturerCoursesRouter`, `adminCoursesRouter`. |
| **7** | `apps/api/src/index.ts` | **Sửa nhỏ** | Mount 5 router trên vào `/api/v1/courses`, `/api/v1/enrollments`, `/api/v1/certificates`, `/api/v1/lecturer/courses`, `/api/v1/admin/courses`. |
| **8** | `apps/api/src/__tests__/courses.test.ts` | **Tạo mới** | Bộ Integration Tests toàn diện bằng Vitest + Supertest kiểm chứng toàn bộ tiêu chí nghiệm thu. |

---

## 5. KẾ HOẠCH KIỂM THỬ (TESTING STRATEGY) & EDGE CASES

### 5.1. Kịch bản Integration Tests (`apps/api/src/__tests__/courses.test.ts`)

1. **TC-01 — Danh sách, Tìm kiếm, Phân trang & Redis Cache (`GET /api/v1/courses`)**:
   - Kiểm tra lọc theo `category`, `level`, từ khoá `q`, phân trang `limit` + `cursor` / `page`; xác nhận khoá `PENDING` / `DRAFT` không lọt ra danh sách công khai; kiểm tra key `courses:popular:v1` được lưu trên Redis.
2. **TC-02 — Học thử Miễn phí vs Chặn Bài giảng Trả phí (`GET .../lessons/:lessonId/access`)**:
   - Guest (chưa đăng nhập) và Student chưa mua khoá học gọi bài có `isFreePreview = true` $\rightarrow$ `200 OK` nhận được nội dung/link bài giảng.
   - Guest gọi bài `isFreePreview = false` $\rightarrow$ `401 UNAUTHORIZED`.
   - Student đã đăng nhập nhưng chưa có `Enrollment` gọi bài `isFreePreview = false` $\rightarrow$ `403 ENROLLMENT_REQUIRED`.
3. **TC-03 — Giảng viên Free/Premium Tạo khoá học, Chống IDOR & Gửi duyệt (`/api/v1/lecturer/courses`)**:
   - `STUDENT` gói `PREMIUM` gọi `POST /api/v1/lecturer/courses` $\rightarrow$ bị chặn `403 FORBIDDEN_ROLE`.
   - `LECTURER` gói `FREE` tạo khoá học mới (`DRAFT`) $\rightarrow$ xin `presign-video` $\rightarrow$ tạo 1 Section & 2 Lesson (1 free, 1 paid có `videoKey`) $\rightarrow$ thử gửi duyệt khi chưa có bài học (bị chặn `400 COURSE_INCOMPLETE`) và gửi duyệt khi đã đủ bài (`200 OK`, chuyển sang `PENDING`).
   - `LECTURER` thứ 2 cố tình gọi `PATCH` / `POST section` vào khoá của `LECTURER` thứ 1 $\rightarrow$ bị chặn `403 FORBIDDEN` (chống IDOR).
4. **TC-04 — Kiểm duyệt Khoá học & Ghi vết `AuditLog` (`/api/v1/admin/courses`)**:
   - `MODERATOR` lấy hàng đợi `GET /api/v1/admin/courses?status=PENDING` thấy khoá vừa gửi.
   - `MODERATOR` từ chối (`PATCH .../reject` với lý do) $\rightarrow$ `status = REJECTED`, kiểm tra bảng `audit_logs` có bản ghi `action = 'COURSE_REJECT'`.
   - Giảng viên gửi duyệt lại (`PATCH .../submit`) $\rightarrow$ `MODERATOR` phê duyệt (`PATCH .../approve`) $\rightarrow$ `status = PUBLISHED`, kiểm tra `audit_logs` có bản ghi `action = 'COURSE_APPROVE'`, và cache Redis được làm mới.
5. **TC-05 — Theo dõi Tiến độ 100%, Phát hành & Xác thực Chứng nhận Công khai**:
   - Cấp `Enrollment` cho Student trên khoá 2 bài học vừa xuất bản.
   - Gọi `POST .../lessons/:lesson1/complete` $\rightarrow$ `progress = 50%`, `certificateIssued = false`; gọi lặp lại bài 1 lần nữa (kiểm chứng idempotent) $\rightarrow$ vẫn `50%`.
   - Gọi `POST .../lessons/:lesson2/complete` $\rightarrow$ `progress = 100%`, `certificateIssued = true`, nhận mã chứng nhận `code`.
   - Kiểm tra `GET /api/v1/enrollments/me` phản ánh đúng `progress: 100` và `certificateIssued: true`.
   - Guest tra cứu `GET /api/v1/certificates/:code` $\rightarrow$ `200 OK` trả đúng tên học viên, tên khoá học, tên giảng viên; tra cứu mã sai trả `404 CERTIFICATE_NOT_FOUND`.
6. **TC-06 — Đánh giá Khoá học (`POST /api/v1/courses/:id/ratings`)**:
   - Student chưa mua khoá học gửi đánh giá $\rightarrow$ `403 ENROLLMENT_REQUIRED`.
   - Student đã có `Enrollment` gửi đánh giá 5 sao $\rightarrow$ `201`, điểm trung bình `rating` và `ratingCount` của khoá học được cập nhật chính xác.

### 5.2. Các Edge Cases xử lý trong Service
- **Gọi lặp `POST .../complete` nhiều lần trên cùng 1 bài hoặc gọi đồng thời**: Dùng `tx.lessonProgress.upsert` trên `enrollmentId_lessonId` và đếm lại bằng `tx.lessonProgress.count` thay vì cộng `+1`, đồng thời kiểm tra/upsert `Certificate` theo `userId_courseId` và retry nếu mã ngẫu nhiên `code` trùng.
- **Xoá bài học khi đã có học viên hoàn thành một phần**: Nếu khoá có `totalLessons === 0` thì `progress = 0` và không cấp chứng nhận (tránh chia cho `0` sinh `NaN`).
- **Chống gắn chéo `videoKey` của khoá học / giảng viên khác**: Khi giảng viên tạo/sửa `Lesson` có truyền `videoKey`, bắt buộc `videoKey.startsWith(\`courses/${courseId}/\`)`, nếu sai trả `403 FORBIDDEN_FILE_KEY`.
- **Redis tạm mất kết nối**: Mọi thao tác đọc/xoá cache Redis `courses:popular:v1` đều bọc `try/catch` fail-open giống `resources.service.ts`, đảm bảo API không bao giờ lỗi 500 vì sự cố cache.

---

## 6. PHÂN TÍCH RỦI RO KỸ THUẬT & BIỆN PHÁP GIẢM THIỂU

| Rủi ro | Mức độ | Biện pháp Giảm thiểu |
|---|:---:|---|
| **Lộ `videoKey` hoặc nội dung Markdown của bài trả phí trong API chi tiết khoá học** | **Cao** | `GET /api/v1/courses` và `GET /api/v1/courses/:id` chỉ trả metadata đề cương (`id`, `title`, `durationMin`, `isFreePreview`, `done`, `hasVideo`), hoàn toàn không trả `videoKey` hay `contentMarkdown`. Chỉ endpoint `/lessons/:lessonId/access` sau khi vượt qua `requireLessonAccess` mới sinh Presigned URL 15 phút. |
| **Lỗ hổng IDOR khi sửa/xoá Section hoặc Lesson qua URL chế tạo** | **Cao** | Không chỉ kiểm tra `course.instructorId === userId`, mà còn đối chiếu chặt `section.courseId === courseId` và `lesson.section.courseId === courseId` trong cùng truy vấn trước khi `update` / `delete`. |
| **Lạm dụng `isFreePreview` để qua mặt `requireEnrollment` trên endpoint `complete` / `ratings`** | **Cao** | Tách riêng `requireLessonAccess` (cho phép preview trên `GET .../access`) khỏi `requireEnrollment` (nghiêm ngặt yêu cầu `Enrollment` cho `complete` và `ratings`). |
| **Môi trường CI không chạy S3 container trực tiếp** | **Trung bình** | Tương tự `resources.test.ts`, bước ký `getSignedUrl` chạy thuần thuật toán cục bộ không cần mạng S3; kiểm tra `HeadObjectCommand` (`verifyUploadedObject`) có thể bật khi có S3 sống hoặc bỏ qua trong `NODE_ENV === 'test'` khi chưa cấu hình cờ bắt buộc. |

---

## 7. CÁC QUYẾT ĐỊNH QUAN TRỌNG CẦN BẠN XÁC NHẬN

Trước khi bắt đầu viết code, bạn vui lòng xác nhận giúp tôi 2 quyết định nghiệp vụ nhỏ sau:

1. **Chỉnh sửa đề cương khi khoá học đã `PUBLISHED`**:
   - Khi khoá học đang ở `PENDING` (chờ Moderator duyệt): Chặn chỉnh sửa để đảm bảo tính toàn vẹn nội dung đang xét duyệt.
   - Còn khi khoá học đã **`PUBLISHED`**: Bạn muốn:
     - **Phương án A (Đề xuất - Linh hoạt cho MVP)**: Cho phép giảng viên sở hữu tiếp tục cập nhật/thêm bài giảng bổ sung trên khoá đã `PUBLISHED` (giữ nguyên `PUBLISHED` và tự xoá cache Redis), hoặc
     - **Phương án B (Chặt chẽ kiểm duyệt)**: Mọi thao tác thêm/sửa bài giảng trên khoá đã `PUBLISHED` sẽ tự động chuyển khoá về lại `PENDING` chờ Moderator duyệt lại?

2. **Quyền tự đánh giá sao (`POST /api/v1/courses/:id/ratings`) và đánh dấu hoàn thành bài (`POST .../complete`) đối với Chủ khoá học / Admin**:
   - *Đề xuất*: Chủ khoá học (`instructorId`) và `ADMIN`/`MODERATOR` luôn xem được mọi bài giảng tại `GET .../lessons/:lessonId/access` mà không cần `Enrollment`; nhưng riêng **Đánh giá sao (`ratings`)** và **Lưu tiến độ cấp chứng nhận (`complete`)** thì **bắt buộc phải có bản ghi `Enrollment` thực sự** (ngăn giảng viên tự chấm 5 sao cho khoá của mình và tránh lỗi thiếu `enrollmentId` trong bảng `lesson_progress`). Bạn có đồng ý quy tắc này không?
