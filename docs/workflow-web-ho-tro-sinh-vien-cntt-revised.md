# Workflow xây dựng Web hỗ trợ sinh viên CNTT

> Tài liệu mô tả luồng nghiệp vụ (user flow), luồng kỹ thuật (technical flow), thiết kế dữ liệu, API và lộ trình triển khai cho nền tảng học tập CNTT.

---

## 1. Tổng quan

### 1.1. Mục tiêu
Xây dựng một nền tảng web giúp sinh viên CNTT **học – luyện – thi** trên cùng một nơi:

| Nhóm | Tính năng | Quyền truy cập |
|---|---|---|
| Học liệu | Tổng hợp tài liệu miễn phí | Guest (giới hạn) / tài khoản đăng nhập |
| Học liệu | Khoá học online trả phí | `Enrollment` sau mua lẻ hoặc quyền lợi gói (nếu áp dụng) |
| AI | Sinh câu hỏi ôn tập cá nhân hoá | `FREE` (giới hạn) / `PREMIUM` (không giới hạn) |
| Thực hành | Môi trường code C/C++, Python, Java, … | `FREE` (giới hạn tài nguyên) / `PREMIUM` (cao hơn) |
| Thi cử | Giảng viên tạo bài thi lập trình online | `LECTURER` + `PREMIUM` |

### 1.2. Vai trò, trạng thái khách và gói dịch vụ

`GUEST` là trạng thái **chưa đăng nhập**: chỉ truy cập nội dung công khai và không được lưu trong trường `User.role` của cơ sở dữ liệu.

Mỗi tài khoản có đúng một role trong database; role quyết định nhóm thao tác nghiệp vụ, không thay đổi khi người dùng nâng hoặc hạ gói.

| Role trong database | Mô tả |
|---|---|
| `STUDENT` | Sinh viên: học tài liệu, khoá học đã đăng ký, luyện AI, dùng playground và tham gia bài thi khi được mời. |
| `LECTURER` | Giảng viên: có mọi luồng học tập cơ bản, đồng thời tạo/quản lý tài liệu và khoá học của mình. |
| `MODERATOR` | Kiểm duyệt tài liệu và xử lý báo cáo vi phạm nội dung. |
| `ADMIN` | Quản trị người dùng, role, gói dịch vụ, thanh toán, cấu hình và báo cáo hệ thống. |

Gói dịch vụ là thuộc tính độc lập của tài khoản:

| Plan/subscription tier | Đối tượng | Quyền lợi |
|---|---|---|
| `FREE` | `STUDENT` hoặc `LECTURER` | Dùng tính năng cơ bản với quota AI và tài nguyên playground thấp hơn. |
| `PREMIUM` | `STUDENT` hoặc `LECTURER` | Tăng quota AI, tài nguyên playground và mở quyền tạo bài thi cho `LECTURER`. |

Quy tắc nhất quán:

- `PREMIUM` **không cấp role mới**: `STUDENT` Premium không thể tạo khoá học hoặc bài thi.
- `LECTURER` Free vẫn tạo và quản lý tài liệu/khoá học; chỉ `LECTURER` Premium mới tạo bài thi lập trình.
- Quyền học một khoá trả phí được quyết định bởi `Enrollment` (mua lẻ hoặc quyền lợi gói nếu sản phẩm quy định), không suy ra chỉ từ role hay tier.
- Không có subscription, subscription hết hạn hoặc không hoạt động được xử lý như `FREE`.

---

## 2. Công nghệ

### 2.1. Stack đã chọn

| Hạng mục | Công nghệ |
|---|---|
| Ngôn ngữ | TypeScript |
| Frontend | React + Vite |
| Routing | React Router |
| UI/CSS | Tailwind CSS |
| Fetch/cache API | TanStack Query |
| Form | React Hook Form |
| Backend | Node.js + Express 5 |
| API | REST API |
| Database | PostgreSQL |
| ORM | Prisma |
| Auth | JWT + refresh token |
| Validation | Zod |
| Code editor | Monaco Editor |
| Queue | Redis + BullMQ *(giai đoạn sau)* |
| Storage | S3-compatible storage *(giai đoạn sau)* |
| Dev environment | Docker Compose |

### 2.2. Đề xuất bổ sung (stack hiện tại còn thiếu cho một số tính năng)

