import { describe, it, expect } from 'vitest';
import { formatBytes, mapApiResource } from '../queries';

describe('Frontend Resources API & DTO Adapters', () => {
  describe('formatBytes helper', () => {
    it('Chuyển đổi đúng định dạng kích thước tệp', () => {
      expect(formatBytes(0)).toBe('0 B');
      expect(formatBytes(null)).toBe('0 B');
      expect(formatBytes(undefined)).toBe('0 B');
      expect(formatBytes(1024)).toBe('1 KB');
      expect(formatBytes(15 * 1024 * 1024)).toBe('15 MB');
      expect(formatBytes(2.5 * 1024 * 1024)).toBe('2.5 MB');
    });
  });

  describe('mapApiResource DTO adapter', () => {
    it('Chuẩn hóa dữ liệu từ Backend Prisma trả về cho Frontend UI components', () => {
      const rawBackend = {
        id: 'res-123',
        title: 'Giáo trình Cấu trúc dữ liệu và Giải thuật',
        description: 'Tài liệu chi tiết môn học',
        topic: 'CTDL',
        level: 'TRUNG_BINH',
        format: 'TEXTBOOK',
        sourceType: 'OFFICIAL',
        url: null,
        fileSize: 15728640, // 15MB
        downloads: 120,
        views: 450,
        rating: 4.8,
        ratingCount: 35,
        author: 'Bộ môn KHMT',
        authorId: 'user-gv-1',
        tags: ['dsa', 'c++'],
        collectionsCount: 20,
        isBookmarked: true,
        requiresAuth: false,
        downloadUrl: 'http://localhost:9000/devstudy-uploads/res.pdf?signature=abc',
        reviews: [
          {
            id: 'rev-1',
            user: 'Huy Nguyễn',
            rating: 5,
            comment: 'Tài liệu chuẩn mực!',
            createdAt: '2026-11-20T10:00:00.000Z',
          },
        ],
        createdAt: '2026-11-15T08:00:00.000Z',
      };

      const mapped = mapApiResource(rawBackend);

      // Kiểm tra tương thích ngược trường type <-> format
      expect(mapped.type).toBe('TEXTBOOK');
      expect(mapped.format).toBe('TEXTBOOK');

      // Kiểm tra tương thích ngược trường source <-> sourceType
      expect(mapped.source).toBe('OFFICIAL');
      expect(mapped.sourceType).toBe('OFFICIAL');

      // Kiểm tra format kích thước tệp hiển thị
      expect(mapped.fileSize).toBe('15 MB');

      // Kiểm tra các trường bổ trợ chi tiết
      expect(mapped.isBookmarked).toBe(true);
      expect(mapped.downloadUrl).toContain('signature=abc');
      expect(mapped.reviews.length).toBe(1);
      expect(mapped.reviews[0].user).toBe('Huy Nguyễn');
    });

    it('Xử lý an toàn khi backend thiếu trường hoặc null', () => {
      const emptyItem = {
        id: 'res-empty',
        title: 'Tài liệu mẫu',
      };

      const mapped = mapApiResource(emptyItem);

      expect(mapped.id).toBe('res-empty');
      expect(mapped.title).toBe('Tài liệu mẫu');
      expect(mapped.downloads).toBe(0);
      expect(mapped.rating).toBe(0);
      expect(mapped.fileSize).toBe('N/A');
      expect(mapped.tags).toEqual([]);
      expect(mapped.reviews).toEqual([]);
      expect(mapped.isBookmarked).toBe(false);
    });
  });
});
