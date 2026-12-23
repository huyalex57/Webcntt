# KẾ HOẠCH TRIỂN KHAI (IMPLEMENTATION PLAN)
## Kết nối Giao diện Khoá học Frontend với Backend API Thực tế, Học tập qua S3 Presigned URL, Tiến độ / Chứng nhận 100% & Quản trị Giảng viên / Moderator — Epic #53

**Dự án:** DevStudy Hub (`d:\WPH\Webcntt`)  
**Tham chiếu:** Workflow §1.2, §4, §5.3 & Business Flow §5.1, §6.1, §7.2  
**Nguyên tắc triển khai:** Ưu tiên thay đổi nhỏ nhất (Minimal Changes — bám sát pattern đã áp dụng thành công ở module `resources`), loại bỏ hoàn toàn dữ liệu mock/`localStorage` cho `enrollments`, không viết/sửa mã nguồn ứng dụng khi chưa duyệt kế hoạch.

---

## 1. LÀM RÕ YÊU CẦU & TIÊU CHÍ NGHIỆM THU (ACCEPTANCE CRITERIA)

| Mã | Tiêu chí Nghiệm thu | Giải pháp Kỹ thuật Bảo đảm |
|:---:|---|---|
| **AC-01** | Danh sách khoá học, chi tiết đề cương, tiến độ học và chứng nhận đồng bộ hoàn toàn với PostgreSQL (F5 không mất tiến độ, xoá bỏ `localStorage` enrollments) | Xoá bỏ `DEFAULT_ENROLLMENTS`, `loadJSON`/`saveJSON('enrollments')` trong `features/courses/api/queries.ts`. Toàn bộ trạng thái đọc từ `GET /api/v1/courses`, `GET /api/v1/courses/:id`, `GET /api/v1/enrollments/me`, `GET /api/v1/certificates/:code`. Đồng bộ `authReady` + `user?.id` vào `queryKey` để khi F5 trang (đợi `/auth/refresh` khôi phục access token in-memory) không bị cache nhầm dữ liệu Guest từ middleware `optionalAuth`. |
| **AC-02** | Học viên chưa mua chỉ mở được bài `isFreePreview = true`; học viên có `Enrollment` xem được toàn bộ bài giảng và đánh dấu hoàn thành từng bài | `SyllabusAccordion.tsx` phân biệt rõ nhãn **"Học thử miễn phí"** vs **"Yêu cầu đăng ký"** (hoặc trạng thái **✓ Đã hoàn thành**). Khi chọn bài học hợp lệ, `useLessonAccess(courseId, lessonId)` gọi `GET /api/v1/courses/:id/lessons/:lessonId/access` lấy S3 Presigned GET URL ngắn hạn (`videoUrl`, `attachmentUrl`) và `contentMarkdown`. Nút hoàn thành bài gọi `POST /api/v1/courses/:id/lessons/:lessonId/complete`, tự động cập nhật thanh `%` tiến độ và sinh `Certificate` khi đạt `100%`. |
| **AC-03** | `LECTURER` (cả `FREE` và `PREMIUM`) tạo được khoá học `DRAFT`, thêm Section/Lesson, upload video qua Presigned PUT URL và gửi duyệt `PENDING`; `MODERATOR`/`ADMIN` duyệt hoặc từ chối trên `AdminPage` | Dùng `canCreateCourse(session)` (`role === 'LECTURER' \|\| role === 'ADMIN'`, không chặn theo `plan`). Giảng viên quản lý khoá học ngay trên tab **"Khoá học giảng dạy"** + Modal biên tập đề cương tại `CoursesPage.tsx`. `AdminPage.tsx` bổ sung khối **"Hàng đợi duyệt khoá học (PENDING)"** gọi `/api/v1/admin/courses` với thao tác Duyệt (`PUBLISHED`) / Từ chối kèm Modal nhập lý do (`REJECTED`). |
| **AC-04** | Kiểm tra trên trình duyệt (`http://localhost:5173`) không có lỗi đỏ ở Console | Tuân thủ chặt kiểu dữ liệu `@devstudy/shared`, xử lý đầy đủ trạng thái loading/empty/error (401/403/404/409), hỗ trợ `VITE_USE_MOCK === 'true'` fallback an toàn cho unit tests hiện hữu, không để warning React key/uncontrolled input hay lỗi CORS khi phát video/upload S3. |

