# KẾ HOẠCH TRIỂN KHAI (IMPLEMENTATION PLAN)
## Thiết kế lại Khoá học Trực tuyến theo mô hình CodeLearn.io

**Dự án:** DevStudy Hub (`d:\WPH\Webcntt`)  
**Phạm vi:** Nâng cấp hệ thống Khoá học (`Course → Section → Lesson`) từ mô hình xem bài đơn giản sang **Không gian Học tập Tương tác kiểu CodeLearn.io** với đầy đủ 6 loại nội dung (`THEORY`, `VIDEO`, `DOCUMENT`, `SLIDE`, `QUIZ`, `CODING`), chấm code tự động qua Judge0 + Live Preview Web (HTML/CSS/JS), và lộ trình triển khai 2 giai đoạn.

---

## 1. MỤC TIÊU & TIÊU CHÍ NGHIỆM THU (ACCEPTANCE CRITERIA)

| Mã | Nhóm chức năng | Tiêu chí Nghiệm thu |
|:---:|---|---|
| **CL-01** | **Giao diện 2 chế độ** | Trang Giới thiệu khoá học (`/courses/:id`) giữ mô tả, đề cương theo chương, đăng ký/nút **"Vào học ngay"**, đánh giá, chứng nhận & AI Learning Path. Khi bấm vào học sẽ mở **Không gian Học tập toàn màn hình** (`/courses/:id/learn/:lessonId?`) gồm thanh tiến độ tổng, sidebar Chương/Bài bên trái và vùng học tập/IDE bên phải. |
| **CL-02** | **6 loại bài học trong từng Chương** | Mỗi `Section` (Chương) chứa các `Lesson` xếp tuần tự theo 6 loại `LessonType`: `THEORY` (Lý thuyết Markdown), `VIDEO` (Video bài giảng), `DOCUMENT` (PDF/DOCX inline), `SLIDE` (Slide PDF/PPTX), `QUIZ` (Câu hỏi thuật toán/logic/web), `CODING` (Thực hành lập trình). Bài `THEORY`/`VIDEO` có thể đính kèm thêm tài liệu phụ (`LessonAttachment`). |
| **CL-03** | **Đọc PDF / DOCX / Slide nội tuyến** | Tệp PDF/DOCX/Slide lưu trên S3/MinIO được stream cùng origin qua API (`GET /api/v1/courses/:id/lessons/:lessonId/asset`), hiển thị trực tiếp bằng PDF `<iframe>` và `mammoth` (có sanitize chống XSS) mà không cần tải về, chạy mượt trên cả `localhost` lẫn `ngrok`. |
| **CL-04** | **Bài tập Lý thuyết / Logic (`QUIZ`)** | Học viên làm bài trắc nghiệm nhiều câu (hỗ trợ code block trong đề), nộp bài qua `POST /api/v1/courses/:id/lessons/:lessonId/quiz-submit`, nhận điểm chi tiết + giải thích từng câu; đạt **≥ 70%** tự động đánh dấu hoàn thành bài (`LessonProgress`). |
| **CL-05** | **Thực hành Lập trình (`CODING`) kiểu CodeLearn** | Màn hình chia đôi (trái: đề bài, ví dụ, ràng buộc, gợi ý; phải: `MonacoCodeEditor` + kết quả). Hỗ trợ 2 chế độ:<br>1. **`ALGORITHM` (Judge0)**: chọn ngôn ngữ (C++/Python/Java/JS), nút **Chạy thử** (test công khai) & **Nộp bài** (test công khai + test ẩn); pass **100%** tự động hoàn thành bài.<br>2. **`WEB` (HTML/CSS/JS)**: editor 3 tab + khung **Live Preview `<iframe>` sandbox** trực tiếp trên trình duyệt + kiểm tra tiêu chí hoàn thành. |
| **CL-06** | **Tiến độ học tập & Chứng nhận** | Học viên đã ghi danh nhảy tự do giữa các bài trong khoá; hiển thị `%` tiến độ theo từng Chương và toàn khoá, đồng bộ DB (`Enrollment.progress`, `LessonProgress`), tự cấp `Certificate` khi đạt 100%. |
| **CL-07** | **Quản trị soạn khoá học (Giai đoạn 2)** | Admin/Giảng viên có giao diện quản lý Chương, tạo/sửa/sắp xếp đủ 6 loại bài học, upload nhiều tệp PDF/DOCX/Slide/Video, soạn câu hỏi Quiz và bộ Test Cases công khai/ẩn. |

---

## 2. KIẾN TRÚC TỔNG THỂ & LUỒNG XỬ LÝ

