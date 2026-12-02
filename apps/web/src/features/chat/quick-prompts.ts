import type { ChatPageContext } from '@devstudy/shared';

export function buildChatPageContext(pathname: string, pageTitle?: string): ChatPageContext {
  const cleanPath = pathname || '/';
  const courseMatch = cleanPath.match(/^\/courses\/([^/?#]+)/);
  const resourceMatch = cleanPath.match(/^\/resources\/([^/?#]+)/);

  return {
    path: cleanPath,
    ...(pageTitle ? { pageTitle: pageTitle.slice(0, 160) } : {}),
    ...(courseMatch?.[1]
      ? { entityId: courseMatch[1] }
      : resourceMatch?.[1]
        ? { entityId: resourceMatch[1] }
        : {}),
  };
}

export function getQuickPromptsForPath(pathname: string): string[] {
  const path = pathname || '/';

  if (path.startsWith('/courses/')) {
    return [
      'Tóm tắt các kiến thức trọng tâm cần nắm của khoá học này',
      'Gợi ý lộ trình tự học khoá này trong 4 tuần cho sinh viên CNTT',
      'Cho ví dụ bài tập thực hành nhỏ liên quan đến chủ đề khoá học',
    ];
  }

  if (path.startsWith('/courses')) {
    return [
      'Nên học CTDL & Giải thuật trước hay lập trình Web trước?',
      'Gợi ý lộ trình chuẩn bị kiến thức để làm đồ án Fullstack',
      'So sánh sự khác biệt giữa REST API và GraphQL',
    ];
  }

  if (path.startsWith('/resources/')) {
    return [
      'Tóm tắt nhanh những ý cốt lõi của tài liệu này',
      'Tạo 3 câu hỏi trắc nghiệm tự kiểm tra kiến thức từ chủ đề tài liệu',
      'Giải thích các thuật ngữ quan trọng thường gặp trong chủ đề này',
    ];
  }

  if (path.startsWith('/resources')) {
    return [
      'Cách ghi chép và ôn tập hiệu quả môn Cơ sở dữ liệu',
      'Tóm tắt các dạng bài hay ra thi trong môn Hệ điều hành',
      'Giải thích sự khác nhau giữa TCP và UDP kèm ví dụ thực tế',
    ];
  }

  if (path.startsWith('/playground')) {
    return [
      'Phân tích độ phức tạp Big-O và gợi ý tối ưu thuật toán',
      'Giải thích các lỗi Runtime Error (TLE, MLE, Segfault) hay gặp khi chạy code',
      'Viết mẫu thuật toán Binary Search bằng C++ và Python không bị tràn số',
    ];
  }

  if (path.startsWith('/practice')) {
    return [
      'Ôn nhanh 5 khái niệm hay bị bẫy nhất trong đề thi CTDL & CSDL',
      'Giải thích 4 điều kiện Coffman gây Deadlock trong Hệ điều hành',
      'So sánh B-Tree Index và Hash Index trong PostgreSQL',
    ];
  }

  return [
    'Giải thích sự khác nhau giữa Process và Thread trong Hệ điều hành',
    'Cách tối ưu truy vấn SQL chậm bằng Index trong PostgreSQL',
    'Viết hàm tìm kiếm nhị phân (Binary Search) chuẩn bằng Python kèm phân tích Big-O',
    'Gợi ý lộ trình tự học Backend cho sinh viên năm 2-3 ngành CNTT',
  ];
}