---

## 2. KIẾN TRÚC LUỒNG TƯƠNG TÁC FRONTEND ↔ BACKEND ↔ S3

```mermaid
sequenceDiagram
    autonumber
    actor Stu as Học viên / Guest
    actor Lec as Giảng viên (LECTURER)
    actor Mod as Moderator / Admin
    participant FE as React SPA (TanStack Query)
    participant API as Express API (/api/v1)
    participant S3 as MinIO / S3 Storage

    rect rgb(240, 248, 255)
    note over Lec,S3: 1. Luồng Giảng viên Soạn thảo & Gửi duyệt
    Lec->>FE: Mở Quản lý khoá học -> Tạo khoá học mới
    FE->>API: POST /lecturer/courses (DRAFT)
    Lec->>FE: Thêm Chương (Section) & chọn file Video/Tài liệu bài giảng
    FE->>API: POST /lecturer/courses/:id/presign-video { fileName, contentType, fileSize }
    API-->>FE: { uploadUrl, fileKey }
    FE->>S3: XMLHttpRequest PUT file trực tiếp (hiển thị % tiến độ)
    FE->>API: POST /lecturer/courses/:id/sections/:sid/lessons { title, videoKey, isFreePreview }
    Lec->>FE: Bấm "Gửi kiểm duyệt"
    FE->>API: PATCH /lecturer/courses/:id/submit -> status = PENDING
    end

    rect rgb(245, 255, 245)
    note over Mod,API: 2. Luồng Kiểm duyệt trên AdminPage
    Mod->>FE: Mở /admin -> Hàng đợi duyệt khoá học (PENDING)
    FE->>API: GET /admin/courses?status=PENDING
    Mod->>FE: Bấm Duyệt (hoặc Từ chối + nhập lý do)
    FE->>API: PATCH /admin/courses/:id/approve (hoặc /reject)
    end

    rect rgb(255, 250, 240)
    note over Stu,S3: 3. Luồng Học thử / Mua lẻ / Học tập & Nhận Chứng nhận 100%
    Stu->>FE: Tìm kiếm (debounced), lọc category/level, phân trang tại /courses
    FE->>API: GET /courses?q=...&category=...&level=...&page=...
    Stu->>FE: Mở /courses/:id -> Click bài học thử (hoặc bài trả phí khi đã Enrolled)
    FE->>API: GET /courses/:id/lessons/:lessonId/access
    API-->>FE: { videoUrl (Presigned 15p), attachmentUrl, contentMarkdown, done }
    Stu->>FE: Bấm "Đánh dấu hoàn thành bài học"
    FE->>API: POST /courses/:id/lessons/:lessonId/complete { completed: true }
    API-->>FE: { enrollment: { progress: 100, certificateCode }, certificate }
    Stu->>FE: Xem Modal Chứng nhận & Sao chép link /certificates/:code
    end
```

---

## 3. THIẾT KẾ CHI TIẾT TỪNG HẠNG MỤC TRIỂN KHAI

### 3.1. Đồng bộ trạng thái Auth khởi tạo khi F5 (`AuthContext.tsx`) — Thay đổi siêu nhỏ
- **Vấn đề gốc**: Hiện tại khi F5 trang, `AuthProvider` khởi tạo `user` từ `session-user` ngay lập tức nhưng `inMemoryAccessToken` trong `api-client.ts` bằng `null` cho tới khi `POST /auth/refresh` hoàn tất. Với các endpoint gắn `optionalAuth` như `GET /api/v1/courses/:id`, nếu gọi ngay lập tức khi chưa có `accessToken`, Backend sẽ trả `200 OK` dưới tư cách **Guest** (`isEnrolled: false`, `done: false`) và TanStack Query sẽ giữ cache này.
- **Giải pháp nhỏ nhất**: Bổ sung biến boolean `isAuthReady` trong `AuthContext.tsx` (`true` ngay nếu `USE_MOCK` hoặc không có `session-user`; ngược lại chuyển sang `true` trong `.finally()` của `POST /auth/refresh` lúc khởi động). Các query phụ thuộc phiên đăng nhập (`useCourse`, `useCoursesPaginated`, `useEnrollments`) dùng `enabled: isAuthReady && ...` và đưa `user?.id ?? 'guest'` vào `queryKey`.