```mermaid
flowchart LR
    subgraph FE["Frontend (@devstudy/web)"]
        CD["/courses/:id\nTrang Giới thiệu & Đề cương"]
        LW["/courses/:id/learn/:lessonId\nCodeLearn Workspace"]
        SB["Sidebar Chương & Tiến độ"]
        PV["Content Pane\nTheory / Video / PDF-DOCX / Slide / Quiz"]
        IDE["Split-Screen Coding Pane\nMonaco Editor + Test Runner / Web Preview"]
        CD -->|"Vào học ngay"| LW
        LW --- SB
        LW --- PV
        LW --- IDE
    end

    subgraph API["Backend (@devstudy/api)"]
        CR["courses.routes.ts\n/api/v1/courses/:id/lessons/:lessonId/*"]
        AS["Asset Stream\nGET .../asset"]
        QZ["Quiz Grader\nPOST .../quiz-submit"]
        EX["Code Runner & Grader\nPOST .../code-run & .../code-submit"]
        PR["Progress & Certificate\nPOST .../complete"]
        CR --> AS
        CR --> QZ
        CR --> EX
        CR --> PR
    end

    subgraph INFRA["Hạ tầng"]
        PG[(PostgreSQL\nCourse/Section/Lesson\nQuiz/Coding/Submission)]
        S3[(S3 / MinIO\nPDF/DOCX/Slide/Video)]
        J0["Judge0 Sandbox\nC++ / Python / Java / JS"]
    end

    PV -->|Inline Stream| AS --> S3
    PV -->|Submit Quiz| QZ --> PG
    IDE -->|Run / Submit| EX --> J0
    EX --> PG
    PR --> PG
```

---

## 3. THIẾT KẾ CƠ SỞ DỮ LIỆU (PRISMA — ADDITIVE, KHÔNG PHÁ DỮ LIỆU CŨ)

Bổ sung vào `apps/api/prisma/schema.prisma` (migration mới dạng additive, giữ nguyên 100% các khoá học & bài học cũ):

1. **Enum mới**:
   - `LessonType`: `THEORY` | `VIDEO` | `DOCUMENT` | `SLIDE` | `QUIZ` | `CODING` (mặc định `THEORY` cho bản ghi cũ).
   - `CodingMode`: `ALGORITHM` | `WEB`.
2. **Mở rộng `model Lesson`**:
   - Thêm cột `lessonType LessonType @default(THEORY)`.
   - Thêm cột `slideKey String?`, `slideUrl String?`.
   - Thêm quan hệ:
     - `attachments LessonAttachment[]` (nhiều file PDF/DOCX/Slide đính kèm trên cùng 1 bài).
     - `quizQuestions LessonQuizQuestion[]` (danh sách câu hỏi cho bài `QUIZ`).
     - `codingExercise LessonCodingExercise?` (cấu hình đề bài, starter code, test cases cho bài `CODING`).
     - `submissions LessonSubmission[]` (lịch sử nộp Quiz / Code của từng học viên).
3. **Các bảng mới**:
   - `LessonAttachment` (`lesson_attachments`): `id`, `lessonId`, `title`, `fileKey`, `fileUrl`, `fileType` (`PDF`/`DOCX`/`SLIDE`/`OTHER`), `fileSize`, `orderIndex`.
   - `LessonQuizQuestion` (`lesson_quiz_questions`): `id`, `lessonId`, `orderIndex`, `prompt`, `codeSnippet`, `options` (`Json` — mảng đáp án), `correctIndex` (`Int` — **không trả về client trước khi nộp**), `explanation`.
   - `LessonCodingExercise` (`lesson_coding_exercises`): `id`, `lessonId` (`@unique`), `mode` (`ALGORITHM` | `WEB`), `problemMarkdown`, `allowedLanguages` (`String[]`), `starterCodeByLang` (`Json` — map `cpp`/`python`/`java`/`javascript` hoặc `html`/`css`/`js`), `testCases` (`Json` — mảng `{ id, input, expectedOutput, isHidden, description }`), `hints` (`String[]`), `timeLimitSec`, `memoryLimitKb`.
   - `LessonSubmission` (`lesson_submissions`): `id`, `userId`, `lessonId`, `kind` (`QUIZ` | `CODING`), `language`, `sourceCode`, `answersJson`, `passedTests`, `totalTests`, `score`, `passed` (`Boolean`), `resultJson`, `createdAt`.

---

## 4. THIẾT KẾ API BACKEND (`apps/api/src/modules/courses/`)

