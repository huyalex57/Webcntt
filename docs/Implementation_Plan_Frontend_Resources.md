# Kế hoạch Triển khai (Implementation Plan)
## Kết nối Giao diện Thư viện Tài liệu Frontend với Backend API, S3/MinIO Upload & Hàng đợi Kiểm duyệt

---

### 1. Mục tiêu & Phạm vi (Objectives & Scope)

- **Mục tiêu chính**: Thay thế hoàn toàn Mock API của module Tài liệu trên Frontend (`apps/web`) bằng việc kết nối trực tiếp với Backend API thực tế (`apps/api`), hỗ trợ tải tệp trực tiếp lên MinIO/S3 qua Presigned URL có thanh tiến trình (progress bar), đồng bộ dữ liệu tìm kiếm / lọc / phân trang với PostgreSQL, và cung cấp giao diện kiểm duyệt tài liệu PENDING cho Moderator/Admin.
- **Phạm vi triển khai**:
  1. `apps/web/src/features/resources/api/queries.ts`: Chuyển đổi toàn bộ React Query hooks sang dùng `apiClient`.
  2. `apps/web/src/features/resources/components/ContributeResourceModal.tsx`: Nâng cấp luồng upload file 2 bước (Presign URL $\rightarrow$ XHR binary PUT lên S3 $\rightarrow$ POST metadata).
  3. `apps/web/src/pages/ResourceDetailPage.tsx`: Tải file có kiểm tra auth, gửi đánh giá 1-5 sao, lưu bookmark vào DB, gửi báo cáo vi phạm.
  4. `apps/web/src/pages/ResourcesPage.tsx`: Đồng bộ tìm kiếm debounced, bộ lọc đa tiêu chí và phân trang với server PostgreSQL.
  5. `apps/web/src/pages/AdminPage.tsx`: Hiển thị hàng đợi PENDING từ API, thực hiện Duyệt và Từ chối kèm modal nhập lý do.
- **Nguyên tắc cốt lõi**:
  - **Không refactor ngoài phạm vi**: Chỉ can thiệp các file thuộc module Resources và trang Admin/Moderator.
  - **Thay đổi nhỏ nhất (Minimal changes)**: Dùng Adapter DTO ở tầng API client để tương thích ngược với UI components hiện có, tránh xáo trộn giao diện.

---

### 2. Thiết kế Kiến trúc & Giải pháp Kỹ thuật

```mermaid
sequenceDiagram
    autonumber
    actor User as Sinh viên / Người dùng
    participant Web as Frontend (apps/web)
    participant API as Backend (apps/api)
    participant S3 as Storage (MinIO / S3)
    participant DB as Database (PostgreSQL)

    rect rgb(240, 248, 255)
    note over User,S3: Luồng 1: Đóng góp tài liệu (Upload 2 bước)
    User->>Web: Chọn file (PDF/ZIP/DOCX <= 50MB) + Nhập metadata
    Web->>API: POST /api/v1/resources/presign-upload
    API-->>Web: Trả về { uploadUrl, fileKey }
    Web->>S3: PUT binary file lên uploadUrl (XHR theo dõi progress 0-100%)
    S3-->>Web: 200 OK
    Web->>API: POST /api/v1/resources (fileKey, title, topic, format, ...)
    API->>DB: Lưu Resource (status = 'PENDING')
    API-->>Web: Trả về Resource đã tạo
    end

    rect rgb(255, 250, 240)
    note over User,DB: Luồng 2: Tải tài liệu & Xem chi tiết
    User->>Web: Xem trang chi tiết /resources/:id
    Web->>API: GET /api/v1/resources/:id (kèm Bearer token nếu đã đăng nhập)
    API->>DB: Tăng lượt view, lấy chi tiết & reviews
    API-->>Web: Trả về data (kèm downloadUrl nếu authenticated)
    User->>Web: Bấm "Tải xuống"
    alt Chưa đăng nhập (Guest)
        Web->>User: Điều hướng sang /login kèm redirect state
    else Đã đăng nhập
        Web->>User: Kích hoạt tải tệp trực tiếp từ downloadUrl
    end
    end

    rect rgb(245, 255, 245)
    note over User,DB: Luồng 3: Kiểm duyệt tài liệu (Moderator)
    User->>Web: Mở AdminPage (tab Hàng đợi PENDING)
    Web->>API: GET /api/v1/admin/resources?status=PENDING
    API-->>Web: Danh sách tài liệu chờ duyệt
    User->>Web: Bấm "Duyệt" hoặc "Từ chối" (nhập lý do)
    Web->>API: PATCH /api/v1/admin/resources/:id/approve hoặc reject
    API->>DB: Cập nhật status, xóa Redis trending cache, ghi AuditLog
    API-->>Web: Thông báo thành công & cập nhật lại UI
    end
```