---

### 3.2. Tầng API & TanStack Query Hooks (`apps/web/src/features/courses/api/queries.ts`)
Loại bỏ toàn bộ `loadJSON`/`saveJSON('enrollments')` và `DEFAULT_ENROLLMENTS`, chuyển sang `apiClient` / `apiClientWithMeta` (giữ nhánh `VITE_USE_MOCK === 'true'` tương tự `features/resources/api/queries.ts` để không làm gãy unit tests offline):

1. **Danh sách & Chi tiết Khoá học**:
   - `CourseQueryFilter`: `{ q?: string; category?: string; level?: string; sort?: string; page?: number; limit?: number; cursor?: string }`.
   - `useCourses(filter?: CourseQueryFilter | string)`: Hỗ trợ cả chuỗi `q` cũ (để `HomePage.tsx` và `DashboardPage.tsx` giữ nguyên không lỗi) lẫn object `CourseQueryFilter`, gọi `GET /courses?...` trả `Course[]`.
   - `useCoursesPaginated(filter: CourseQueryFilter, enabled = true)`: Gọi `apiClientWithMeta<Course[]>('/courses?...')` trả `{ items: Course[]; meta?: ApiResponseMeta }` phục vụ phân trang trên `CoursesPage.tsx`.
   - `useCourse(id: string, enabled = true)`: Gọi `GET /courses/:id` trả `CourseDetailResponse` (`Course & { enrollment?: Enrollment | null }`).

2. **Học tập, Tiến độ, Đánh giá & Chứng nhận**:
   - `useEnrollments(enabled = true)`: Gọi `GET /enrollments/me` trả `Enrollment[]` (mỗi phần tử đã đính kèm `course`, `progress`, `completedLessonIds`, `certificateIssued`, `certificateCode`).
   - `useLessonAccess(courseId: string, lessonId: string | null, enabled = true)`: Gọi `GET /courses/${courseId}/lessons/${lessonId}/access` trả `LessonDetail` (`videoUrl`, `attachmentUrl`, `contentMarkdown`, `done`, `presignedExpiresIn`). Đặt `staleTime: 10 * 60 * 1000` (nhỏ hơn TTL 15 phút của S3 Presigned URL).
   - `useCompleteLesson(courseId: string)`: Mutation `POST /courses/${courseId}/lessons/${lessonId}/complete` (`{ completed?: boolean }`). Khi thành công invalidate `['course', courseId]`, `['enrollments']`, `['lesson-access', courseId, lessonId]`.
   - `useCourseRatings(courseId: string)` & `useRateCourse(courseId: string)`: `GET /courses/${courseId}/ratings` & `POST /courses/${courseId}/ratings` (`{ rating, comment }`), invalidate `['course', courseId]`, `['course-ratings', courseId]`, `['courses']`, `['courses-paginated']`.
   - `useCertificateByCode(code: string | null)`: `GET /certificates/${code}` để hiển thị chi tiết và xác thực chứng nhận.
   - `useCreateCourseOrder()`: Mutation `POST /orders` với `{ itemType: 'COURSE', courseId, couponCode?, provider? }` trả `Order` (`{ orderId, orderCode, finalAmount, status, checkoutUrl }`).

3. **Hooks cho Giảng viên (`LECTURER` / `ADMIN`)**:
   - `useLecturerCourses(enabled = true)`: `GET /lecturer/courses`
   - `useCreateCourse()`: `POST /lecturer/courses`
   - `useUpdateCourse()`: `PATCH /lecturer/courses/:id`
   - `useAddCourseSection(courseId)` / `useDeleteCourseSection(courseId)`: `POST` & `DELETE /lecturer/courses/:id/sections...`
   - `useAddCourseLesson(courseId)` / `useDeleteCourseLesson(courseId)`: `POST` & `DELETE /lecturer/courses/:id/sections/:sectionId/lessons` & `/lessons/:lessonId`
   - `usePresignCourseVideo(courseId)`: `POST /lecturer/courses/:id/presign-video` (kết hợp tái sử dụng hàm `uploadFileToPresignedUrl` qua `XMLHttpRequest` có thanh `%` upload).
   - `useSubmitCourse()`: `PATCH /lecturer/courses/:id/submit` (invalidate cả `['lecturer-courses']` và `['admin-courses']`).