| Nhu cầu | Đề xuất | Ghi chú |
|---|---|---|
| Chạy code an toàn | **Judge0** (self-host) hoặc sandbox Docker tự dựng (isolate/nsjail/gVisor) | Tuyệt đối **không** chạy code người dùng trực tiếp trên server API |
| Thanh toán | VNPay / MoMo / Stripe | Webhook xác nhận thanh toán |
| Gọi AI | API LLM (Claude/OpenAI/…) qua service riêng | Kèm rate limit + cache |
| Email | Nodemailer + SMTP / Resend | Xác thực email, quên mật khẩu |
| Upload / video | S3-compatible (MinIO khi dev) | Dùng presigned URL |
| Tìm kiếm | PostgreSQL Full-text search → sau này Meilisearch | Tìm tài liệu và khoá học |
| Test | Vitest, Supertest, Playwright | |
| CI/CD | GitHub Actions | |

> **Redis** nên đưa vào sớm hơn dự kiến để phục vụ cache, rate limit và quota; BullMQ có thể đưa vào sau khi cần xử lý tác vụ nền.

---

## 3. Kiến trúc tổng thể

```mermaid
flowchart LR
    U[Người dùng - Browser] -->|HTTPS| FE[React + Vite SPA]
    FE -->|REST + JWT| API[Express 5 API]
    API --> DB[(PostgreSQL)]
    API --> REDIS[(Redis)]
    API -->|presigned URL| S3[(S3 Storage)]
    API -->|enqueue job| Q[BullMQ Queue]
    Q --> W1[Worker: Run Code]
    Q --> W2[Worker: AI Generate]
    Q --> W3[Worker: Chấm bài thi]
    W1 --> SB[Sandbox / Judge0]
    W2 --> LLM[LLM API]
    API --> PAY[Cổng thanh toán]
    PAY -->|webhook| API
```

**Giai đoạn MVP:** có thể chạy đồng bộ (không queue), gọi trực tiếp Judge0/LLM với timeout. Khi tải tăng → chuyển sang BullMQ + worker.

---

## 4. Phân quyền theo role và gói (Feature Gating)

| Tính năng | Guest | `STUDENT` / `LECTURER` Free | `STUDENT` Premium | `LECTURER` Premium | `MODERATOR` / `ADMIN` |
|---|:---:|:---:|:---:|:---:|:---:|
| Xem tài liệu công khai | ✅ (giới hạn) | ✅ | ✅ | ✅ | ✅ |
| Tải tài liệu | ❌ | ✅ | ✅ | ✅ | ✅ |
| Xem mô tả khoá học | ✅ | ✅ | ✅ | ✅ | ✅ |
| Học khoá đã có `Enrollment` | ❌ | ✅ | ✅ | ✅ (khoá của mình) | Theo quyền được cấp |
| AI sinh câu hỏi | ❌ | ✅ ~10 câu/ngày | ✅ không giới hạn + phân tích sâu | ✅ không giới hạn + phân tích sâu | Theo quyền được cấp |
| Code playground | ❌ | ✅ (timeout ngắn, RAM thấp) | ✅ (timeout dài, RAM cao, lưu nhiều file) | ✅ (timeout dài, RAM cao, lưu nhiều file) | Theo quyền được cấp |
| Tham gia bài thi | ❌ | ✅ (khi được mời) | ✅ (khi được mời) | ✅ | Theo quyền được cấp |
| Tạo/quản lý tài liệu, khoá học | ❌ | Chỉ `LECTURER` | ❌ | ✅ | Theo quyền quản trị |
| Tạo bài thi lập trình | ❌ | ❌ | ❌ | ✅ | Theo quyền quản trị |
| Kiểm duyệt tài liệu, xử lý báo cáo | ❌ | ❌ | ❌ | ❌ | ✅ |

Cách triển khai: middleware `requireAuth` → `requireRole(...)` → `requirePlan(...)` → `requireEnrollment(...)` (khi truy cập khoá học) → `checkQuota(feature)` (quota lưu Redis, reset theo ngày). Backend phải kiểm tra các điều kiện này độc lập với việc FE có ẩn/hiện nút hay không.

---

## 5. Workflow theo từng module

### 5.1. Xác thực & tài khoản (Auth)