---

### 3. Kế hoạch Thực hiện Chi tiết từng Bước (Step-by-Step Plan)

#### Bước 1: Chuẩn hóa Adapter & DTO Mapping (`apps/web/src/features/resources/api/`)
- **Mục tiêu**: Làm cầu nối giữa cấu trúc dữ liệu Backend trả về và cấu trúc dữ liệu Frontend đang hiển thị để hạn chế tối đa việc phải sửa các component con.
- **Ánh xạ dữ liệu (Data Mapping)**:
  - `format` (Backend Prisma) $\leftrightarrow$ `type` (Frontend `ResourceType`).
  - `sourceType` (Backend Prisma) $\leftrightarrow$ `source` (Frontend `SourceType`).
  - `fileSize` (Backend trả về số `bytes`) $\rightarrow$ Format thành chuỗi hiển thị qua hàm `formatBytes(bytes)` (VD: `14.2 MB`).
- **Endpoints tích hợp**:
  - `GET /api/v1/resources`: Nhận query params (`q`, `topic`, `level`, `format`, `sourceType`, `page`, `limit`), trả về `{ items, pagination }`.
  - `GET /api/v1/resources/:id`: Trả về chi tiết tài liệu, reviews, trạng thái `isBookmarked`, và `downloadUrl` (nếu đã login).
  - `POST /api/v1/resources/presign-upload`: Yêu cầu cấp presigned PUT URL.
  - `POST /api/v1/resources`: Tạo tài liệu mới (PENDING).
  - `POST /api/v1/resources/:id/bookmark`: Toggle lưu tài liệu vào bộ sưu tập.
  - `POST /api/v1/resources/:id/reviews`: Gửi đánh giá 1-5 sao và bình luận.
  - `POST /api/v1/resources/:id/report`: Báo cáo vi phạm.
  - `GET /api/v1/admin/resources?status=PENDING`: Hàng đợi kiểm duyệt.
  - `PATCH /api/v1/admin/resources/:id/approve`: Phê duyệt tài liệu.
  - `PATCH /api/v1/admin/resources/:id/reject`: Từ chối kèm lý do.

---

#### Bước 2: Nâng cấp `ContributeResourceModal.tsx` (Upload 2 bước + Thanh tiến trình)
- **Mục tiêu**: Cho phép người dùng chọn tệp thực tế từ máy tính thay vì chỉ nhập link Google Drive thủ công.
- **Các thành phần giao diện & Logic**:
  1. **File Input**: Thêm trường chọn file chấp nhận các định dạng `.pdf, .docx, .zip` (hoặc switch giữa "Upload file trực tiếp" và "Nhập link liên kết ngoài").
  2. **Client-side Validation**:
     - Kiểm tra kích thước file: `file.size <= 50 * 1024 * 1024` (50MB). Nếu vượt quá báo lỗi ngay.
     - Kiểm tra đuôi file / MIME type hợp lệ.
  3. **Hàm upload nhị phân trực tiếp lên S3 qua `XMLHttpRequest`**:
     - Sử dụng `XMLHttpRequest` thay cho `fetch` cơ bản để lắng nghe sự kiện `xhr.upload.onprogress`.
     - Cập nhật state `uploadProgress` từ `0%` đến `100%`.
  4. **Thanh tiến trình (Progress Bar)**:
     - Hiển thị thanh tiến trình trực quan trong modal khi tệp đang tải lên.
     - Chặn người dùng đóng modal hoặc submit trùng lặp khi quá trình upload đang diễn ra.
  5. **Tạo bản ghi Resource**:
     - Sau khi upload lên S3 thành công, gọi `POST /api/v1/resources` với `fileKey`, `fileSize`, `title`, `topic`, `format`, `tags`, `description`.
     - Nhận phản hồi, hiển thị Toast thông báo tài liệu đã gửi thành công ở trạng thái PENDING chờ duyệt.

---