4. **Hooks cho Kiểm duyệt (`MODERATOR` / `ADMIN`)**:
   - `useAdminCourses(status = 'PENDING', enabled = true)`: `GET /admin/courses?status=${status}`
   - `useApproveCourse()`: `PATCH /admin/courses/:id/approve`
   - `useRejectCourse()`: `PATCH /admin/courses/:id/reject` (`{ reason }`)

---

### 3.3. Cập nhật Giao diện Khám phá & Học tập (`CoursesPage.tsx`, `CourseDetailPage.tsx`, `SyllabusAccordion.tsx`)

1. **`CoursesPage.tsx`**:
   - **Tìm kiếm Debounced (`300ms`)**: Tách `searchInput` (hiển thị tức thì khi gõ) và `debouncedQ` (sau `300ms` mới gọi Backend và reset `page = 1`).
   - **Bộ lọc Server-side & Phân trang**: Lọc theo danh mục (`category`), trình độ (`level`: Tất cả / `BEGINNER` / `INTERMEDIATE` / `ADVANCED`), sắp xếp (`rating` / `students` / `price-asc` / `newest`) và dùng component `<Pagination />` có sẵn dựa trên `meta.total` & `PAGE_SIZE = 6`.
   - **Chế độ Giảng viên (`canCreateCourse(session)`)**: Hiển thị nút `+ Tạo khoá học mới` trên `PageHeader` và thanh `<Tabs />` chuyển giữa **"Tất cả khoá học"** và **"Khoá học giảng dạy (của tôi)"** (hiển thị trạng thái `DRAFT` / `PENDING` / `PUBLISHED` / `REJECTED` kèm `rejectionReason` nếu bị từ chối, nút **Biên tập đề cương & Video** và nút **Gửi duyệt**).

2. **`SyllabusAccordion.tsx`**:
   - Giữ prop tương thích `highlightedLessonId?: string | null` (để tương thích hoàn toàn với `LearningPathTimeline` từ nhánh AI Learning Path).
   - Bổ sung props: `isEnrolled?: boolean`, `activeLessonId?: string | null`, `completingLessonId?: string | null`, `onSelectLesson?: (lesson: Lesson) => void`, `onToggleComplete?: (lesson: Lesson, nextDone: boolean) => void`.
   - Hiển thị rõ trên từng bài học:
     - Nếu `isEnrolled`: hiển thị trạng thái `✓ Đã hoàn thành` (nút toggle hoàn thành) hoặc `Vào học`; click mở bài giảng.
     - Nếu **chưa** `isEnrolled`:
       - Bài có `isFreePreview || free`: gắn `<Badge color="green">Học thử miễn phí</Badge>`, cho phép click xem ngay.
       - Bài trả phí: gắn `<Badge color="amber">Yêu cầu đăng ký</Badge>` (biểu tượng khoá), khi click hiển thị toast hướng dẫn đăng ký khoá học.

