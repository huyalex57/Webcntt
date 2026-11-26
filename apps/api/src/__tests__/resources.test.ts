import { describe, it, expect, vi, beforeAll } from 'vitest';
import { generateAccessToken } from '../utils/token.js';
import {
  createPresignedUploadUrl,
  createPresignedDownloadUrl,
  validateMimeType,
  validateFileSize,
  generateFileKey,
} from '../services/s3.service.js';
import {
  PresignUploadInputSchema,
  CreateResourceSchema,
  ResourceQuerySchema,
  CreateReviewSchema,
  ReportResourceSchema,
  RejectResourceSchema,
} from '@devstudy/shared';
import { requireAuth } from '../middlewares/requireAuth.js';
import { requireRole } from '../middlewares/requireRole.js';
import { validateBody } from '../middlewares/validate.js';
import { ResourcesController } from '../modules/resources/resources.controller.js';

function createMockReqRes(options: {
  headers?: Record<string, string>;
  body?: any;
  params?: any;
  query?: any;
  user?: any;
} = {}) {
  const req: any = {
    headers: options.headers || {},
    body: options.body || {},
    params: options.params || {},
    query: options.query || {},
    user: options.user,
  };

  let statusCode = 200;
  let responseData: any = null;

  const res: any = {
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(data: any) {
      responseData = data;
      return res;
    },
  };

  const next = vi.fn();

  return {
    req,
    res,
    next,
    getStatusCode: () => statusCode,
    getResponseData: () => responseData,
  };
}

