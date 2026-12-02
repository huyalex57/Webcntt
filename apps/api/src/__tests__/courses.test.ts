import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../index.js';
import { prisma } from '../config/prisma.js';
import { redis } from '../config/redis.js';

describe('Courses Module API & Admin RBAC Tests', () => {
  let adminToken: string;
  let studentToken: string;
  let lecturerToken: string;
  let moderatorToken: string;
  const createdCourseIds: string[] = [];

  beforeAll(async () => {
    const login = async (email: string) => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email, password: 'password123' });
      expect(res.status).toBe(200);
      return res.body.data.accessToken as string;
    };

    adminToken = await login('admin@devstudy.edu.vn');
    studentToken = await login('linh.tt@edu.vn');
    lecturerToken = await login('bao.tq@hust.edu.vn');
    moderatorToken = await login('mod@devstudy.edu.vn');
  });

  afterAll(async () => {
    if (createdCourseIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: { resource: 'Course', resourceId: { in: createdCourseIds } },
      });
      await prisma.course.deleteMany({
        where: { id: { in: createdCourseIds } },
      });
    }
    await prisma.$disconnect();
    redis.disconnect();
  });

  it('GET /api/v1/courses trả về danh sách khoá học đã seed kèm sections/lessons và hỗ trợ lọc q', async () => {
    const listRes = await request(app).get('/api/v1/courses');
    expect(listRes.status).toBe(200);
    expect(Array.isArray(listRes.body.data)).toBe(true);
    expect(listRes.body.data.length).toBeGreaterThanOrEqual(10);

    const c1 = listRes.body.data.find((c: any) => c.id === 'c1');
    expect(c1).toBeDefined();
    expect(c1.sections.length).toBeGreaterThan(0);

    const filteredRes = await request(app).get('/api/v1/courses?q=Kubernetes');
    expect(filteredRes.status).toBe(200);
    expect(filteredRes.body.data.length).toBeGreaterThan(0);
    expect(
      filteredRes.body.data.some((c: any) =>
        `${c.title} ${c.description} ${c.tags.join(' ')}`.toLowerCase().includes('kubernetes')
      )
    ).toBe(true);
  });

  it('GET /api/v1/courses/:id trả về chi tiết khoá học và 404 khi không tồn tại', async () => {
    const okRes = await request(app).get('/api/v1/courses/c7');
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.id).toBe('c7');
    expect(okRes.body.data.sections.length).toBeGreaterThan(0);

    const notFoundRes = await request(app).get('/api/v1/courses/non-existent-course-id');
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.body.error.code).toBe('COURSE_NOT_FOUND');
  });

  it('POST /api/v1/courses chặn Guest (401) và mọi role khác ADMIN (403)', async () => {
    const payload = {
      title: 'Khoá học Bảo mật API Thực chiến',
      description: 'Thực hành bảo mật REST API, JWT rotation và phân quyền RBAC trên Node.js.',
      instructor: 'Quản Trị Viên Hệ Thống',
      instructorRole: 'Admin & Security Architect',
      category: 'Backend & Microservices',
      price: 299000,
      originalPrice: 599000,
      labs: 10,
      level: 'Trung cấp',
      tags: ['Security', 'Node.js', 'RBAC'],
      certificate: true,
      sections: [
        {
          title: 'Chương 1: Kiến thức nền tảng',
          lessons: [{ title: 'Tổng quan RBAC & JWT', durationMin: 25, free: true }],
        },
      ],
    };

    const guestRes = await request(app).post('/api/v1/courses').send(payload);
    expect(guestRes.status).toBe(401);

    for (const token of [studentToken, moderatorToken, lecturerToken]) {
      const forbiddenRes = await request(app)
        .post('/api/v1/courses')
        .set('Authorization', `Bearer ${token}`)
        .send(payload);
      expect(forbiddenRes.status).toBe(403);
      expect(forbiddenRes.body.error.code).toBe('FORBIDDEN_ROLE');
    }
  });

  it('ADMIN có quyền POST /api/v1/courses tạo khoá học trực tuyến, lưu DB & ghi AuditLog', async () => {
    const uniqueTitle = `Khoá học Kiến trúc Event-Driven với Kafka ${Date.now()}`;
    const payload = {
      title: uniqueTitle,
      description:
        'Thiết kế hệ thống hướng sự kiện với Apache Kafka, Outbox Pattern và Idempotent Consumer.',
      instructor: 'Quản Trị Viên Hệ Thống',
      instructorRole: 'Principal Platform Architect',
      category: 'Backend & Microservices',
      price: 450000,
      originalPrice: 900000,
      labs: 12,
      level: 'Nâng cao',
      tags: ['Kafka', 'Backend', 'Distributed Systems'],
      certificate: true,
      sections: [
        {
          title: 'Chương 1: Kafka Core & Partitioning',
          lessons: [
            { title: '[Video] Broker, Topic & Consumer Group', durationMin: 35, free: true },
            { title: '[Lab Code] Producer Idempotence & Exactly-Once', durationMin: 45, free: false },
          ],
        },
        {
          title: 'Chương 2: Transactional Outbox',
          lessons: [
            { title: '[Video] Outbox Pattern với PostgreSQL', durationMin: 40, free: false },
          ],
        },
      ],
    };

    const createRes = await request(app)
      .post('/api/v1/courses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(payload);

    expect(createRes.status).toBe(201);
    const created = createRes.body.data;
    createdCourseIds.push(created.id);

    expect(created.title).toBe(uniqueTitle);
    expect(created.lessonsCount).toBe(3);
    expect(created.hours).toBe(2); // 120m -> 2h
    expect(created.sections).toHaveLength(2);
    expect(created.sections[0].lessons).toHaveLength(2);

    // Fetch created course from GET endpoints
    const detailRes = await request(app).get(`/api/v1/courses/${created.id}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.title).toBe(uniqueTitle);

    const searchRes = await request(app).get('/api/v1/courses?q=Outbox');
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.some((c: any) => c.id === created.id)).toBe(true);

    const audit = await prisma.auditLog.findFirst({
      where: { action: 'COURSE_CREATE', resource: 'Course', resourceId: created.id },
    });
    expect(audit).not.toBeNull();
  });
});