3. **`CourseDetailPage.tsx`**:
   - **Trình phát Bài giảng (`LessonPlayerCard`)**: Khi người dùng chọn một bài học hợp lệ (hoặc tự động chọn bài học thử đầu tiên / bài chưa hoàn thành đầu tiên nếu đã Enrolled), gọi `useLessonAccess(course.id, selectedLessonId)` để:
     - Phát video qua thẻ `<video controls src={lessonDetail.videoUrl} />` (Presigned URL S3 ngắn hạn) nếu có `videoUrl`.
     - Hiển thị nút tải tài liệu đính kèm (`attachmentUrl`) nếu có.
     - Hiển thị nội dung bài đọc (`contentMarkdown`) rõ ràng, dễ đọc.
     - Nếu đã Enrolled: nút **"✓ Đánh dấu hoàn thành bài học"** (hoặc bỏ đánh dấu) ngay dưới bài giảng, cập nhật tức thì thanh `%` tiến độ và mở `CertificateModal` ngay khi chạm mốc `100%`!
   - **Tương thích AI Learning Path (`LearningPathTimeline`)**: Giữ nguyên state `highlightedLessonId` và vị trí slot trên đề cương để không xung đột khi hợp nhất nhánh AI Learning Path.
   - **Khu vực Đánh giá & Nhận xét (`CourseReviewsSection`)**:
     - Hiển thị danh sách đánh giá từ `GET /api/v1/courses/:id/ratings`.
     - Nếu học viên `isEnrolled`: hiển thị form chọn sao (`1–5 ★`) và nhập nhận xét gọi `useRateCourse(course.id)`, tự động cập nhật điểm sao trung bình trên tiêu đề khoá học.
   - **Nút "Đăng ký ngay — Mua lẻ"**:
     - Chưa đăng nhập $\rightarrow$ chuyển `/login` kèm `state: { redirect: '/courses/' + c.id }`.
     - Đã đăng nhập $\rightarrow$ gọi `useCreateCourseOrder()` (`POST /api/v1/orders` với `itemType: 'COURSE'`). Nếu đơn `0đ` (`status === 'PAID'`) $\rightarrow$ vào học ngay; nếu `status === 'PENDING'` $\rightarrow$ điều hướng sang luồng Checkout (chi tiết xác nhận ở Mục 6).

---

### 3.4. Cập nhật `MyCoursesPage.tsx`, `DashboardPage.tsx` & Chứng nhận Hoàn thành (`CertificateModal`)
1. **`MyCoursesPage.tsx`**:
   - Đọc trực tiếp từ `const { data: enrollments = [], isLoading } = useEnrollments(Boolean(user))` (sử dụng `e.course` do Backend trả về để không bị sót khoá học ở trang 2+ của danh sách khoá học).
   - Hiển thị chính xác `%` tiến độ, `completedLessons / totalLessons`, trạng thái chứng nhận.
   - Khi `e.progress === 100` hoặc `e.certificateIssued` và có `e.certificateCode`: bấm **"Xem chứng nhận"** mở `<CertificateModal />` hiển thị trang trọng tên học viên, tên khoá học, giảng viên, ngày cấp, mã định danh thật (`CERT-...`) và nút **"Sao chép link xác thực"** (`${window.location.origin}/certificates/${e.certificateCode}`).
2. **`DashboardPage.tsx` (Sửa 3 dòng tối thiểu)**:
   - Đổi `const enrollments = useEnrollments()` sang `const { data: enrollments = [] } = useEnrollments(Boolean(user))` và lấy danh sách khoá đang học từ `enrollments` để đồng bộ PostgreSQL và không lỗi kiểu TypeScript.

---

### 3.5. Giao diện Quản trị Giảng viên & Kiểm duyệt Moderator/Admin
1. **Modal Tạo & Quản lý Khoá học cho Giảng viên (`LecturerCourseModal.tsx`)**:
   - Tích hợp gọn trong `features/courses/components/LecturerCourseModal.tsx` (mở từ `CoursesPage.tsx`):
     - **Bước 1 — Thông tin chung (`DRAFT`)**: Tạo mới hoặc cập nhật tiêu đề, mô tả, danh mục (`COURSE_CATEGORIES`), trình độ (`BEGINNER`/`INTERMEDIATE`/`ADVANCED`), học phí, giá gốc, thời lượng dự kiến, số bài Lab, tags.
     - **Bước 2 — Đề cương & Upload Video S3**: Thêm/xoá Chương (`Section`), thêm/xoá Bài học (`Lesson`) với cờ **"Cho phép học thử miễn phí (`isFreePreview`)"**, nội dung tóm tắt Markdown, và chọn tệp Video/PDF/ZIP (`<= 500MB`) để xin Presigned PUT URL (`POST /lecturer/courses/:id/presign-video`) $\rightarrow$ upload trực tiếp lên S3 kèm thanh `%` tiến độ $\rightarrow$ gắn `videoKey`/`attachmentKey` vào bài học.
     - **Bước 3 — Gửi kiểm duyệt**: Nút **"Gửi kiểm duyệt (`PENDING`)"** (yêu cầu tối thiểu 1 chương & 1 bài học), khoá chỉnh sửa trong lúc đang `PENDING`.