| Method & Endpoint | Quyền | Chức năng |
|---|---|---|
| `GET /api/v1/courses/:id` | `optionalAuth` | Trả về khoá học, các Chương (`Section`), danh sách `Lesson` kèm `lessonType`, `done`, số bài hoàn thành theo từng chương. |
| `GET /api/v1/courses/:id/lessons/:lessonId/access` | `optionalAuth` + `requireLessonAccess` | Trả chi tiết bài học theo `lessonType`: `contentMarkdown`, `videoUrl`, `attachments`, `quizQuestions` (**đã ẩn `correctIndex`**), `codingExercise` (**chỉ trả test công khai + tổng số test ẩn**), và `lastSubmission` gần nhất của user. |
| `GET /api/v1/courses/:id/lessons/:lessonId/asset` | `optionalAuth` + `requireLessonAccess` | Stream trực tiếp tệp đính kèm (`?attachmentId=...` hoặc `attachmentKey`/`slideKey`) từ S3/MinIO với `Content-Disposition: inline`, đúng `Content-Type` (`application/pdf`, `.docx`, ...), cùng origin. |
| `POST /api/v1/courses/:id/lessons/:lessonId/quiz-submit` | `requireAuth` + `requireEnrollment` | Chấm bài `QUIZ` phía server, lưu `LessonSubmission`, trả điểm + đáp án đúng + giải thích; nếu `score >= 70` tự gọi `completeLesson` cập nhật `LessonProgress` & `Enrollment.progress` (tự cấp `Certificate` nếu đạt 100%). |
| `POST /api/v1/courses/:id/lessons/:lessonId/code-run` | `requireAuth` + `requireEnrollment` + `rateLimit` | Chạy code của học viên với **test công khai** (hoặc custom stdin) qua `executeInJudge0` (chế độ `ALGORITHM`), trả stdout/stderr/thời gian/bộ nhớ/Pass-Fail từng test công khai. Không lưu làm bài nộp chính thức. |
| `POST /api/v1/courses/:id/lessons/:lessonId/code-submit` | `requireAuth` + `requireEnrollment` + `rateLimit` | Chấm code với **toàn bộ test công khai + test ẩn** (hoặc xác nhận kết quả Web check cho `mode: WEB`), lưu `LessonSubmission`; nếu pass **100%** tự động đánh dấu hoàn thành bài (`LessonProgress`). |

---

## 5. KẾ HOẠCH TRIỂN KHAI THEO 2 GIAI ĐOẠN

### GIAI ĐOẠN 1 — DB/API, Không gian Học tập CodeLearn & Seed Dữ liệu Mẫu (Ưu tiên triển khai trước)

| STT | Thành phần / File dự kiến tác động | Mô tả công việc |
|:---:|---|---|
| **1.1** | `apps/api/prisma/schema.prisma`<br>`apps/api/prisma/migrations/20261205_add_codelearn_course_modules/` | Thêm enum `LessonType`, `CodingMode`; mở rộng `Lesson`; thêm 4 bảng `LessonAttachment`, `LessonQuizQuestion`, `LessonCodingExercise`, `LessonSubmission`; tạo migration SQL + `down.sql`. |
| **1.2** | `packages/shared/src/schemas/courses.ts` | Cập nhật `LessonSchema`, `LessonDetailSchema` và bổ sung Zod schemas cho Quiz submit, Coding run/submit, TestCase result, Web starter code; rebuild `@devstudy/shared`. |
| **1.3** | `apps/api/src/modules/courses/{courses.routes.ts,courses.controller.ts,courses.service.ts}` | Bổ sung 4 endpoint mới (`asset` stream, `quiz-submit`, `code-run`, `code-submit`), cập nhật `getCourse` & `getLessonAccess` (tuyệt đối không lộ `correctIndex` và test ẩn). Tái sử dụng `executeInJudge0` và `getS3Object`. |
| **1.4** | `apps/web/src/features/courses/api/queries.ts` | Bổ sung hooks `useSubmitLessonQuiz`, `useRunLessonCode`, `useSubmitLessonCode` và helper đọc stream tài liệu bài học. |
| **1.5** | `apps/web/src/pages/CourseLearnPage.tsx`<br>`apps/web/src/app/routes.tsx` *(hoặc router hiện tại)*<br>`apps/web/src/pages/CourseDetailPage.tsx` | Tạo route mới `/courses/:id/learn` và `/courses/:id/learn/:lessonId`; thêm nút **"Vào học ngay"** / **"Tiếp tục học"** trên `CourseDetailPage.tsx` dẫn vào không gian học tập mới. |
| **1.6** | `apps/web/src/features/courses/components/learn/`<br>• `CourseLearnSidebar.tsx`<br>• `LessonDocumentViewer.tsx`<br>• `LessonQuizPanel.tsx`<br>• `LessonCodingWorkspace.tsx`<br>• `WebLivePreviewPane.tsx` | Xây 5 component chuyên biệt:<br>- Sidebar Chương/Bài có icon theo loại & thanh `%` từng chương.<br>- Inline PDF/DOCX/Slide viewer (dùng lại `mammoth` + sanitizer).<br>- Giao diện làm bài Quiz + chấm điểm + xem giải thích.<br>- Split-screen Coding IDE tái sử dụng `MonacoCodeEditor` + bảng kết quả từng test case.<br>- Trình chạy HTML/CSS/JS với sandbox `iframe srcDoc` (cô lập `sandbox="allow-scripts"`). |
| **1.7** | `apps/api/prisma/seed-courses.ts` *(hoặc `seed.ts`)* | Seed tối thiểu **2 khoá học mẫu chuẩn CodeLearn** (1 khoá **Cấu trúc dữ liệu & Thuật toán C++/Python** và 1 khoá **Lập trình Web Frontend HTML/CSS/JS**) với đầy đủ các Chương chứa: Lý thuyết, Video, Giáo trình PDF/DOCX mẫu, Slide, Quiz và bài Coding có test công khai + test ẩn. |
| **1.8** | Tests & Verification | Kiểm thử build 4 workspaces, boundary check, unit tests Web và integration tests API cho luồng `quiz-submit`, `code-run`, `code-submit`, `asset` stream & cấp `Certificate` 100%. |