```mermaid
sequenceDiagram
    participant U as User
    participant FE as React
    participant API as Express
    participant DB as PostgreSQL
    U->>FE: Đăng ký (email, mật khẩu)
    FE->>API: POST /auth/register
    API->>DB: Lưu user (hash argon2/bcrypt)
    API-->>U: Email xác thực
    U->>FE: Đăng nhập
    FE->>API: POST /auth/login
    API-->>FE: accessToken (body, 15 phút) + refreshToken (httpOnly cookie, 7-30 ngày)
    FE->>API: Gọi API kèm Bearer accessToken
    API-->>FE: 401 khi hết hạn
    FE->>API: POST /auth/refresh (cookie)
    API->>DB: Kiểm tra + rotate refresh token
    API-->>FE: accessToken mới
```

**Quy tắc:**
- Access token sống ngắn, lưu trong bộ nhớ (memory) của FE; refresh token lưu **httpOnly + Secure + SameSite cookie**.
- **Refresh token rotation:** mỗi lần refresh cấp token mới, thu hồi token cũ; phát hiện dùng lại token cũ → thu hồi toàn bộ phiên.
- Lưu hash của refresh token trong DB (bảng `RefreshToken`).
- Validate mọi input bằng **Zod** (dùng chung schema giữa FE và BE qua package `shared`).

---

### 5.2. Tổng hợp tài liệu miễn phí

**Luồng người dùng**

```mermaid
flowchart TD
    A[Vào trang Tài liệu] --> B[Lọc theo môn / chủ đề / ngôn ngữ / loại]
    B --> C[Xem chi tiết tài liệu]
    C --> D{Loại nguồn?}
    D -->|Link ngoài| E[Mở link nguồn gốc]
    D -->|File upload| F[Xem trước / tải xuống]
    C --> G[Đánh giá, lưu vào Bộ sưu tập]
    C --> H[Báo cáo vi phạm]
```

**Luồng đóng góp tài liệu**

```mermaid
flowchart LR
    A[User/Giảng viên gửi tài liệu] --> B[Trạng thái PENDING]
    B --> C{Moderator duyệt}
    C -->|Duyệt| D[PUBLISHED]
    C -->|Từ chối| E[REJECTED + gửi lý do]
```

**Điểm chú ý**
- Phân loại: *Giáo trình, Slide, Sách, Video, Bài tập, Đề thi, Cheat-sheet…*
- Gắn **tag/môn học** (Cấu trúc dữ liệu, OOP, CSDL, Mạng máy tính, HĐH, …).
- Chống trùng lặp (hash file hoặc normalize URL).
- Lưu ý bản quyền: có nút báo cáo, quy trình gỡ nội dung.

---

### 5.3. Khoá học trả phí

```mermaid
flowchart TD
    A[Xem danh sách khoá học] --> B[Chi tiết khoá: mô tả, đề cương, đánh giá, học thử]
    B --> C{Đã có Enrollment?}
    C -->|Có| D[Vào học: video, bài đọc, quiz, bài code]
    C -->|Chưa| E[Thêm vào giỏ / Mua ngay / kích hoạt quyền lợi gói]
    E --> F[Tạo Order PENDING]
    F --> G[Chuyển sang cổng thanh toán]
    G --> H[Webhook thanh toán thành công]
    H --> I[Order PAID → tạo Enrollment]
    I --> D
    D --> J[Lưu tiến độ, đánh dấu hoàn thành]
    J --> K[Cấp chứng nhận khi hoàn thành 100%]
```

**Luồng giảng viên tạo khoá học:** Tạo khoá (DRAFT) → thêm Section/Lesson → upload video lên S3 → gửi duyệt → Admin/Mod duyệt → PUBLISHED.

**Điểm chú ý**
- **Chỉ tin webhook của cổng thanh toán** (xác thực chữ ký), không tin redirect từ FE.
- Idempotency key cho webhook để tránh cộng hai lần.
- Video: dùng presigned URL có thời hạn (hoặc HLS) để hạn chế chia sẻ link.
- Hai mô hình bán: *mua lẻ từng khoá* và *subscription gói Premium* — nên thiết kế bảng `Subscription` và `Enrollment` độc lập.

---

### 5.4. AI cá nhân hoá ôn luyện và lộ trình 

**Ý tưởng:** AI sinh câu hỏi dựa trên *chủ đề + trình độ hiện tại + lịch sử trả lời sai* của sinh viên.