2. **Hàng đợi Duyệt Khoá học trên `AdminPage.tsx`**:
   - Bổ sung Card **"Hàng đợi duyệt khoá học (PENDING)"** ngay dưới/cạnh Hàng đợi duyệt tài liệu cho `MODERATOR` và `ADMIN` (`useAdminCourses('PENDING', allowed)`).
   - Mỗi khoá chờ duyệt hiển thị: Tên khoá học (link xem thử đề cương & video qua quyền preview của Moderator tại `/courses/:id`), tên Giảng viên, danh mục, trình độ, giá bán, số chương/bài học.
   - Nút **Duyệt** (`useApproveCourse` $\rightarrow$ `PUBLISHED`) và nút **Từ chối** (mở Modal nhập lý do tối thiểu 5 ký tự $\rightarrow$ `useRejectCourse` $\rightarrow$ `REJECTED`).

---

## 4. DANH SÁCH FILE TÁC ĐỘNG DỰ KIẾN (MINIMAL CHANGES)

| STT | Đường dẫn File | Thao tác | Mô tả ngắn gọn |
|:---:|---|:---:|---|
| **1** | `apps/web/src/features/auth/AuthContext.tsx` | **Sửa nhỏ** | Bổ sung cờ `isAuthReady` để tránh race condition gọi API `optionalAuth` khi F5 trang trước khi refresh token hoàn tất. |
| **2** | `apps/web/src/features/courses/api/queries.ts` | **Cập nhật** | Chuyển toàn bộ hooks sang `apiClient`/`apiClientWithMeta`, xoá bỏ `localStorage` enrollments, thêm hooks bài giảng, đánh giá, chứng nhận, giảng viên & kiểm duyệt. |
| **3** | `apps/web/src/features/courses/components/SyllabusAccordion.tsx` | **Cập nhật** | Hiển thị nhãn Học thử miễn phí vs Yêu cầu đăng ký, trạng thái hoàn thành từng bài, hỗ trợ click mở bài giảng & giữ prop `highlightedLessonId`. |
| **4** | `apps/web/src/features/courses/components/CertificateModal.tsx` | **Tạo mới** | Modal hiển thị Chứng nhận hoàn thành khoá học kèm mã thật `certificate.code` & nút copy link xác thực `/certificates/:code`. |
| **5** | `apps/web/src/features/courses/components/LecturerCourseModal.tsx` | **Tạo mới** | Modal tạo `DRAFT`, biên tập Section/Lesson, upload video/tài liệu qua S3 Presigned PUT URL và gửi duyệt `PENDING` cho `LECTURER`/`ADMIN`. |
| **6** | `apps/web/src/features/courses/components/index.ts` | **Sửa nhỏ** | Export thêm `CertificateModal` và `LecturerCourseModal`. |
| **7** | `apps/web/src/pages/CoursesPage.tsx` | **Cập nhật** | Tìm kiếm debounced `300ms`, lọc category/level, phân trang Backend và tab Quản lý khoá học cho Giảng viên. |
| **8** | `apps/web/src/pages/CourseDetailPage.tsx` | **Cập nhật** | Tích hợp trình xem bài giảng/video Presigned URL, nút hoàn thành từng bài, khu vực đánh giá sao & nhận xét, nút tạo đơn hàng thật `POST /api/v1/orders`. |
| **9** | `apps/web/src/pages/MyCoursesPage.tsx` | **Cập nhật** | Đồng bộ từ `GET /api/v1/enrollments/me`, mở `CertificateModal` kèm copy link khi đạt `100%`. |
| **10** | `apps/web/src/pages/DashboardPage.tsx` | **Sửa nhỏ** | Đồng bộ cú pháp `useEnrollments` mới (3 dòng), bỏ phụ thuộc `localStorage`. |
| **11** | `apps/web/src/pages/AdminPage.tsx` | **Cập nhật** | Bổ sung Hàng đợi duyệt khoá học (`PENDING`) + Duyệt / Từ chối kèm Modal nhập lý do cho `MODERATOR`/`ADMIN`. |
| **12** | `apps/web/src/app/router.tsx` *(tuỳ chọn theo Mục 6)* | **Sửa nhỏ** | Gắn thêm route xác thực chứng nhận `/certificates/:code` (và/hoặc `/checkout/:orderId` cầu nối nếu chọn Phương án A). |
| **13** | `apps/web/src/features/courses/__tests__/courses-ui.test.tsx` | **Tạo mới** | Unit/Component tests bằng Vitest + Testing Library cho `SyllabusAccordion`, `CertificateModal` và luồng hiển thị học thử vs khoá trả phí. |

