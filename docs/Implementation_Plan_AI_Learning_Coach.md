# Kiến trúc & Kế hoạch Triển khai Hoàn chỉnh: AI Learning Coach (DevStudy Hub)

> **Trạng thái:** Hoàn tất **Giai đoạn 1** (báo cáo tại [ai_learning_roadmap_audit.md](file:///C:/Users/huy/.gemini/antigravity/brain/067a11a0-cb54-4aa0-b70f-dcf536b00b2a/ai_learning_roadmap_audit.md)) và đang trình bày **Giai đoạn 2** (phương án tái cấu trúc đầy đủ theo Phần 2–7). **Chưa sửa code, chưa xoá file, chưa chạy migration.**

---

## 1. Các quyết định kiến trúc đã chốt

- **Thống nhất 1 luồng AI Learning Coach duy nhất** trên nền module `learning-path` + tái sử dụng module `chat` (`ChatService` / `GeminiChatService`) cho `AITutor` (không tạo bảng chat trùng lặp).
- **Giữ nguyên `packages/ai-review`** (plug-and-play độc lập); chỉ gỡ phụ thuộc chéo ở `PracticePage.tsx` và bỏ import mảng seed rỗng `COURSES` ở `AiReviewPanel.tsx`.
- **Phân quyền & ghi danh:** chỉ `PREMIUM` được phân tích mục tiêu, tạo/kích hoạt lộ trình và đánh giá nhiệm vụ; kiểm tra chặt `Enrollment` (đơn khoá kiểm tra ngay khi tạo; đa khoá cho phép xem trước `DRAFT` kèm cờ `isEnrolled`, chặn khi bắt đầu/đánh giá nhiệm vụ thuộc khoá chưa ghi danh).
- **Chỉ dùng dữ liệu thật trong PostgreSQL:** mọi `courseId`, `lessonId`, `questionId` do AI trả về đều bị backend xác minh whitelist trước khi lưu. Cấm tạo khoá học giả / ID giả / câu hỏi fallback lạc đề.
- **Quy tắc tuần tự `SEQUENTIAL` & thất bại `BOTH`:** backend khoá/mở nhiệm vụ, cấm nhảy cóc `LOCKED` → `AVAILABLE`, cấm lộ `correctIndex`/`explanation` qua API `GET`, bảo toàn lịch sử bằng `ARCHIVED`, học bổ trợ không bao giờ tự mở khoá nhiệm vụ kế tiếp.

---

## 2. Thiết kế Database (Giai đoạn 3 — Mở rộng không phá huỷ)

File: [apps/api/prisma/schema.prisma](file:///d:/WPH/Webcntt/apps/api/prisma/schema.prisma)

- **Enums:**
  - `LearningGoalStatus`: `DRAFT`, `ANALYZED`, `ACTIVE`, `COMPLETED`, `CANCELED`
  - `LearningPathStatus`: `DRAFT`, `CONFIRMED`, `ACTIVE`, `COMPLETED`, `ARCHIVED`
  - `MilestoneStatus` *(mở rộng)*: `LOCKED`, `AVAILABLE`, `IN_PROGRESS`, `NEEDS_REVIEW`, `COMPLETED`
  - `RemediationItemType`: `LESSON`, `COURSE`
  - `FailureResolutionChoice`: `RETRY_MAIN`, `REMEDIATION`
- **Model mới `LearningGoal` (`learning_goals`)** *(tách rõ vòng đời Goals khỏi Roadmaps)*:
  - `id`, `userId`, `title`, `description`, `desiredOutcomes String[]`, `currentLevel`, `deadlineAt?`, `minutesPerDay`, `status`, `analysisJson?` (`knowledgeDomains`, `requiredSkills`, `prerequisites`, `learningOrder`), `matchedCoursesJson?`, `missingContentJson?`, `analysisSource` (`"ai" | "fallback"`), `createdAt`, `updatedAt`.
- **Mở rộng `LearningPath`:** thêm `goalId?` (FK `LearningGoal?`), `status LearningPathStatus @default(DRAFT)`, `courseId String?` *(nullable để hỗ trợ đa khoá)*, `generationSource`, `confirmedAt?`, `startedAt?`, `completedAt?`; bỏ hardcode default model cũ.
- **Model mới `LearningPathCourse` (`learning_path_courses`):** liên kết FK thật tới `Course`, lưu `orderIndex`, `relevanceScore`, `matchReason`, `coveredSkills[]`, `missingSkills[]`.
- **Mở rộng `Milestone` (vai trò Tasks):** thêm `courseId?` (FK `Course?`), `requiredSkills[]`, `evaluationCriteria`, `completedLessonIds[]`, `requiresPractice`, `availableAt?`, `completedAt?`, `lastChoice?`.
- **Mở rộng `MilestoneAttempt`:** thêm `attemptNumber`, `theoryScore?`, `practiceScore?`, `playgroundScore?`, `skillScoresJson?`, `weakSkills[]`, `aiSemanticFeedback?`, `evaluationSource`.
- **Mở rộng `MilestoneRemediation` + Model mới `RemediationItem` (`remediation_items`):** liên kết FK thật tới `Course?`/`Lesson?`, theo dõi `selected`, `completed`, `completedAt`, và trạng thái nộp `remedialQuizSubmitted/Score/Passed`.
- **Tái sử dụng nguyên vẹn:** `Course`, `Section`, `Lesson`, `Enrollment`, `LessonProgress`, `LessonSubmission`, `RunLog`, `SkillProfile`, `AiUsage`, `ChatConversation`, `ChatMessage`.

---

## 3. Thiết kế 6 AI Services tách biệt (Giai đoạn 5)

Đặt tại `apps/api/src/modules/learning-path/ai/` — **tái sử dụng** [gemini-client.ts](file:///d:/WPH/Webcntt/apps/api/src/utils/gemini-client.ts) (`generateGeminiJsonWithFallback`) và [gemini-chat.service.ts](file:///d:/WPH/Webcntt/apps/api/src/modules/chat/gemini-chat.service.ts):

| Service | Trách nhiệm | Kiểm soát & Validation |
| :--- | :--- | :--- |
| **`goal-analyzer.service.ts` (`GoalAnalyzer`)** | Phân tích mục tiêu → lĩnh vực, kỹ năng (`importance`, `prerequisites`), thứ tự học. | Zod schema + retry tối đa 2 lần; cô lập dữ liệu người dùng `<data untrusted="true">`. |
| **`course-matcher.service.ts` (`CourseMatcher`)** | Truy vấn **chỉ các khoá `PUBLISHED` đã được backend lọc** (kèm `sections`, `lessons`, `tags`, `category`, `level` — **không gửi toàn bộ DB cho AI**), chấm điểm phù hợp, trả `matchedCourses[]` và `missingContentWarnings[]`. | Whitelist `courseId` từ DB; cấm bịa khoá học khi thiếu nội dung. |
| **`roadmap-generator.service.ts` (`RoadmapGenerator`)** | Sinh danh sách nhiệm vụ (`Milestones/Tasks`) từ mục tiêu + kỹ năng + khoá học đã chọn lọc. | Validate Zod; backend verify mọi `courseId`, `lessonId`, `questionId` tồn tại thật; bỏ hoàn toàn câu hỏi cứng lạc đề; gắn `source: 'ai' \| 'fallback'`. |
| **`skill-analyzer.service.ts` (`SkillAnalyzer`)** | Phân tích kỹ năng yếu từ kết quả đánh giá (theory + practice + playground + `SkillProfile`), tạo nhận xét ngữ nghĩa. | Backend tự chấm mọi câu hỏi xác định; AI chỉ phân tích ngữ nghĩa & lỗ hổng tư duy. |
| **`learning-recommender.service.ts` (`LearningRecommender`)** | Tìm bài học/khoá học **thật** trên hệ thống khớp kỹ năng yếu và sinh câu hỏi ôn tập bổ trợ. | Verify `lessonId`/`courseId` bằng DB; chấm câu hỏi bổ trợ phía server; ghi token thực (`0` khi fallback). |
| **`ai-tutor.service.ts` (`AITutor`)** | Gia sư AI hỏi đáp theo ngữ cảnh khoá học, bài học, nhiệm vụ đang mở và kỹ năng yếu. | **Tái sử dụng** `ChatService` + `GeminiChatService` + `ChatConversation`/`ChatMessage` + quota `ai_chat` sẵn có; mở rộng `enrichPageContext()` hỗ trợ `lessonId`, `goalId`, `milestoneId`. |

---

## 4. Thiết kế 6 nhóm Backend API (Giai đoạn 4)

Tất cả đều qua `requireAuth`, kiểm tra `userId` sở hữu dữ liệu, `validateBody` (Zod), `rateLimit` và `requirePlan(PREMIUM)` ở các thao tác AI/lộ trình/đánh giá:

1. **Goals (`/api/v1/goals`):**
   - `POST /goals` — Tạo mục tiêu mới.
   - `GET /goals` & `GET /goals/:id` — Xem danh sách / chi tiết mục tiêu.
   - `PATCH /goals/:id` — Sửa mục tiêu (chưa kích hoạt hoặc cập nhật trước khi tái phân tích).
   - `POST /goals/:id/cancel` — Huỷ mục tiêu (`CANCELED`, không xoá lịch sử).
   - `POST /goals/:id/analyze` — Chạy `GoalAnalyzer` + `CourseMatcher`, trả lĩnh vực/kỹ năng/tiên quyết + khoá học thật phù hợp + cảnh báo thiếu nội dung.
2. **Roadmaps (`/api/v1/learning-paths` — giữ tương thích route cũ `/courses/:id/generate-path`, `/courses/:id/learning-path`):**
   - `POST /learning-paths` — Tạo lộ trình `DRAFT` từ `goalId` (hoặc đơn khoá qua `POST /courses/:id/generate-path`).
   - `GET /learning-paths` & `GET /learning-paths/:id` — Xem danh sách / chi tiết (đã **ẩn `correctIndex` & `explanation`**).
   - `POST /learning-paths/:id/confirm` — Xác nhận lộ trình xem trước (`DRAFT` → `CONFIRMED`).
   - `POST /learning-paths/:id/activate` — Kích hoạt học tuần tự (`CONFIRMED` → `ACTIVE`), kiểm tra `Enrollment` của nhiệm vụ #1, chỉ mở nhiệm vụ #1 (`AVAILABLE`), mọi nhiệm vụ sau `LOCKED`.
   - `POST /learning-paths/:id/archive` — Lưu trữ lộ trình cũ.
3. **Tasks (`/api/v1/milestones`):**
   - `POST /milestones/:id/start` — Bắt đầu nhiệm vụ (chặn nếu `LOCKED` hoặc chưa `Enrollment` khoá liên kết).
   - `GET /milestones/:id/progress` — Xem tiến độ bài học, bài tập, code playground & lịch sử chấm.
   - `POST /milestones/:id/sync-progress` *(+ auto-hook từ `courses-learn.service.ts`)* — Đồng bộ hoàn thành nội dung từ `LessonProgress` / `LessonSubmission` thật.
   - `POST /milestones/:id/evaluate` — Đánh giá đa chiều theo từng kỹ năng, cập nhật `SkillProfile`, tự động mở nhiệm vụ kế tiếp nếu đạt (hoặc chuyển `COMPLETED` cho mục tiêu khi đạt nhiệm vụ cuối).
   - *(Backend tự kiểm soát mở nhiệm vụ kế tiếp — không cung cấp API cho client tự đổi `LOCKED` → `AVAILABLE`.)*
4. **Remediation (`/api/v1/remediations`):**
   - `POST /milestones/:id/retry` — **Phương án A:** chọn học lại khoá học chính (giữ nguyên lịch sử lần thi).
   - `GET /milestones/:id/remediation` — Xem phân tích kỹ năng yếu + danh sách đề xuất bổ trợ thật (ẩn đáp án câu ôn tập).
   - `POST /remediations/:id/start` — **Phương án B:** chọn các `RemediationItem` muốn học và bắt đầu bổ trợ.
   - `POST /remediations/:id/items/:itemId/complete` — Cập nhật tiến độ hoàn thành từng mục bổ trợ (đồng bộ `LessonProgress` nếu là bài học).
   - `POST /remediations/:id/submit-quiz` — Chấm câu hỏi ôn tập bổ trợ ở server.
   - `POST /remediations/:id/complete` — Xác nhận hoàn tất bổ trợ và **quay lại đánh giá nhiệm vụ chính** (không bao giờ tự mở nhiệm vụ tiếp theo).
5. **AI Tutor (`/api/v1/chat` mở rộng + alias `/api/v1/ai-tutor`):**
   - Mở rộng `ChatService.enrichPageContext()` hỗ trợ `lessonId`, `milestoneId`, `goalId`, kỹ năng yếu từ `SkillProfile`.
   - Thêm `POST /ai-tutor/ask` uỷ quyền thẳng cho `ChatService.sendMessage` với context khoá học / bài học / nhiệm vụ đã được backend xác minh từ DB.
6. **Progress (`/api/v1/roadmap-progress`):**
   - `GET /roadmap-progress/overview` — Tiến độ tổng thể mục tiêu, lộ trình, nhiệm vụ.
   - `GET /roadmap-progress/skills` — Thống kê kỹ năng từ `SkillProfile` (mạnh/yếu, độ chính xác).
   - `GET /roadmap-progress/goals/:id` — Theo dõi chi tiết 1 mục tiêu.
   - `GET /roadmap-progress/attempts` — Lịch sử các lần đánh giá (`MilestoneAttempt`).

---

## 5. Thiết kế luồng giao diện Frontend (Giai đoạn 6)

Tái sử dụng tối đa component trong `apps/web/src/features/learning-path/` và `apps/web/src/features/chat/` (không tạo UI trùng lặp):

| Màn hình / Route | Component tái sử dụng / mới | Nội dung chính |
| :--- | :--- | :--- |
| `/roadmap` | **[NEW]** `RoadmapPage.tsx` | Danh sách mục tiêu & lộ trình, tiến độ tổng thể, nút tạo mục tiêu mới. |
| `/roadmap/goals/new` | **[NEW]** `GoalFormPage.tsx` | Form tạo mục tiêu (tên, mô tả, kết quả mong muốn, trình độ, thời hạn, phút/ngày). |
| `/roadmap/goals/:goalId` | **[NEW]** `GoalAnalysisPage.tsx` | Hiển thị kết quả AI phân tích (lĩnh vực, kỹ năng, mức độ quan trọng, tiên quyết, thứ tự học) + khoá học thật phù hợp + cờ `isEnrolled` + cảnh báo thiếu nội dung + nút **Tạo lộ trình xem trước**. |
| `/roadmap/:pathId/preview` | **[NEW]** `RoadmapPreviewPage.tsx` | Xem trước toàn bộ nhiệm vụ (`DRAFT`), khoá học/bài học liên kết, tiêu chí đánh giá, điểm đạt → nút **Xác nhận lộ trình** → **Kích hoạt lộ trình**. |
| `/roadmap/:pathId` | **[MODIFY]** `LearningPathTimeline.tsx` (bọc trong `RoadmapDetailPage.tsx`) | Theo dõi học tuần tự `SEQUENTIAL` rõ ràng: nhiệm vụ **Đang mở** / **Bị khoá 🔒** / **Hoàn thành ✓** / **Cần bổ trợ**, tiến độ mục tiêu. |
| `/roadmap/:pathId/tasks/:taskId` | **[NEW]** `TaskDetailPage.tsx` + **[MODIFY]** `MilestoneQuizModal.tsx` | Chi tiết nhiệm vụ, danh sách bài học gắn `LessonProgress`, nút Vào học/Đăng ký khoá học, nút **AI Gia sư** (tái sử dụng `ChatWidget`/`ChatPage` theo ngữ cảnh bài học), làm bài đánh giá & xem điểm theo kỹ năng. |
| `/roadmap/:pathId/tasks/:taskId/remediation` | **[MODIFY]** `MilestoneRemediationCard.tsx` | Hiện kỹ năng còn yếu + chọn **Phương án A (Học lại khoá chính)** hoặc **Phương án B (Học bổ trợ)**: chọn mục bổ trợ thật, theo dõi hoàn thành, làm câu ôn tập chấm server, nút quay lại đánh giá chính. |
| `/roadmap/progress` | **[NEW]** `RoadmapProgressPage.tsx` | Thống kê tiến độ tổng thể mục tiêu, kỹ năng mạnh/yếu (`SkillProfile`) và lịch sử các lần đánh giá. |
| `/courses/:id` & `/practice` | **[MODIFY]** `CourseDetailPage.tsx`, `PracticePage.tsx`, `AiReviewPanel.tsx` | Giữ đồng bộ hiển thị lộ trình đơn khoá; bắt buộc `isEnrolled`; gỡ cờ `aiReviewEnabled` khỏi `useMyLearningPaths`; bỏ import seed rỗng `COURSES`. |

---

## 6. Lộ trình triển khai theo 7 giai đoạn (PHẦN 7)

1. **Giai đoạn 1 (Xong):** Khảo sát toàn bộ mã nguồn & báo cáo hiện trạng ([ai_learning_roadmap_audit.md](file:///C:/Users/huy/.gemini/antigravity/brain/067a11a0-cb54-4aa0-b70f-dcf536b00b2a/ai_learning_roadmap_audit.md)).
2. **Giai đoạn 2 (Đang trình duyệt):** Kiến trúc mới, schema, 6 nhóm API, 6 AI services, luồng FE & danh sách file.
3. **Giai đoạn 3:** Cập nhật `packages/shared/src/schemas/learning-path.ts` + `apps/api/prisma/schema.prisma`, tạo migration an toàn (không xoá dữ liệu cũ), `prisma generate`, build `@devstudy/shared` & `@devstudy/api`.
4. **Giai đoạn 4:** Triển khai đầy đủ 6 nhóm API nghiệp vụ + quy tắc `SEQUENTIAL` + `Enrollment` + sanitize đáp án + đồng bộ `courses-learn.service.ts` + mở rộng `ChatService` cho `AITutor`.
5. **Giai đoạn 5:** Triển khai 6 AI services (`GoalAnalyzer`, `CourseMatcher`, `RoadmapGenerator`, `SkillAnalyzer`, `LearningRecommender`, `AITutor`) với Zod validation, retry có giới hạn, whitelist ID thật và kiểm thử output AI.
6. **Giai đoạn 6:** Hoàn thiện toàn bộ luồng giao diện Frontend tại `/roadmap/*`, đồng bộ `CourseDetailPage`, sửa bug `PracticePage`/`AiReviewPanel`, kiểm tra build `@devstudy/web`.
7. **Giai đoạn 7:** Kiểm thử toàn bộ luồng end-to-end (unit + integration test `learning-path.test.ts` + verify DB & API thật + kiểm tra trên trình duyệt nếu bật Chrome remote debugging), báo cáo rõ từng file thay đổi và mọi lỗi còn tồn tại nếu có.

> Sau khi mỗi giai đoạn kết thúc, tôi sẽ: liệt kê file đã sửa/thêm, giải thích thay đổi, chạy kiểm tra TypeScript/build/test tương ứng và báo cáo trung thực kết quả.

---

> Nhấn **Proceed** để tôi bắt đầu **Giai đoạn 3** (Database, Shared Schemas & Migration).