```mermaid
sequenceDiagram
    participant U as Sinh viên
    participant API as Express
    participant R as Redis (quota/cache)
    participant AI as AI Service (LLM)
    participant DB as PostgreSQL
    U->>API: POST /ai/practice-sets {topic, level, count, type}
    API->>R: Kiểm tra quota (Free: N câu/ngày)
    alt Hết quota
        API-->>U: 429 + gợi ý nâng cấp Premium
    else Còn quota
        API->>DB: Lấy hồ sơ năng lực (topic yếu, lịch sử sai)
        API->>AI: Prompt + ngữ cảnh + schema JSON đầu ra
        AI-->>API: Danh sách câu hỏi (JSON)
        API->>API: Validate bằng Zod, lọc trùng
        API->>DB: Lưu PracticeSet + Questions
        API-->>U: Bộ câu hỏi
    end
    U->>API: POST /practice-sets/:id/submit {answers}
    API->>DB: Chấm điểm, cập nhật SkillProfile (spaced repetition)
    API-->>U: Kết quả + giải thích + gợi ý ôn tiếp
```

**Loại câu hỏi:** trắc nghiệm, đúng/sai, điền khuyết, đọc code đoán output, tìm lỗi (debug), tự luận ngắn.

**Free vs Premium**

| | Free | Premium |
|---|---|---|
| Số lượng | ~10 câu/ngày | Không giới hạn |
| Cá nhân hoá | Theo chủ đề chọn | Theo hồ sơ năng lực + lặp lại ngắt quãng (spaced repetition) |
| Giải thích | Ngắn | Chi tiết, có ví dụ code |
| Báo cáo tiến độ | Cơ bản | Biểu đồ điểm yếu theo chủ đề |
| Sinh từ tài liệu | ❌ | ✅ (upload slide/giáo trình → sinh câu hỏi) |

**Kỹ thuật bắt buộc**
- Yêu cầu LLM trả **JSON theo schema** → validate Zod → retry nếu sai định dạng.
- **Cache** câu hỏi theo (chủ đề, level) để giảm chi phí; ngân hàng câu hỏi đã duyệt dùng lại.
- Rate limit theo user + theo IP; giới hạn độ dài input để tránh prompt injection / lạm dụng chi phí.
- Cho phép người dùng *báo cáo câu hỏi sai* để cải thiện chất lượng.
học

**Luồng AI tạo lộ trình khoá học và xử lý mục tiêu chưa đạt:** 
sequenceDiagram
participant S as Sinh viên (Premium)
participant API as Express
participant AI as AI Service (LLM)
participant DB as PostgreSQL
S->>API: POST /courses/:id/generate-path (tuỳ chỉnh mục tiêu/trình độ)
API->>AI: Gửi đề cương khoá học + năng lực học viên
AI-->>API: Trả về lộ trình học tập cá nhân hoá (Milestones)
API->>DB: Lưu LearningPath & Milestones
API-->>S: Hiển thị lộ trình
S->>API: Hoàn thành bài kiểm tra/quiz của mục tiêu trong lộ trình
API->>DB: Ghi nhận kết quả bài kiểm tra
alt Không đạt mục tiêu (Chưa đạt chuẩn điểm/tiêu chí)
API->>AI: Yêu cầu AI phân tích điểm yếu mục tiêu chưa đạt
AI-->>API: Trả về danh sách bài khoá bổ trợ & câu hỏi ôn tập phát sinh
API->>DB: Lưu các bài khoá/câu hỏi bổ sung vào lộ trình cá nhân của học viên
API-->>S: Thông báo chưa đạt mục tiêu + Gợi ý bài học bổ sung & câu hỏi luyện tập liên quan
else Đạt mục tiêu
API->>DB: Cập nhật trạng thái Milestone thành công
API-->>S: Mở khoá mục tiêu tiếp theo trong lộ trình
end

Luồng 
---

### 5.5. Môi trường code (C/C++, Python, Java, …)

```mermaid
flowchart TD
    A[Mở Playground / bài tập] --> B[Monaco Editor: chọn ngôn ngữ, template]
    B --> C[Viết code + (tuỳ chọn) stdin]
    C --> D[Nhấn Run]
    D --> E[POST /code/run]
    E --> F{Kiểm tra quota + rate limit}
    F -->|Vượt| G[Báo lỗi / gợi ý Premium]
    F -->|OK| H[Đẩy vào hàng đợi / gọi Judge0]
    H --> I[Sandbox: biên dịch + chạy với giới hạn CPU/RAM/time/network]
    I --> J[Trả stdout, stderr, exit code, thời gian, bộ nhớ]
    J --> K[Hiển thị trong console của FE]
    C --> L[Lưu snippet / chia sẻ link]
```

