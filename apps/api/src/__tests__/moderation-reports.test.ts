import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../index.js';
import { prisma } from '../config/prisma.js';
import { redis } from '../config/redis.js';

describe('Moderation Reports, Temporary Hide & Conflict-of-Interest Tests', () => {
  let adminToken = '';
  let modToken = '';
  let lecturerToken = '';
  let studentToken = '';
  const createdResourceIds: string[] = [];

  beforeAll(async () => {
    const login = async (email: string) => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email, password: 'password123' });
      expect(res.status).toBe(200);
      return res.body.data.accessToken as string;
    };

    adminToken = await login('admin@devstudy.edu.vn');
    modToken = await login('mod@devstudy.edu.vn');
    lecturerToken = await login('tuan.tm@hust.edu.vn');
    studentToken = await login('huy.nd@edu.vn');
  });

  afterAll(async () => {
    if (createdResourceIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: { resource: 'Resource', resourceId: { in: createdResourceIds } },
      });
      await prisma.resource.deleteMany({
        where: { id: { in: createdResourceIds } },
      });
    }
    await prisma.$disconnect();
    redis.disconnect();
  });

  it('Luồng đầy đủ: Ẩn tạm thời (HIDDEN) -> Không vi phạm (DISMISSED & khôi phục) -> Vi phạm (RESOLVED & REJECTED)', async () => {
    const uniqueUrl = `https://example.edu.vn/docs/mod-flow-${Date.now()}.pdf`;
    const createRes = await request(app)
      .post('/api/v1/resources')
      .set('Authorization', `Bearer ${lecturerToken}`)
      .send({
        title: `Tài liệu kiểm thử xử lý báo cáo ${Date.now()}`,
        description: 'Tài liệu phục vụ kiểm thử chu trình tạm ẩn, khôi phục và gỡ bỏ khi vi phạm.',
        topic: 'CSDL',
        type: 'SLIDE',
        url: uniqueUrl,
      });
    expect(createRes.status).toBe(201);
    const resourceId = createRes.body.data.id;
    createdResourceIds.push(resourceId);

    const approveRes = await request(app)
      .patch(`/api/v1/admin/resources/${resourceId}/approve`)
      .set('Authorization', `Bearer ${modToken}`);
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe('PUBLISHED');

    // 1. Student báo cáo -> Moderator ẩn tạm thời (HIDDEN)
    const rep1 = await request(app)
      .post(`/api/v1/resources/${resourceId}/report`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        reason: 'BAN_QUYEN',
        detail: 'Báo cáo nghi ngờ trùng lặp giáo trình có bản quyền để Moderator kiểm tra.',
      });
    expect(rep1.status).toBe(201);

    const hideRes = await request(app)
      .patch(`/api/v1/admin/resources/${resourceId}/hide`)
      .set('Authorization', `Bearer ${modToken}`)
      .send({ reason: 'Tạm ẩn để xác minh bản quyền nội dung' });
    expect(hideRes.status).toBe(200);
    expect(hideRes.body.data.status).toBe('HIDDEN');

    // Guest không xem được tài liệu đang HIDDEN
    const guestWhileHidden = await request(app).get(`/api/v1/resources/${resourceId}`);
    expect(guestWhileHidden.status).toBe(404);

    // 2. Moderator kết luận NO_VIOLATION -> Report DISMISSED & tài liệu khôi phục PUBLISHED
    const noViolationRes = await request(app)
      .patch(`/api/v1/admin/resources/reports/${rep1.body.data.id}/resolve`)
      .set('Authorization', `Bearer ${modToken}`)
      .send({ decision: 'NO_VIOLATION', note: 'Đã kiểm tra hợp lệ' });
    expect(noViolationRes.status).toBe(200);
    expect(noViolationRes.body.data.status).toBe('DISMISSED');

    const guestAfterRestore = await request(app).get(`/api/v1/resources/${resourceId}`);
    expect(guestAfterRestore.status).toBe(200);
    expect(guestAfterRestore.body.data.status).toBe('PUBLISHED');

    // 3. Student báo cáo lần 2 -> Moderator kết luận VIOLATION -> Report RESOLVED & tài liệu REJECTED
    const rep2 = await request(app)
      .post(`/api/v1/resources/${resourceId}/report`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        reason: 'SAI_LECH',
        detail: 'Phát hiện tài liệu chứa nội dung học thuật sai lệch nghiêm trọng.',
      });
    expect(rep2.status).toBe(201);

    const violationRes = await request(app)
      .patch(`/api/v1/admin/resources/reports/${rep2.body.data.id}/resolve`)
      .set('Authorization', `Bearer ${modToken}`)
      .send({
        decision: 'VIOLATION',
        note: 'Xác nhận nội dung sai lệch, gỡ khỏi thư viện công khai',
      });
    expect(violationRes.status).toBe(200);
    expect(violationRes.body.data.status).toBe('RESOLVED');

    const afterReject = await request(app).get(`/api/v1/resources/${resourceId}`);
    expect(afterReject.status).toBe(404);
  });

  it('Chặn xung đột lợi ích: MODERATOR không thể duyệt/ẩn/xử lý báo cáo trên nội dung do ADMIN sở hữu', async () => {
    const adminResUrl = `https://example.edu.vn/docs/admin-owned-${Date.now()}.pdf`;
    const createByAdmin = await request(app)
      .post('/api/v1/resources')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: `Tài liệu thuộc quyền Admin ${Date.now()}`,
        description: 'Tài liệu do Admin tạo để kiểm tra quy tắc xung đột lợi ích với Moderator.',
        topic: 'HDH',
        type: 'TEXTBOOK',
        url: adminResUrl,
      });
    expect(createByAdmin.status).toBe(201);
    const adminResourceId = createByAdmin.body.data.id;
    createdResourceIds.push(adminResourceId);

    // Moderator cố duyệt tài liệu của Admin -> 403 MODERATION_CONFLICT
    const modApprove = await request(app)
      .patch(`/api/v1/admin/resources/${adminResourceId}/approve`)
      .set('Authorization', `Bearer ${modToken}`);
    expect(modApprove.status).toBe(403);
    expect(modApprove.body.error.code).toBe('MODERATION_CONFLICT');

    // Admin tự duyệt được -> PUBLISHED
    const adminApprove = await request(app)
      .patch(`/api/v1/admin/resources/${adminResourceId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminApprove.status).toBe(200);

    // Student báo cáo tài liệu của Admin
    const rep = await request(app)
      .post(`/api/v1/resources/${adminResourceId}/report`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        reason: 'KHAC',
        detail: 'Kiểm thử báo cáo nội dung thuộc sở hữu của Admin.',
      });
    expect(rep.status).toBe(201);

    // Moderator cố ẩn hoặc xử lý báo cáo tài liệu của Admin -> 403 MODERATION_CONFLICT
    const modHide = await request(app)
      .patch(`/api/v1/admin/resources/${adminResourceId}/hide`)
      .set('Authorization', `Bearer ${modToken}`)
      .send({ reason: 'Thử ẩn tài liệu của Admin' });
    expect(modHide.status).toBe(403);
    expect(modHide.body.error.code).toBe('MODERATION_CONFLICT');

    const modResolve = await request(app)
      .patch(`/api/v1/admin/resources/reports/${rep.body.data.id}/resolve`)
      .set('Authorization', `Bearer ${modToken}`)
      .send({ decision: 'NO_VIOLATION' });
    expect(modResolve.status).toBe(403);
    expect(modResolve.body.error.code).toBe('MODERATION_CONFLICT');

    // Admin xử lý được
    const adminResolve = await request(app)
      .patch(`/api/v1/admin/resources/reports/${rep.body.data.id}/resolve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'NO_VIOLATION' });
    expect(adminResolve.status).toBe(200);
  });
});