---

### GIAI ĐOẠN 2 — Trình Soạn thảo Khoá học cho Admin / Giảng viên (Triển khai sau khi nghiệm thu Giai đoạn 1)

| STT | Thành phần / File dự kiến tác động | Mô tả công việc |
|:---:|---|---|
| **2.1** | `packages/shared/src/schemas/courses.ts`<br>`apps/api/src/modules/courses/*` | Mở rộng API `POST/PATCH /api/v1/lecturer/courses/:id/sections/:sectionId/lessons` hỗ trợ tạo/cập nhật `lessonType`, danh sách `attachments`, `quizQuestions`, `codingExercise` và presign upload cho PDF/DOCX/Slide/Video. |
| **2.2** | `apps/web/src/features/courses/components/CourseBuilderModal.tsx` *(nâng cấp từ `CreateCourseModal` & `LecturerCourseModal`)* | Giao diện tạo/chỉnh sửa Chương & 6 loại Bài học, upload nhiều file PDF/DOCX/Slide/Video trực tiếp qua `/s3` proxy, trình soạn thảo câu hỏi Quiz (thêm/xoá lựa chọn, chọn đáp án đúng, giải thích) và trình soạn bài Coding (starter code + bảng Test Cases công khai/ẩn). |
| **2.3** | Tests & Verification | Kiểm thử phân quyền RBAC (Admin/Lecturer tạo & sửa khoá, Student bị chặn `403`), upload tài liệu & xuất bản khoá học end-to-end. |

---

## 6. PHÂN TÍCH RỦI RO & BIỆN PHÁP GIẢM THIỂU

| Rủi ro | Mức độ | Biện pháp Giảm thiểu |
|---|:---:|---|
| **Lộ đáp án Quiz hoặc Test Case ẩn qua API `lesson/access`** | **Cao** | Lọc bỏ hoàn toàn `correctIndex` và các test case có `isHidden: true` ở tầng service trước khi trả JSON; chỉ chấm trên server. |
| **XSS khi render HTML từ DOCX (`mammoth`) hoặc bài tập Web (`HTML/CSS/JS`)** | **Cao** | Áp dụng `sanitizePreviewHtml` cho output DOCX; với `WebLivePreviewPane`, render trong `<iframe sandbox="allow-scripts" srcDoc={...}>` (KHÔNG cấp `allow-same-origin` để cô lập hoàn toàn cookie/token của trang chính). |
| **Tải nặng Judge0 khi chạy nhiều test case trong 1 lần `code-submit`** | **Trung bình** | Giới hạn tối đa 10 test case / bài, gắn `rateLimit` trên `code-run` & `code-submit`, chạy tuần tự hoặc song song có kiểm soát (concurrency = 2), fallback báo lỗi rõ ràng nếu Judge0 container chưa bật. |
| **Ảnh hưởng ngược tới các bài test `courses.test.ts` hiện có** | **Trung bình** | Mọi cột mới trên `Lesson` đều có giá trị mặc định (`@default(THEORY)`) hoặc nullable; giữ nguyên route & response contract của `GET /courses/:id`, `POST /complete`, `LecturerCourseModal`. |
| **Lock file `query_engine-windows.dll.node` trên Windows khi chạy `prisma generate`** | **Thấp** | Nhắc tạm dừng `npm run dev` trước khi chạy `prisma generate` sau migration. |