**Hai cách triển khai (chọn 1)**

| Cách | Ưu | Nhược |
|---|---|---|
| **Judge0 self-host** (khuyến nghị cho MVP) | Có sẵn nhiều ngôn ngữ, API sẵn, an toàn hơn tự viết | Phải vận hành thêm service |
| Sandbox Docker tự xây | Linh hoạt, kiểm soát toàn bộ | Phức tạp, rủi ro bảo mật cao |

**Ràng buộc bảo mật sandbox (bắt buộc)**
- Chạy trong container tách biệt, **không có network**, filesystem read-only (trừ thư mục tạm).
- Giới hạn: CPU time, wall time, RAM, số process, kích thước output, kích thước file.
- Không mount Docker socket; chạy user không phải root; cân nhắc gVisor/nsjail/isolate.
- Mỗi lần chạy là một môi trường sạch, xoá sau khi xong.

**Giai đoạn đầu:** gọi đồng bộ với timeout. **Sau này:** BullMQ → worker → FE nhận kết quả bằng polling.

**Free vs Premium:** thời gian chạy tối đa, bộ nhớ, số lần chạy/ngày, số snippet được lưu, hỗ trợ nhiều file/project, input lớn.

---

### 5.6. Giảng viên tạo bài thi lập trình online (Premium)

**Luồng giảng viên**

```mermaid
flowchart TD
    A[Giảng viên - gói Premium] --> B[Tạo kỳ thi: tên, thời gian, mở/đóng, ngôn ngữ cho phép]
    B --> C[Thêm bài tập: đề bài Markdown, test case ẩn/hiện, điểm, giới hạn time/mem]
    C --> D[Cấu hình: xáo trộn đề, số lần nộp, chống gian lận]
    D --> E[Mời sinh viên: theo lớp / mã tham gia / email]
    E --> F[Publish kỳ thi]
    F --> G[Theo dõi trạng thái làm bài và đã nộp]
    G --> H[Kết thúc → xem bảng điểm, xuất CSV/Excel]
    H --> I[Xem lại code từng sinh viên, chấm tay phần tự luận]
```

**Luồng sinh viên làm bài**

```mermaid
sequenceDiagram
    participant S as Sinh viên
    participant API as Express
    participant Q as Queue/Judge
    participant DB as PostgreSQL
    S->>API: POST /exams/:id/join (mã tham gia)
    API->>DB: Tạo ExamAttempt (startedAt, deadline)
    S->>API: PUT /attempts/:id/answers (autosave code)
    S->>API: POST /attempts/:id/submit {problemId, code, lang}
    API->>Q: Chấm với test case
    Q-->>API: Kết quả từng test (AC/WA/TLE/MLE/RE/CE)
    API->>DB: Lưu Submission + điểm
    API-->>S: Kết quả (ẩn/hiện chi tiết theo cấu hình)
    S->>API: Nộp bài / hết giờ tự động nộp
```

**Chống gian lận (mức cơ bản → nâng cao)**
- Server là nguồn thời gian chuẩn (deadline tính ở server).
- Autosave định kỳ; log sự kiện chuyển tab/mất focus.
- Xáo trộn thứ tự bài, đề riêng theo sinh viên.
- Phát hiện đạo văn: so sánh độ tương đồng code (MOSS-like) — *giai đoạn sau*.
- Giới hạn IP/thiết bị, bật chế độ toàn màn hình — *tuỳ chọn*.

**Điểm chú ý:** chấm bài nên đi qua **queue** (BullMQ) từ sớm vì kỳ thi có thể nộp dồn cùng lúc.

---

## 6. Thiết kế dữ liệu (PostgreSQL + Prisma)

### 6.1. ERD rút gọn

