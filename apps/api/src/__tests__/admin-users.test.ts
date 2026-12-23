import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../index.js';
import { prisma } from '../config/prisma.js';
import { redis } from '../config/redis.js';

describe('Admin Users, Roles, Lock & Plan Management Integration Tests', () => {
  const ts = Date.now();
  const targetEmail = `admin_target_${ts}@edu.vn`;
  let adminToken = '';
  let adminId = '';
  let modToken = '';
  let studentToken = '';
  let targetUserId = '';
  let targetAccessToken = '';

  beforeAll(async () => {
    const login = async (email: string) => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email, password: 'password123' });
      expect(res.status).toBe(200);
      return res.body.data as { accessToken: string; user: { id: string } };
    };

    const adminAuth = await login('admin@devstudy.edu.vn');
    adminToken = adminAuth.accessToken;
    adminId = adminAuth.user.id;
    modToken = (await login('mod@devstudy.edu.vn')).accessToken;
    studentToken = (await login('huy.nd@edu.vn')).accessToken;

    const reg = await request(app).post('/api/v1/auth/register').send({
      displayName: 'Target Admin Test User',
      email: targetEmail,
      studentId: '20249999',
      university: 'ĐH Bách Khoa Hà Nội',
      password: 'password123',
      confirmPassword: 'password123',
      agree: true,
    });
    expect(reg.status).toBe(201);
    targetUserId = reg.body.data.user.id;
    targetAccessToken = reg.body.data.accessToken;
  });

  afterAll(async () => {
    if (targetUserId) {
      await prisma.auditLog.deleteMany({
        where: {
          OR: [{ resourceId: targetUserId }, { userId: targetUserId }],
        },
      });
      await prisma.subscription.deleteMany({ where: { userId: targetUserId } });
      await prisma.refreshToken.deleteMany({ where: { userId: targetUserId } });
      await prisma.user.deleteMany({ where: { id: targetUserId } });
    }
    await prisma.$disconnect();
    redis.disconnect();
  });

  it('Phân quyền /api/v1/admin/users và /audit-logs: Guest 401, Student/Mod 403, Admin 200', async () => {
    expect((await request(app).get('/api/v1/admin/users')).status).toBe(401);
    expect(
      (
        await request(app)
          .get('/api/v1/admin/users')
          .set('Authorization', `Bearer ${studentToken}`)
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .get('/api/v1/admin/users')
          .set('Authorization', `Bearer ${modToken}`)
      ).status
    ).toBe(403);

    const listRes = await request(app)
      .get(`/api/v1/admin/users?q=${encodeURIComponent(targetEmail)}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);
    expect(listRes.body.data[0].email).toBe(targetEmail);
    expect(listRes.body.data[0].role).toBe('STUDENT');
    expect(listRes.body.data[0].plan).toBe('FREE');
    expect(listRes.body.data[0].status).toBe('ACTIVE');
    expect(listRes.body.meta.total).toBe(1);
  });

  it('Đổi role áp dụng tức thời ở requireAuth, không làm đổi plan và ghi AuditLog', async () => {
    const roleRes = await request(app)
      .patch(`/api/v1/admin/users/${targetUserId}/role`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'MODERATOR', reason: 'Bổ nhiệm kiểm duyệt viên thử nghiệm' });
    expect(roleRes.status).toBe(200);
    expect(roleRes.body.data.role).toBe('MODERATOR');
    expect(roleRes.body.data.plan).toBe('FREE');

    // Token cũ (mang claim role=STUDENT) vẫn ngay lập tức truy cập được route MODERATOR nhờ DB sync
    const modQueueRes = await request(app)
      .get('/api/v1/admin/resources?status=PENDING')
      .set('Authorization', `Bearer ${targetAccessToken}`);
    expect(modQueueRes.status).toBe(200);

    const logRes = await request(app)
      .get(`/api/v1/admin/audit-logs?action=USER_ROLE_CHANGE&limit=10`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(logRes.status).toBe(200);
    expect(logRes.body.data.some((l: any) => l.resourceId === targetUserId)).toBe(true);
  });

  it('Cấp & thu hồi gói Premium độc lập với role và ghi AuditLog', async () => {
    const grantRes = await request(app)
      .patch(`/api/v1/admin/users/${targetUserId}/plan`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'GRANT_PREMIUM', durationDays: 30, reason: 'Cấp học bổng Premium 30 ngày' });
    expect(grantRes.status).toBe(200);
    expect(grantRes.body.data.plan).toBe('PREMIUM');
    expect(grantRes.body.data.role).toBe('MODERATOR');

    const subRes = await request(app)
      .get('/api/v1/subscriptions/me')
      .set('Authorization', `Bearer ${targetAccessToken}`);
    expect(subRes.status).toBe(200);
    expect(subRes.body.data.effectiveTier).toBe('PREMIUM');

    const revokeRes = await request(app)
      .patch(`/api/v1/admin/users/${targetUserId}/plan`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'REVOKE_PREMIUM', reason: 'Thu hồi quyền lợi Premium thử nghiệm' });
    expect(revokeRes.status).toBe(200);
    expect(revokeRes.body.data.plan).toBe('FREE');
    expect(revokeRes.body.data.role).toBe('MODERATOR');
  });

  it('Khoá tài khoản thu hồi phiên & chặn login/token cũ (403 ACCOUNT_LOCKED), mở khoá hoạt động lại', async () => {
    const lockRes = await request(app)
      .patch(`/api/v1/admin/users/${targetUserId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'LOCKED', reason: 'Kiểm thử khoá tài khoản vi phạm' });
    expect(lockRes.status).toBe(200);
    expect(lockRes.body.data.status).toBe('LOCKED');

    // Token đang cầm bị chặn ngay với 403 ACCOUNT_LOCKED
    const meBlocked = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${targetAccessToken}`);
    expect(meBlocked.status).toBe(403);
    expect(meBlocked.body.error.code).toBe('ACCOUNT_LOCKED');

    // Login mới bị chặn 403 ACCOUNT_LOCKED
    const loginBlocked = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: targetEmail, password: 'password123' });
    expect(loginBlocked.status).toBe(403);
    expect(loginBlocked.body.error.code).toBe('ACCOUNT_LOCKED');

    // Mở khoá lại
    const unlockRes = await request(app)
      .patch(`/api/v1/admin/users/${targetUserId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'ACTIVE', reason: 'Mở khoá sau khi kiểm tra xong' });
    expect(unlockRes.status).toBe(200);
    expect(unlockRes.body.data.status).toBe('ACTIVE');

    const loginOk = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: targetEmail, password: 'password123' });
    expect(loginOk.status).toBe(200);
  });

  it('Admin không thể tự đổi role hoặc tự khoá chính tài khoản của mình', async () => {
    const selfRole = await request(app)
      .patch(`/api/v1/admin/users/${adminId}/role`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'STUDENT', reason: 'Thử tự hạ quyền' });
    expect(selfRole.status).toBe(400);
    expect(selfRole.body.error.code).toBe('CANNOT_MODIFY_SELF');

    const selfLock = await request(app)
      .patch(`/api/v1/admin/users/${adminId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'LOCKED', reason: 'Thử tự khoá chính mình' });
    expect(selfLock.status).toBe(400);
    expect(selfLock.body.error.code).toBe('CANNOT_MODIFY_SELF');
  });
});