describe('Resources & MinIO/S3 Module Tests', () => {
  let studentToken: string;
  let moderatorToken: string;
  let adminToken: string;

  beforeAll(() => {
    studentToken = generateAccessToken({
      userId: 'test-student-id-123',
      role: 'STUDENT',
      plan: 'FREE',
    });

    moderatorToken = generateAccessToken({
      userId: 'test-mod-id-456',
      role: 'MODERATOR',
      plan: 'FREE',
    });

    adminToken = generateAccessToken({
      userId: 'test-admin-id-789',
      role: 'ADMIN',
      plan: 'PREMIUM',
    });
  });

  describe('1. S3 / MinIO Presigned URL Unit Tests', () => {
    it('Chấp nhận đúng các định dạng MIME hợp lệ (PDF, ZIP, DOCX)', () => {
      expect(validateMimeType('application/pdf')).toBe(true);
      expect(validateMimeType('application/zip')).toBe(true);
      expect(validateMimeType('application/x-zip-compressed')).toBe(true);
      expect(
        validateMimeType(
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        )
      ).toBe(true);
    });

    it('Từ chối các MIME type không an toàn hoặc không được hỗ trợ', () => {
      expect(validateMimeType('application/x-msdownload')).toBe(false); // .exe
      expect(validateMimeType('application/x-sh')).toBe(false); // .sh
      expect(validateMimeType('video/mp4')).toBe(false);
      expect(validateMimeType('image/png')).toBe(false);
    });

    it('Kiểm tra giới hạn dung lượng file tối đa 50MB', () => {
      expect(validateFileSize(1024)).toBe(true);
      expect(validateFileSize(50 * 1024 * 1024)).toBe(true); // 50MB
      expect(validateFileSize(50 * 1024 * 1024 + 1)).toBe(false); // > 50MB
      expect(validateFileSize(0)).toBe(false);
      expect(validateFileSize(-100)).toBe(false);
    });

    it('Sinh S3 key an toàn không chứa ký tự đặc biệt', () => {
      const key = generateFileKey('CTDL', 'Bai_Tap_Cay_AVL (final).pdf');
      expect(key.startsWith('resources/ctdl/')).toBe(true);
      expect(key.endsWith('.pdf')).toBe(true);
      expect(key).not.toContain(' ');
      expect(key).not.toContain('(');
    });

    it('Sinh Presigned Upload URL (PUT) đúng chuẩn AWS Signature Version 4', async () => {
      const result = await createPresignedUploadUrl({
        fileName: 'GiaoTrinh_DSA.pdf',
        fileType: 'application/pdf',
        fileSize: 15 * 1024 * 1024,
        topic: 'CTDL',
        userId: 'student-1',
      });

      expect(result.uploadUrl).toBeDefined();
      expect(result.uploadUrl).toContain('X-Amz-Algorithm=AWS4-HMAC-SHA256');
      expect(result.uploadUrl).toContain('X-Amz-Credential=');
      expect(result.uploadUrl).toContain('X-Amz-Signature=');
      expect(result.fileKey.startsWith('resources/ctdl/')).toBe(true);
      expect(result.expiresAt).toBeDefined();
    });

    it('Sinh Presigned Download URL (GET) có attachment disposition', async () => {
      const downloadUrl = await createPresignedDownloadUrl({
        fileKey: 'resources/ctdl/test-file.pdf',
        fileName: 'Tài Liệu Giải Thuật.pdf',
        expiresInSeconds: 300,
      });

      expect(downloadUrl).toContain('X-Amz-Algorithm=AWS4-HMAC-SHA256');
      expect(downloadUrl).toContain('response-content-disposition=');
    });
  });

  describe('2. Zod Validation Schemas Tests', () => {
    it('PresignUploadInputSchema validate thành công input hợp lệ', () => {
      const parsed = PresignUploadInputSchema.safeParse({
        fileName: 'slide-chapter1.pdf',
        fileType: 'application/pdf',
        fileSize: 10 * 1024 * 1024,
        topic: 'CTDL',
      });
      expect(parsed.success).toBe(true);
    });

    it('PresignUploadInputSchema từ chối file vượt quá 50MB', () => {
      const parsed = PresignUploadInputSchema.safeParse({
        fileName: 'heavy-file.zip',
        fileType: 'application/zip',
        fileSize: 60 * 1024 * 1024,
        topic: 'CTDL',
      });
      expect(parsed.success).toBe(false);
    });

    it('CreateResourceSchema yêu cầu ít nhất fileKey hoặc url', () => {
      const invalid = CreateResourceSchema.safeParse({
        title: 'Giáo trình Cấu trúc dữ liệu',
        description: 'Mô tả chi tiết giáo trình đầy đủ',
        topic: 'CTDL',
        format: 'TEXTBOOK',
        tags: ['dsa', 'c++'],
      });
      expect(invalid.success).toBe(false);

      const validWithKey = CreateResourceSchema.safeParse({
        title: 'Giáo trình Cấu trúc dữ liệu',
        description: 'Mô tả chi tiết giáo trình đầy đủ',
        topic: 'CTDL',
        format: 'TEXTBOOK',
        fileKey: 'resources/ctdl/test.pdf',
        tags: ['dsa', 'c++'],
      });
      expect(validWithKey.success).toBe(true);
    });

    it('CreateReviewSchema chỉ cho phép rating từ 1 đến 5', () => {
      expect(CreateReviewSchema.safeParse({ rating: 5 }).success).toBe(true);
      expect(CreateReviewSchema.safeParse({ rating: 1 }).success).toBe(true);
      expect(CreateReviewSchema.safeParse({ rating: 6 }).success).toBe(false);
      expect(CreateReviewSchema.safeParse({ rating: 0 }).success).toBe(false);
    });

    it('ReportResourceSchema bắt buộc lý do enum và mô tả tối thiểu 10 ký tự', () => {
      const tooShort = ReportResourceSchema.safeParse({
        reason: 'BAN_QUYEN',
        detail: 'Ngắn',
      });
      expect(tooShort.success).toBe(false);

      const valid = ReportResourceSchema.safeParse({
        reason: 'BAN_QUYEN',
        detail: 'Tài liệu này sao chép sách không trích nguồn',
      });
      expect(valid.success).toBe(true);
    });

    it('RejectResourceSchema yêu cầu lý do từ chối tối thiểu 5 ký tự', () => {
      expect(RejectResourceSchema.safeParse({ reason: 'Lỗi' }).success).toBe(false);
      expect(RejectResourceSchema.safeParse({ reason: 'File bị lỗi font không đọc được' }).success).toBe(true);
    });

    it('ResourceQuerySchema parse đúng bộ lọc và cursor pagination', () => {
      const parsed = ResourceQuerySchema.safeParse({
        q: 'thuật toán Dijkstra',
        topic: 'CTDL',
        level: 'TRUNG_BINH',
        format: 'SLIDE',
        limit: '15',
      });
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.limit).toBe(15);
        expect(parsed.data.topic).toBe('CTDL');
        expect(parsed.data.q).toBe('thuật toán Dijkstra');
      }
    });
  });

  describe('3. Middleware Auth & Role Gating Tests', () => {
    it('requireAuth chặn yêu cầu khi không có Authorization header (401 UNAUTHORIZED)', () => {
      const { req, res, next, getStatusCode, getResponseData } = createMockReqRes();
      requireAuth(req, res, next);

      expect(getStatusCode()).toBe(401);
      expect(getResponseData().error.code).toBe('UNAUTHORIZED');
      expect(next).not.toHaveBeenCalled();
    });

    it('requireAuth chặn yêu cầu khi token sai hoặc giả mạo (401 INVALID_TOKEN)', () => {
      const { req, res, next, getStatusCode, getResponseData } = createMockReqRes({
        headers: { authorization: 'Bearer invalid.token.payload' },
      });
      requireAuth(req, res, next);

      expect(getStatusCode()).toBe(401);
      expect(getResponseData().error.code).toBe('INVALID_TOKEN');
      expect(next).not.toHaveBeenCalled();
    });

    it('requireAuth giải mã token hợp lệ và chuyển tiếp qua next()', () => {
      const { req, res, next } = createMockReqRes({
        headers: { authorization: `Bearer ${studentToken}` },
      });
      requireAuth(req, res, next);

      expect(next).toHaveBeenCalled();
      expect(req.user).toBeDefined();
      expect(req.user.userId).toBe('test-student-id-123');
      expect(req.user.role).toBe('STUDENT');
    });

    it('requireRole chặn người dùng chưa xác thực (401 UNAUTHORIZED)', () => {
      const { req, res, next, getStatusCode, getResponseData } = createMockReqRes();
      const roleMiddleware = requireRole('MODERATOR', 'ADMIN');
      roleMiddleware(req, res, next);

      expect(getStatusCode()).toBe(401);
      expect(getResponseData().error.code).toBe('UNAUTHORIZED');
      expect(next).not.toHaveBeenCalled();
    });

    it('requireRole("MODERATOR", "ADMIN") chặn vai trò STUDENT (403 FORBIDDEN_ROLE)', () => {
      const { req, res, next, getStatusCode, getResponseData } = createMockReqRes({
        user: { userId: 'student-1', role: 'STUDENT', plan: 'FREE' },
      });
      const roleMiddleware = requireRole('MODERATOR', 'ADMIN');
      roleMiddleware(req, res, next);

      expect(getStatusCode()).toBe(403);
      expect(getResponseData().error.code).toBe('FORBIDDEN_ROLE');
      expect(next).not.toHaveBeenCalled();
    });

    it('requireRole("MODERATOR", "ADMIN") cho phép MODERATOR vượt qua', () => {
      const { req, res, next } = createMockReqRes({
        user: { userId: 'mod-1', role: 'MODERATOR', plan: 'FREE' },
      });
      const roleMiddleware = requireRole('MODERATOR', 'ADMIN');
      roleMiddleware(req, res, next);

      expect(next).toHaveBeenCalled();
    });

    it('requireRole("MODERATOR", "ADMIN") cho phép ADMIN vượt qua', () => {
      const { req, res, next } = createMockReqRes({
        user: { userId: 'admin-1', role: 'ADMIN', plan: 'PREMIUM' },
      });
      const roleMiddleware = requireRole('MODERATOR', 'ADMIN');
      roleMiddleware(req, res, next);

      expect(next).toHaveBeenCalled();
    });
  });

  describe('4. Resource Controller Unit Tests', () => {
    it('validateBody chặn payload thiếu dữ liệu bắt buộc (400 VALIDATION_ERROR)', () => {
      const { req, res, next, getStatusCode, getResponseData } = createMockReqRes({
        body: {
          // Thiếu fileName, fileType, fileSize
          topic: 'CTDL',
        },
      });
      const validator = validateBody(PresignUploadInputSchema);
      validator(req, res, next);

      expect(getStatusCode()).toBe(400);
      expect(getResponseData().error.code).toBe('VALIDATION_ERROR');
      expect(next).not.toHaveBeenCalled();
    });

    it('validateBody cho qua payload hợp lệ', () => {
      const { req, res, next } = createMockReqRes({
        body: {
          fileName: 'slidedemo.pdf',
          fileType: 'application/pdf',
          fileSize: 1024 * 1024,
          topic: 'CTDL',
        },
      });
      const validator = validateBody(PresignUploadInputSchema);
      validator(req, res, next);

      expect(next).toHaveBeenCalled();
      expect(req.body.fileName).toBe('slidedemo.pdf');
    });

    it('ResourcesController.presignUpload trả về uploadUrl và fileKey', async () => {
      const { req, res, getStatusCode, getResponseData } = createMockReqRes({
        user: { userId: 'test-student-id-123', role: 'STUDENT', plan: 'FREE' },
        body: {
          fileName: 'bai-giang-tri-tue-nhan-tao.pdf',
          fileType: 'application/pdf',
          fileSize: 5 * 1024 * 1024,
          topic: 'AI_DS',
        },
      });

      await ResourcesController.presignUpload(req, res);

      expect(getStatusCode()).toBe(200);
      const data = getResponseData().data;
      expect(data.uploadUrl).toBeDefined();
      expect(data.uploadUrl).toContain('X-Amz-Signature=');
      expect(data.fileKey).toBeDefined();
      expect(data.fileKey.startsWith('resources/ai_ds/')).toBe(true);
    });
  });
});