```mermaid
erDiagram
    USER ||--o{ REFRESH_TOKEN : has
    USER ||--o| SUBSCRIPTION : has
    USER ||--o{ ENROLLMENT : enrolls
    COURSE ||--o{ ENROLLMENT : has
    COURSE ||--o{ SECTION : contains
    SECTION ||--o{ LESSON : contains
    USER ||--o{ ORDER : places
    ORDER ||--o{ PAYMENT : has
    USER ||--o{ RESOURCE : uploads
    RESOURCE }o--o{ TAG : tagged
    USER ||--o{ PRACTICE_SET : generates
    PRACTICE_SET ||--o{ QUESTION : contains
    USER ||--o{ CODE_SNIPPET : saves
    USER ||--o{ EXAM : creates
    EXAM ||--o{ PROBLEM : contains
    PROBLEM ||--o{ TEST_CASE : has
    EXAM ||--o{ EXAM_ATTEMPT : has
    EXAM_ATTEMPT ||--o{ SUBMISSION : has
```

### 6.2. Nhóm bảng chính

| Nhóm | Bảng |
|---|---|
| Người dùng | `User`, `Profile`, `RefreshToken`, `Subscription` (`FREE` / `PREMIUM`) |
| Tài liệu | `Resource`, `ResourceFile`, `Tag`, `ResourceTag`, `Collection`, `Report` |
| Khoá học | `Course`, `Section`, `Lesson`, `Enrollment`, `LessonProgress`, `CourseRating`, `Certificate` |
| Thanh toán | `Order`, `OrderItem`, `Payment`, `Coupon`, `WebhookEvent` |
| AI ôn tập | `PracticeSet`, `Question`, `Answer`, `SkillProfile`, `AiUsage` |
| Code | `CodeSnippet`, `Language`, `RunLog` |
| Thi | `Exam`, `ExamParticipant`, `Problem`, `TestCase`, `ExamAttempt`, `Submission`, `SubmissionResult` |
| Hệ thống | `AuditLog` |

### 6.3. Ví dụ Prisma schema (trích)

```prisma
enum Role { STUDENT LECTURER MODERATOR ADMIN }
enum PlanTier { FREE PREMIUM }
enum SubscriptionStatus { ACTIVE EXPIRED CANCELED }
enum ResourceStatus { PENDING PUBLISHED REJECTED }

model User {
  id            String   @id @default(cuid())
  email         String   @unique
  passwordHash  String
  displayName   String
  role          Role     @default(STUDENT)
  emailVerified Boolean  @default(false)
  createdAt     DateTime @default(now())

  subscription  Subscription?
  refreshTokens RefreshToken[]
  resources     Resource[]
}

model Subscription {
  id        String             @id @default(cuid())
  userId    String             @unique
  tier      PlanTier           @default(FREE)
  status    SubscriptionStatus @default(ACTIVE)
  startedAt DateTime           @default(now())
  expiresAt DateTime?
  user      User               @relation(fields: [userId], references: [id])
}

model RefreshToken {
  id         String   @id @default(cuid())
  userId     String
  tokenHash  String   @unique
  expiresAt  DateTime
  revokedAt  DateTime?
  user       User     @relation(fields: [userId], references: [id])
  @@index([userId])
}

```

> `Role` chỉ gồm `STUDENT`, `LECTURER`, `MODERATOR`, `ADMIN`. `GUEST` không có bản ghi `User`, còn tier có hiệu lực là `FREE` hoặc `PREMIUM`; subscription không tồn tại, hết hạn hoặc không `ACTIVE` được diễn giải là `FREE` khi kiểm tra quyền lợi.

---

## 7. Thiết kế REST API (đề xuất)

Quy ước: prefix `/api/v1`, trả JSON thống nhất `{ data, error, meta }`, phân trang theo `cursor` hoặc `page/limit`.

| Module | Endpoint chính |
|---|---|
| Auth | `POST /auth/register` · `/login` · `/refresh` · `/logout` · `/verify-email` · `/forgot-password` |
| User | `GET/PATCH /users/me` · `GET /users/:id` |
| Tài liệu | `GET /resources` · `GET /resources/:id` · `POST /resources` · `POST /resources/:id/report` |
| Khoá học | `GET /courses` · `GET /courses/:id` · `POST /courses` (lecturer) · `POST /courses/:id/enroll` · `PUT /lessons/:id/progress` |
| Thanh toán | `POST /orders` · `POST /payments/create` · `POST /payments/webhook/:provider` |
| AI | `POST /ai/practice-sets` · `GET /practice-sets/:id` · `POST /practice-sets/:id/submit` · `GET /me/skill-profile` |
| Code | `POST /code/run` · `GET /code/runs/:id` · `GET/POST /snippets` · `GET /languages` |
| Thi | `POST /exams` · `POST /exams/:id/problems` · `POST /exams/:id/publish` · `POST /exams/:id/join` · `POST /attempts/:id/submit` · `GET /exams/:id/results` |
| Admin/Mod | `GET /admin/reports` · `PATCH /admin/resources/:id/approve` · `GET /admin/stats` |