#### Bước 3: Hoàn thiện Trang Chi tiết Tài liệu `ResourceDetailPage.tsx`
- **Mục tiêu**: Kết nối toàn diện các hành động người dùng với backend API thật.
- **Các hành động cụ thể**:
  1. **Tải file (`handleDownload`)**:
     - Nếu chưa đăng nhập (`!user`): Điều hướng ngay đến `/login` kèm `state: { redirect: /resources/${id} }` và hiển thị thông báo.
     - Nếu đã đăng nhập: Sử dụng `downloadUrl` do backend trả về trực tiếp trong payload của `GET /api/v1/resources/:id` (hoặc gọi API lấy presigned download link nếu chưa có sẵn), tạo thẻ `<a>` ảo để kích hoạt tải xuống trình duyệt.
  2. **Lưu vào bộ sưu tập (`toggleBookmark`)**:
     - Thay thế việc ghi `localStorage` bằng mutation gọi `POST /api/v1/resources/:id/bookmark`.
     - Tự động cập nhật giao diện (Optimistic UI update hoặc invalidate query `resource`).
  3. **Đánh giá sao & Bình luận**:
     - Nối form đánh giá vào `POST /api/v1/resources/:id/reviews` với `rating` (1-5) và `comment`.
     - Đồng bộ lại điểm trung bình và số lượt đánh giá trên giao diện chi tiết.
  4. **Báo cáo vi phạm (`ReportModal.tsx`)**:
     - Đồng bộ danh sách lý do enum của `ReportModal` cho khớp 100% với backend: `['BAN_QUYEN', 'SAI_LECH', 'DOC_HAI', 'KHONG_PHU_HOP']`.
     - Gọi `POST /api/v1/resources/:id/report` với `detail` tối thiểu 10 ký tự. Hiển thị Toast thông báo kết quả.

---

#### Bước 4: Đồng bộ Trang Danh sách `ResourcesPage.tsx`
- **Mục tiêu**: Chuyển từ việc lọc dữ liệu cục bộ trong client-side sang gọi API tìm kiếm & lọc của PostgreSQL.
- **Xử lý State & Params**:
  - Gửi các tham số `q` (đã debounced), `topic`, `format` (tương ứng với loại tài liệu), `page`, `limit: 6` lên `useResources`.
  - Phân trang: Nhận `pagination: { page, totalPages, total }` từ API để cập nhật component `<Pagination />`.
  - Quản lý Tab:
    - Tab `all`: Lấy danh sách chung từ API (chỉ hiện `PUBLISHED`).
    - Tab `mine`: Truyền `uploaderId` hoặc lọc theo tài liệu do người dùng đóng góp.
    - Tab `saved`: Gọi danh sách tài liệu người dùng đã bookmark.

---

#### Bước 5: Cập nhật Trang Quản trị Moderator `AdminPage.tsx`
- **Mục tiêu**: Thay thế mảng mock `RESOURCES.filter(PENDING)` bằng dữ liệu từ API kiểm duyệt thực tế.
- **Các chức năng**:
  1. **Hiển thị hàng đợi duyệt**:
     - Dùng hook gọi `GET /api/v1/admin/resources?status=PENDING`.
     - Hiển thị danh sách kèm metadata: Tiêu đề, Tác giả, Môn học, Dung lượng, Ngày tạo.
  2. **Hành động Duyệt (Approve)**:
     - Bấm "Duyệt" $\rightarrow$ Gọi `PATCH /api/v1/admin/resources/:id/approve`.
     - Hiển thị Toast thông báo duyệt thành công $\rightarrow$ Tự động xóa tài liệu khỏi hàng đợi PENDING.
  3. **Hành động Từ chối (Reject)**:
     - Bấm "Từ chối" $\rightarrow$ Mở Modal yêu cầu Moderator nhập lý do từ chối (tối thiểu 5 ký tự theo quy định của backend).
     - Gửi `PATCH /api/v1/admin/resources/:id/reject` với `{ reason }`.
     - Cập nhật lại danh sách hàng đợi và thông báo kết quả.

---

### 4. Kế hoạch Kiểm thử & Tiêu chí Nghiệm thu (Testing & Acceptance Criteria)

#### 4.1. Ma trận Kịch bản Kiểm thử Nghiệp vụ (Test Scenarios)