---

## 5. KẾ HOẠCH KIỂM THỬ & PHÂN TÍCH RỦI RO

### 5.1. Kế hoạch Kiểm thử (Testing Strategy)
1. **Kiểm tra Biên dịch & Unit/Component Tests tự động (`@devstudy/web`)**:
   - Chạy `npm run build` đảm bảo `@devstudy/shared`, `@devstudy/api`, `@devstudy/web` không phát sinh bất kỳ lỗi TypeScript hay bundle nào.
   - Viết & chạy Vitest (`npm run test --workspace=@devstudy/web`) cho:
     - `SyllabusAccordion`: Chưa đăng ký chỉ cho phép click bài `isFreePreview = true` và chặn bài trả phí ("Yêu cầu đăng ký"); khi `isEnrolled = true` cho phép mở mọi bài và bấm nút hoàn thành từng bài.
     - `CertificateModal`: Hiển thị đúng mã `certificate.code` và sao chép đúng URL `/certificates/:code`.
     - Đảm bảo 16 unit tests hiện có của `@devstudy/web` vẫn pass 100%.
2. **Kịch bản Nghiệm thu E2E trên Trình duyệt (`http://localhost:5173` khi bật PostgreSQL + Redis + MinIO)**:
   - **Bước 1 (Guest / Student chưa mua)**: Vào `/courses`, thử tìm kiếm debounced, lọc trình độ/danh mục, chuyển trang. Mở khoá học trả phí $\rightarrow$ mở bài "Học thử miễn phí" phát/xem được nội dung, click bài trả phí bị chặn đúng thông báo; kiểm tra Console `0` lỗi đỏ.
   - **Bước 2 (Giảng viên & Moderator)**: Chuyển sang tài khoản `LECTURER · Free` (`tuan.tm@hust.edu.vn`), tạo khoá học `DRAFT`, thêm 1 Chương + 2 Bài học (1 bài học thử, 1 bài trả phí có upload video `.mp4` qua Presigned PUT URL), bấm **Gửi duyệt (`PENDING`)**. Chuyển sang `MODERATOR` (`mod@devstudy.edu.vn`), vào `/admin` duyệt khoá học $\rightarrow$ quay lại `/courses` thấy khoá học xuất hiện công khai.
   - **Bước 3 (Mua khoá học, Tiến độ, Đánh giá & Chứng nhận)**: Đăng nhập `STUDENT` (`huy.nd@edu.vn`), vào khoá học đã đăng ký (`c1` hoặc khoá vừa mua), đánh dấu hoàn thành từng bài $\rightarrow$ bấm **F5 tải lại trang** kiểm tra `%` tiến độ và các dấu `✓` được giữ nguyên từ PostgreSQL. Khi đạt `100%` (hoặc kiểm tra khoá `c7` trong `/my-courses`), bấm **Xem chứng nhận**, kiểm tra mã `CERT-...` và link xác thực `/certificates/:code`, gửi đánh giá `5 ★`.

---

### 5.2. Phân tích Rủi ro & Biện pháp Giảm thiểu