---

## 8. Cấu trúc thư mục (Monorepo gợi ý)

```
project-root/
├─ apps/
│  ├─ web/                    # React + Vite
│  │  └─ src/
│  │     ├─ app/              # router, providers (QueryClient, Auth)
│  │     ├─ features/         # auth, resources, courses, ai-practice,
│  │     │                    # playground, exams, subscription
│  │     ├─ components/       # UI dùng chung (Tailwind)
│  │     ├─ lib/              # api client, hooks, utils
│  │     └─ pages/
│  └─ api/                    # Node.js + Express 5
│     ├─ prisma/              # schema.prisma, migrations, seed
│     └─ src/
│        ├─ modules/          # auth, users, resources, courses, payments,
│        │                    # ai, code, exams, subscriptions, admin
│        │   └─ <module>/     # routes, controller, service, schema (zod)
│        ├─ middlewares/      # auth, role, plan, quota, error, rate-limit
│        ├─ jobs/             # BullMQ processors (giai đoạn sau)
│        └─ config/
├─ packages/
│  └─ shared/                 # Zod schemas + types dùng chung FE/BE
├─ docker-compose.yml
└─ README.md
```

---

## 9. Môi trường phát triển (Docker Compose)

```yaml
services:
  postgres:
    image: postgres:16
    environment:
      POSTGRES_USER: app
      POSTGRES_PASSWORD: app
      POSTGRES_DB: itlearn
    ports: ["5432:5432"]
    volumes: [pgdata:/var/lib/postgresql/data]

  redis:
    image: redis:7
    ports: ["6379:6379"]

  minio:                      # S3-compatible (giai đoạn sau)
    image: minio/minio
    command: server /data --console-address ":9001"
    ports: ["9000:9000", "9001:9001"]
    volumes: [miniodata:/data]

  api:
    build: ./apps/api
    env_file: ./apps/api/.env
    depends_on: [postgres, redis]
    ports: ["4000:4000"]

  web:
    build: ./apps/web
    ports: ["5173:5173"]
    depends_on: [api]

  # judge0 (server + workers): thêm khi triển khai chạy code

volumes:
  pgdata:
  miniodata:
```

---

## 10. Lộ trình triển khai (Roadmap)

```mermaid
gantt
    title Lộ trình đề xuất
    dateFormat  YYYY-MM-DD
    axisFormat  %m/%Y
    section Phase 0
    Setup repo, Docker, CI, Prisma, Auth        :p0, 2026-11-01, 21d
    section Phase 1 (MVP)
    Tài liệu + duyệt nội dung                    :p1, after p0, 28d
    Code Playground (Judge0)                    :p2, after p1, 21d
    section Phase 2
    AI ôn tập Free/Premium + Quota              :p3, after p2, 28d
    Khoá học + Thanh toán                       :p4, after p3, 35d
    section Phase 3
    Thi lập trình (Queue + chấm tự động)        :p5, after p4, 42d
    section Phase 4
    Tối ưu, bảo mật, giám sát, Beta             :p6, after p5, 28d
```

| Phase | Mục tiêu | Kết quả bàn giao |
|---|---|---|
| **0 – Nền tảng** | Khung dự án, đăng nhập | Monorepo, CI, Auth JWT + refresh, RBAC, layout FE |
| **1 – MVP** | Có giá trị sử dụng ngay | Thư viện tài liệu có quy trình duyệt, playground |
| **2 – Kiếm tiền** | Bắt đầu Premium | AI ôn tập (quota), khoá học, thanh toán, subscription |
| **3 – Thi trực tuyến** | Hỗ trợ giảng viên và đánh giá năng lực | Thi lập trình, hàng đợi chấm tự động, bảng điểm |
| **4 – Hoàn thiện** | Ổn định để mở rộng | Tối ưu hiệu năng, giám sát, pen-test, beta |

> Thứ tự có thể đổi: nếu mục tiêu là doanh thu sớm từ giảng viên thì đưa **Thi lập trình** lên trước phần AI hoặc khoá học.