| STT | Kịch bản kiểm thử | Dữ liệu đầu vào | Kết quả kỳ vọng |
|:---:|---|---|---|
| **TC-01** | **Upload tài liệu hợp lệ qua S3** | File PDF 5MB, tiêu đề hợp lệ, môn học CTDL | Thanh tiến trình chạy từ 0% đến 100%, file lưu vào MinIO, tài liệu tạo thành công với status `PENDING`. |
| **TC-02** | **Chặn upload file quá giới hạn** | File ZIP dung lượng 55MB | Báo lỗi ngay tại client: "Dung lượng file tối đa là 50MB", không gửi request lên S3/Backend. |
| **TC-03** | **Chặn upload file sai định dạng** | File thực thi `.exe` hoặc `.sh` | Báo lỗi định dạng không được hỗ trợ, chỉ chấp nhận PDF, DOCX, ZIP. |
| **TC-04** | **Tìm kiếm Full-Text Search debounced** | Nhập từ khóa "Dijkstra" vào ô tìm kiếm | Gửi request sau 300ms debounce, trả về đúng danh sách chứa từ khóa từ PostgreSQL. |
| **TC-05** | **Lọc kết hợp đa tiêu chí & Phân trang** | Chọn môn "CSDL", loại "SLIDE", trang 2 | API trả về đúng các bản ghi tương ứng trang 2, component Pagination cập nhật đúng số trang. |
| **TC-06** | **Tải file với vai trò Guest** | Chưa đăng nhập, bấm nút "Tải xuống" | Không tải được, chuyển hướng sang `/login` kèm `state: { redirect: /resources/:id }`. |
| **TC-07** | **Tải file với vai trò Sinh viên (Student)** | Đã đăng nhập, bấm nút "Tải xuống" | Mở URL tải có chữ ký SigV4, trình duyệt tải tệp thành công. |
| **TC-08** | **Đánh giá & Bình luận tài liệu** | Chọn 5 sao, nội dung "Tài liệu rất hay" | Ghi nhận review vào PostgreSQL, cập nhật lại điểm trung bình trên trang chi tiết. |
| **TC-09** | **Moderator duyệt tài liệu** | Tài khoản `MODERATOR`, bấm "Duyệt" trên AdminPage | Tài liệu biến mất khỏi hàng đợi PENDING, chuyển sang `PUBLISHED`, xuất hiện trên trang Resources công khai, ghi vết vào AuditLog. |
| **TC-10** | **Moderator từ chối tài liệu** | Bấm "Từ chối", nhập lý do "File bị lỗi font" | Tài liệu chuyển sang `REJECTED`, lưu lý do từ chối vào cơ sở dữ liệu. |

#### 4.2. Tiêu chí Nghiệm thu Kỹ thuật (Technical Acceptance)
- Không có lỗi type TypeScript trong cả 3 workspaces (`npm run build` thành công 100%).
- Bộ test suite hiện có của API (`apps/api`) và Web (`apps/web`) tiếp tục chạy qua (`npm test`).

---

### 5. Đánh giá Rủi ro Kỹ thuật & Phương án Giảm thiểu (Risks & Mitigation)

| Rủi ro | Mức độ | Phương án xử lý / Giảm thiểu |
|---|:---:|---|
| **CORS trên MinIO/S3 khi Client PUT trực tiếp** | **Cao** | Bucket trên MinIO/S3 phải bật CORS cho phép origin `http://localhost:5173` với method `PUT`, headers `*`. Nếu CORS bị chặn, trình duyệt sẽ từ chối upload ngay tại bước 2. |
| **Tập tin "mồ côi" (Ghost files) trên S3** | **Trung bình** | Người dùng upload thành công lên S3 nhưng đóng tab trình duyệt trước khi bước tạo Resource trên Backend hoàn tất. *Giải pháp*: Thiết lập lifecycle policy trên S3 bucket tự xóa các file tạm sau 24h nếu chưa liên kết với bản ghi database. |
| **Token hết hạn khi đang tải file dung lượng lớn** | **Thấp** | Quá trình upload trực tiếp từ client lên S3 dùng Presigned URL có thời hạn độc lập (15 phút), không phụ thuộc vào JWT Access Token tại thời điểm truyền luồng nhị phân. |
| **Lệch cấu trúc enum báo cáo vi phạm** | **Thấp** | Đồng bộ enum lý do trong `ReportModal.tsx` khớp hoàn toàn với `ReportResourceSchema` (`BAN_QUYEN`, `SAI_LECH`, `DOC_HAI`, `KHONG_PHU_HOP`) để tránh lỗi 400 Bad Request. |

---

### 6. Các Quyết định Kiến trúc & Đề xuất Thảo luận với Người dùng

1. **Phương thức Phân trang trên ResourcesPage**:
   - *Hiện trạng*: Backend hỗ trợ cả Cursor Pagination và Offset Pagination (`page`, `limit`).
   - *Đề xuất*: Giữ nguyên cơ chế **Offset Pagination (`page`, `limit`)** kết hợp component `<Pagination />` hiện tại của Frontend để giảm thiểu thay đổi UI và đáp ứng đúng giao diện hiện có của sinh viên.
2. **Xử lý Kích thước Tệp (`fileSize`)**:
   - *Hiện trạng*: Backend lưu `fileSize` dạng số nguyên (bytes, ví dụ `15728640`), trong khi Mock API trước đây lưu dạng chuỗi (`"15 MB"`).
   - *Đề xuất*: Sử dụng hàm tiện ích `formatBytes` ở frontend để tự động hiển thị dạng `KB / MB / GB` thân thiện với người dùng.
3. **Modal Từ chối của Moderator**:
   - *Hiện trạng*: Giao diện cũ bấm "Từ chối" là xóa mock ngay lập tức.
   - *Đề xuất*: Bổ sung một Modal nhỏ nhập lý do từ chối (tối thiểu 5 ký tự) trước khi gửi API, nhằm đảm bảo đúng ràng buộc của backend và cung cấp phản hồi rõ ràng cho sinh viên đóng góp.