| Rủi ro | Mức độ | Biện pháp Giảm thiểu |
|---|:---:|---|
| **Mất trạng thái `isEnrolled` / `done` khi nhấn F5 ở trang `/courses/:id` do `AuthProvider` chưa kịp refresh access token in-memory** | **Cao** | Thêm cờ `isAuthReady` trong `AuthContext` và đưa `user?.id ?? 'guest'` vào `queryKey`. Chỉ kích hoạt query khi `isAuthReady === true`, đảm bảo request đầu tiên sau F5 luôn mang `Bearer token` hợp lệ. |
| **Rò rỉ cache TanStack Query khi bấm dropdown "Demo: đổi vai trò" trên Header** | **Trung bình** | Mọi query cá nhân hoá (`enrollments`, `course`, `lesson-access`, `lecturer-courses`, `admin-courses`) đều gắn `user?.id ?? 'guest'` trong `queryKey` để tự động tách biệt cache theo từng tài khoản. |
| **S3 Presigned GET URL của video bài giảng hết hạn sau 15 phút khi học viên treo tab lâu** | **Trung bình** | Cấu hình `staleTime: 10 * 60 * 1000` cho `useLessonAccess` và gắn `onError` trên thẻ `<video>` kèm nút "Tải lại phiên phát video" (`refetch()`) để tự xin URL mới mượt mà, không văng lỗi đỏ ra Console. |
| **Lỗi CORS khi trình duyệt `PUT` trực tiếp video lên MinIO/S3 hoặc phát `<video>`** | **Trung bình** | Backend `apps/api/src/config/s3.ts` đã cấu hình sẵn `PutBucketCorsCommand` cho `http://localhost:5173` và tắt CRC32 checksum mặc định; phía FE dùng `XMLHttpRequest` chỉ gửi đúng header `Content-Type` khớp với lúc ký Presigned PUT URL. |
| **Xung đột code khi merge với nhánh AI Learning Path (`LearningPathTimeline`) hoặc Issue FE-Subscription** | **Thấp** | Giữ nguyên prop `highlightedLessonId` trên `SyllabusAccordion.tsx`, đóng gói gọn UI mới vào các component độc lập (`CertificateModal.tsx`, `LecturerCourseModal.tsx`) và giới hạn tối đa số dòng sửa trên `router.tsx`. |

---

## 6. QUYẾT ĐỊNH QUAN TRỌNG CẦN BẠN XÁC NHẬN TRƯỚC KHI CODE

Để đảm bảo khớp nối trơn tru với **Issue FE-Subscription** sắp tới mà không vượt phạm vi, bạn xác nhận giúp tôi **2 điểm nhỏ** sau:

1. **Hành vi sau khi bấm "Đăng ký ngay — Mua lẻ" (`POST /api/v1/orders` trả về đơn `PENDING`)**:
   - Hiện tại trong `router.tsx` chưa có trang `/checkout/:orderId` (thuộc Issue FE-Subscription).
   - **Phương án A (Khuyến nghị)**: Vẫn điều hướng chuẩn sang `/checkout/:orderId` và tạo sẵn một trang cầu nối gọn nhẹ `CheckoutPage.tsx` (hiển thị thông tin đơn `PENDING`, hỗ trợ áp Coupon & nút "Giả lập thanh toán Sandbox" gọi `/api/v1/payments/sandbox/simulate` ở môi trường dev) để luồng **Mua khoá học $\rightarrow$ Mở khoá bài giảng $\rightarrow$ Học 100% nhận chứng nhận** chạy thông suốt ngay trong Issue này; sau đó Issue FE-Subscription sẽ mở rộng tiếp trên cùng trang đó.
   - **Phương án B**: Chỉ gọi `POST /api/v1/orders` rồi điều hướng sang `/checkout/:orderId` (hoặc `/pricing?orderId=...`), để toàn bộ giao diện trang Checkout cho Issue FE-Subscription làm sau.

2. **Trang công khai xác thực chứng nhận `/certificates/:code`**:
   - Khi học viên bấm "Sao chép link xác thực `/certificates/:code`" trong Modal Chứng nhận và mở link đó trên trình duyệt (`http://localhost:5173/certificates/:code`):
   - **Phương án A (Khuyến nghị)**: Thêm luôn route công khai `/certificates/:code` (`CertificateVerifyPage.tsx` gọi `GET /api/v1/certificates/:code`) để link sao chép mở ra xem & xác thực được ngay trên trình duyệt mà không bị 404.
   - **Phương án B**: Chỉ làm `CertificateModal` trong `MyCoursesPage` / `CourseDetailPage` và nút copy link, chưa thêm route `/certificates/:code` vào `router.tsx`.