---

## 11. Quy trình làm việc của team (Dev workflow)

1. **Git flow:** nhánh `main` (production) ← `develop` ← `feature/*`; PR bắt buộc có review.
2. **Commit:** theo chuẩn Conventional Commits (`feat:`, `fix:`, `chore:`…).
3. **Mỗi tính năng đi theo thứ tự:**
   1. Viết Zod schema trong `packages/shared`.
   2. Cập nhật Prisma schema → `prisma migrate dev`.
   3. Viết route → controller → service ở API (kèm test Supertest).
   4. Viết hook TanStack Query + form React Hook Form ở FE.
   5. Dựng UI bằng Tailwind, kiểm thử E2E luồng chính (Playwright).
4. **CI (GitHub Actions):** lint → typecheck → test → build → (tuỳ chọn) deploy staging.
5. **Môi trường:** `local` (Docker Compose) → `staging` → `production`; secret quản lý qua biến môi trường, không commit `.env`.
6. **Seed data:** có script seed (user mẫu, tài liệu, ngôn ngữ lập trình) để dev nhanh.

---

## 12. Bảo mật, hiệu năng & vận hành

**Bảo mật**
- Hash mật khẩu bằng argon2/bcrypt; rate limit đăng nhập; khoá tạm khi nhập sai nhiều lần.
- Helmet, CORS whitelist, CSRF protection cho endpoint dùng cookie (refresh).
- Sanitize Markdown/HTML ở mô tả tài liệu, khoá học và đề thi (chống XSS); kiểm tra loại file & dung lượng khi upload.
- Prisma dùng query tham số hoá (chống SQL injection); không dùng `$queryRawUnsafe` với input người dùng.
- **Sandbox chạy code cô lập hoàn toàn** (xem 5.5).
- Phân quyền kiểm tra ở **backend** cho mọi thao tác (không chỉ ẩn nút trên FE).
- Audit log cho hành động quản trị và thanh toán.

**Hiệu năng**
- Index DB theo truy vấn thực tế (tài liệu, khoá học, tìm kiếm, bảng điểm).
- TanStack Query cache + `staleTime` hợp lý; phân trang cursor cho danh sách tài liệu, khoá học và kết quả thi.
- Redis cache cho danh sách tài liệu và khoá học phổ biến.
- Đẩy tác vụ nặng (chạy code, AI, chấm thi, gửi mail) sang queue.

**Giám sát**
- Logging có cấu trúc (pino), theo dõi lỗi (Sentry), health-check endpoint, metrics (Prometheus/Grafana) khi lên production.

**Pháp lý & nội dung**
- Điều khoản sử dụng, chính sách quyền riêng tư, quy trình xử lý khiếu nại bản quyền tài liệu.

---

## 13. Rủi ro chính & cách giảm thiểu

| Rủi ro | Giảm thiểu |
|---|---|
| Chạy code độc hại | Sandbox không network, giới hạn tài nguyên, dùng Judge0/gVisor |
| Chi phí AI tăng vọt | Quota, cache, ngân hàng câu hỏi dùng lại, giới hạn input |
| Vi phạm bản quyền tài liệu | Kiểm duyệt, nút báo cáo, quy trình gỡ bỏ nhanh |
| Gian lận khi thi | Deadline phía server, log hành vi, xáo đề, so sánh tương đồng code |
| Tải đột biến lúc thi | Queue + worker scale ngang, tách service chấm bài |
| Scope quá lớn | Chia phase, ra MVP sớm, đo lường trước khi làm tiếp |

---

## 14. Checklist khởi động

- [ ] Khởi tạo monorepo (pnpm workspace) + TypeScript chung
- [ ] Docker Compose: Postgres, Redis (và MinIO nếu cần)
- [ ] Prisma schema v1: `User`, `RefreshToken`, `Subscription`, `Resource`, `Course`, `Enrollment`
- [ ] Auth: đăng ký / đăng nhập / refresh / logout + middleware RBAC
- [ ] Layout FE: Router, AuthProvider, QueryClientProvider, theme Tailwind
- [ ] Module tài liệu: CRUD, duyệt, báo cáo vi phạm và tìm kiếm
- [ ] Playground: Monaco + Judge0 + quota
- [ ] Thiết lập CI + môi trường staging
