import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../index.js';
import { prisma } from '../config/prisma.js';
import { redis } from '../config/redis.js';
import { POPULAR_COURSES_CACHE_KEY } from '../modules/courses/courses.service.js';

describe('Courses Module API & Admin RBAC Tests', () => {
  let adminToken: string;
  let studentToken: string;
  let lecturerToken: string;
  let moderatorToken: string;
  let fixtureK8sCourseId: string;
  let fixturePgCourseId: string;
  const createdCourseIds: string[] = [];

  beforeAll(async () => {
    const login = async (email: string) => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email, password: 'password123' });
      expect(res.status).toBe(200);
      return res.body.data;
    };

    const [admin, student, lecturer, moderator] = await Promise.all([
      login('admin@devstudy.edu.vn'),
      login('linh.tt@edu.vn'),
      login('bao.tq@hust.edu.vn'),
      login('mod@devstudy.edu.vn'),
    ]);

    adminToken = admin.accessToken;
    studentToken = student.accessToken;
    lecturerToken = lecturer.accessToken;
    moderatorToken = moderator.accessToken;

    const stamp = Date.now();
    const k8sCourse = await prisma.course.create({
      data: {
        slug: `test-k8s-course-${stamp}`,
        title: 'Khoá học Kubernetes & Microservices (Fixture)',
        description: 'Triển khai hệ thống backend thực tế với Docker và Kubernetes.',
        category: 'Backend & Microservices',
        price: 299000,
        originalPrice: 599000,
        level: 'INTERMEDIATE',
        status: 'PUBLISHED',
        tags: ['Kubernetes', 'Docker', 'Backend'],
        instructorId: lecturer.user.id,
        instructorName: lecturer.user.displayName,
        sections: {
          create: [
            {
              title: 'Chương 1: Kiến trúc Kubernetes',
              orderIndex: 1,
              lessons: {
                create: [
                  { title: 'Pod, Deployment & Service', durationMin: 30, orderIndex: 1, isFreePreview: true },
                ],
              },
            },
          ],
        },
      },
    });
    const pgCourse = await prisma.course.create({
      data: {
        slug: `test-pg-course-${stamp}`,
        title: 'Khoá học PostgreSQL Cơ bản (Fixture)',
        description: 'Học SQL, chuẩn hoá CSDL và Index trên PostgreSQL.',
        category: 'Database & Cloud',
        price: 0,
        originalPrice: 0,
        level: 'BEGINNER',
        status: 'PUBLISHED',
        tags: ['PostgreSQL', 'SQL', 'Database'],
        instructorId: lecturer.user.id,
        instructorName: lecturer.user.displayName,
        sections: {
          create: [
            {
              title: 'Chương 1: SQL Nền tảng',
              orderIndex: 1,
              lessons: {
                create: [
                  { title: 'SELECT, JOIN và Aggregation', durationMin: 25, orderIndex: 1, isFreePreview: true },
                ],
              },
            },
          ],
        },
      },
    });
    fixtureK8sCourseId = k8sCourse.id;
    fixturePgCourseId = pgCourse.id;
    createdCourseIds.push(k8sCourse.id, pgCourse.id);
    await redis.del(POPULAR_COURSES_CACHE_KEY);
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
    await redis.del(POPULAR_COURSES_CACHE_KEY);
  });

  it('GET /api/v1/courses trả về danh sách khoá học đã xuất bản kèm sections/lessons và hỗ trợ lọc q', async () => {
    const listRes = await request(app).get('/api/v1/courses');
    expect(listRes.status).toBe(200);
    expect(Array.isArray(listRes.body.data)).toBe(true);
    expect(listRes.body.data.length).toBeGreaterThanOrEqual(2);

    const k8s = listRes.body.data.find((c: any) => c.id === fixtureK8sCourseId);
    expect(k8s).toBeDefined();
    expect(k8s.sections.length).toBeGreaterThan(0);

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
    const okRes = await request(app).get(`/api/v1/courses/${fixturePgCourseId}`);
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.id).toBe(fixturePgCourseId);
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

describe('Courses Module Integration Tests (Epic #53)', () => {
  let studentFreeToken: string;
  let studentProToken: string;
  let studentProId: string;
  let lecturerFreeToken: string;
  let lecturerProToken: string;
  let modToken: string;

  const createdCourseIds: string[] = [];

  beforeAll(async () => {
    const [stuFree, stuPro, lecFree, lecPro, mod] = await Promise.all([
      request(app).post('/api/v1/auth/login').send({ email: 'huy.nd@edu.vn', password: 'password123' }),
      request(app).post('/api/v1/auth/login').send({ email: 'linh.tt@edu.vn', password: 'password123' }),
      request(app).post('/api/v1/auth/login').send({ email: 'tuan.tm@hust.edu.vn', password: 'password123' }),
      request(app).post('/api/v1/auth/login').send({ email: 'bao.tq@hust.edu.vn', password: 'password123' }),
      request(app).post('/api/v1/auth/login').send({ email: 'mod@devstudy.edu.vn', password: 'password123' }),
    ]);

    expect(stuFree.status).toBe(200);
    expect(stuPro.status).toBe(200);
    expect(lecFree.status).toBe(200);
    expect(lecPro.status).toBe(200);
    expect(mod.status).toBe(200);

    studentFreeToken = stuFree.body.data.accessToken;
    studentProToken = stuPro.body.data.accessToken;
    studentProId = stuPro.body.data.user.id;
    lecturerFreeToken = lecFree.body.data.accessToken;
    lecturerProToken = lecPro.body.data.accessToken;
    modToken = mod.body.data.accessToken;

    const tc01Course = await prisma.course.create({
      data: {
        slug: `test-tc01-pg-${Date.now()}`,
        title: 'PostgreSQL Thực chiến cho Người mới (Fixture)',
        description: 'Làm quen truy vấn SQL, Index và thiết kế bảng trên PostgreSQL.',
        category: 'Database & Cloud',
        price: 0,
        originalPrice: 0,
        level: 'BEGINNER',
        status: 'PUBLISHED',
        tags: ['PostgreSQL', 'SQL'],
        instructorId: lecPro.body.data.user.id,
        instructorName: lecPro.body.data.user.displayName,
        sections: {
          create: [
            {
              title: 'Chương 1: Bắt đầu với PostgreSQL',
              orderIndex: 1,
              lessons: {
                create: [
                  { title: 'Cài đặt và truy vấn đầu tiên', durationMin: 20, orderIndex: 1, isFreePreview: true },
                ],
              },
            },
          ],
        },
      },
    });
    createdCourseIds.push(tc01Course.id);
    await redis.del(POPULAR_COURSES_CACHE_KEY);
  });

  afterAll(async () => {
    if (createdCourseIds.length > 0) {
      await prisma.course.deleteMany({
        where: { id: { in: createdCourseIds } },
      });
    }
    await redis.del(POPULAR_COURSES_CACHE_KEY);
  });

  it('TC-01: GET /api/v1/courses hỗ trợ tìm kiếm, lọc theo category/level, phân trang cursor và cache Redis', async () => {
    await redis.del(POPULAR_COURSES_CACHE_KEY);

    const popRes = await request(app).get('/api/v1/courses?limit=3');
    expect(popRes.status).toBe(200);
    expect(Array.isArray(popRes.body.data)).toBe(true);
    expect(popRes.body.data.length).toBeGreaterThan(0);
    expect(popRes.body.data.every((c: any) => c.status === 'PUBLISHED')).toBe(true);

    const cached = await redis.get(POPULAR_COURSES_CACHE_KEY);
    expect(cached).not.toBeNull();

    const searchRes = await request(app).get('/api/v1/courses?q=PostgreSQL&level=BEGINNER');
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.length).toBeGreaterThan(0);
    expect(searchRes.body.data.every((c: any) => c.levelCode === 'BEGINNER')).toBe(true);

    if (popRes.body.meta?.hasNext && popRes.body.meta?.cursor) {
      const page2 = await request(app).get(
        `/api/v1/courses?limit=3&cursor=${popRes.body.meta.cursor}&sort=rating`
      );
      expect(page2.status).toBe(200);
      expect(Array.isArray(page2.body.data)).toBe(true);
    }
  });

  it('TC-02..06: Luồng Giảng viên tạo khoá (chống IDOR), Kiểm duyệt + AuditLog, Học thử vs Chặn 403, Tiến độ 100% tự cấp Chứng nhận & Đánh giá', async () => {
    // 1. STUDENT Premium bị chặn tạo khoá học (403 FORBIDDEN_ROLE)
    const stuCreate = await request(app)
      .post('/api/v1/lecturer/courses')
      .set('Authorization', `Bearer ${studentProToken}`)
      .send({
        title: 'Khoá học trái phép từ Student Premium',
        description: 'Kiểm tra tách biệt độc lập giữa PlanTier PREMIUM và User.role LECTURER.',
        category: 'Backend & Microservices',
        price: 199000,
      });
    expect(stuCreate.status).toBe(403);

    // 2. LECTURER gói FREE tạo khoá học DRAFT thành công
    const createRes = await request(app)
      .post('/api/v1/lecturer/courses')
      .set('Authorization', `Bearer ${lecturerFreeToken}`)
      .send({
        title: `Lập trình Hệ thống Phân tán thực chiến ${Date.now()}`,
        description: 'Khoá học kiểm thử toàn trình: tạo nháp, presign video, duyệt, học thử và cấp chứng nhận.',
        category: 'Backend & Microservices',
        price: 299000,
        originalPrice: 599000,
        level: 'ADVANCED',
        hours: 20,
        labsCount: 8,
        tags: ['Distributed', 'Backend'],
      });
    expect(createRes.status).toBe(201);
    const courseId = createRes.body.data.id as string;
    createdCourseIds.push(courseId);
    expect(createRes.body.data.status).toBe('DRAFT');

    // 3. Chặn gửi duyệt khi chưa có chương/bài học
    const emptySubmit = await request(app)
      .patch(`/api/v1/lecturer/courses/${courseId}/submit`)
      .set('Authorization', `Bearer ${lecturerFreeToken}`);
    expect(emptySubmit.status).toBe(400);
    expect(emptySubmit.body.error.code).toBe('COURSE_INCOMPLETE');

    // 4. Chống IDOR: Giảng viên khác không sửa được khoá học này (403 FORBIDDEN)
    const idorPatch = await request(app)
      .patch(`/api/v1/lecturer/courses/${courseId}`)
      .set('Authorization', `Bearer ${lecturerProToken}`)
      .send({ title: 'Sửa trái phép khoá người khác' });
    expect(idorPatch.status).toBe(403);

    // 5. Xin Presigned PUT URL cho video bài giảng
    const presignRes = await request(app)
      .post(`/api/v1/lecturer/courses/${courseId}/presign-video`)
      .set('Authorization', `Bearer ${lecturerFreeToken}`)
      .send({
        fileName: 'lecture-02-raft-consensus.mp4',
        contentType: 'video/mp4',
        fileSize: 25 * 1024 * 1024,
      });
    expect(presignRes.status).toBe(200);
    const { uploadUrl, fileKey } = presignRes.body.data;
    expect(fileKey.startsWith(`courses/${courseId}/`)).toBe(true);
    expect(uploadUrl).toContain(fileKey);

    // 6. Tạo Section & 2 Lessons (Bài 1 free preview, Bài 2 trả phí gắn videoKey)
    const secRes = await request(app)
      .post(`/api/v1/lecturer/courses/${courseId}/sections`)
      .set('Authorization', `Bearer ${lecturerFreeToken}`)
      .send({ title: 'Chương 1: Đồng thuận Phân tán' });
    expect(secRes.status).toBe(201);
    const sectionId = secRes.body.data.id as string;

    const lesson1Res = await request(app)
      .post(`/api/v1/lecturer/courses/${courseId}/sections/${sectionId}/lessons`)
      .set('Authorization', `Bearer ${lecturerFreeToken}`)
      .send({
        title: 'Bài 1: Giới thiệu CAP Theorem (Học thử)',
        durationMin: 20,
        isFreePreview: true,
        contentMarkdown: '### CAP Theorem\nConsistency, Availability, Partition Tolerance.',
      });
    expect(lesson1Res.status).toBe(201);
    const freeLessonId = lesson1Res.body.data.id as string;

    // Chặn gắn videoKey của khoá học khác
    const badKeyLesson = await request(app)
      .post(`/api/v1/lecturer/courses/${courseId}/sections/${sectionId}/lessons`)
      .set('Authorization', `Bearer ${lecturerFreeToken}`)
      .send({
        title: 'Bài gắn key lậu',
        durationMin: 15,
        isFreePreview: false,
        videoKey: 'courses/other-course-id/stolen.mp4',
      });
    expect(badKeyLesson.status).toBe(403);

    const lesson2Res = await request(app)
      .post(`/api/v1/lecturer/courses/${courseId}/sections/${sectionId}/lessons`)
      .set('Authorization', `Bearer ${lecturerFreeToken}`)
      .send({
        title: 'Bài 2: Thuật toán Raft Consensus chuyên sâu',
        durationMin: 35,
        isFreePreview: false,
        videoKey: fileKey,
        contentMarkdown: '### Raft\nLeader Election & Log Replication.',
      });
    expect(lesson2Res.status).toBe(201);
    const paidLessonId = lesson2Res.body.data.id as string;

    // 7. Gửi duyệt -> PENDING
    const submit1 = await request(app)
      .patch(`/api/v1/lecturer/courses/${courseId}/submit`)
      .set('Authorization', `Bearer ${lecturerFreeToken}`);
    expect(submit1.status).toBe(200);
    expect(submit1.body.data.status).toBe('PENDING');

    // 8. Moderator từ chối -> REJECTED + AuditLog
    const adminQueue = await request(app)
      .get('/api/v1/admin/courses?status=PENDING')
      .set('Authorization', `Bearer ${modToken}`);
    expect(adminQueue.status).toBe(200);
    expect(adminQueue.body.data.some((c: any) => c.id === courseId)).toBe(true);

    const rejectRes = await request(app)
      .patch(`/api/v1/admin/courses/${courseId}/reject`)
      .set('Authorization', `Bearer ${modToken}`)
      .send({ reason: 'Cần bổ sung mô tả yêu cầu tiên quyết rõ hơn' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.data.status).toBe('REJECTED');

    const rejectLog = await prisma.auditLog.findFirst({
      where: { resource: 'Course', resourceId: courseId, action: 'COURSE_REJECT' },
    });
    expect(rejectLog).not.toBeNull();

    // 9. Giảng viên gửi duyệt lại & Moderator duyệt -> PUBLISHED + AuditLog
    const submit2 = await request(app)
      .patch(`/api/v1/lecturer/courses/${courseId}/submit`)
      .set('Authorization', `Bearer ${lecturerFreeToken}`);
    expect(submit2.status).toBe(200);
    expect(submit2.body.data.status).toBe('PENDING');

    const approveRes = await request(app)
      .patch(`/api/v1/admin/courses/${courseId}/approve`)
      .set('Authorization', `Bearer ${modToken}`);
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe('PUBLISHED');

    const approveLog = await prisma.auditLog.findFirst({
      where: { resource: 'Course', resourceId: courseId, action: 'COURSE_APPROVE' },
    });
    expect(approveLog).not.toBeNull();

    // 10. Kiểm tra Gating Học thử (200) vs Bài trả phí khi chưa có Enrollment (401 / 403)
    const guestFreeAccess = await request(app).get(
      `/api/v1/courses/${courseId}/lessons/${freeLessonId}/access`
    );
    expect(guestFreeAccess.status).toBe(200);
    expect(guestFreeAccess.body.data.contentMarkdown).toContain('CAP Theorem');

    const guestPaidAccess = await request(app).get(
      `/api/v1/courses/${courseId}/lessons/${paidLessonId}/access`
    );
    expect(guestPaidAccess.status).toBe(401);

    const unenrolledPaidAccess = await request(app)
      .get(`/api/v1/courses/${courseId}/lessons/${paidLessonId}/access`)
      .set('Authorization', `Bearer ${studentProToken}`);
    expect(unenrolledPaidAccess.status).toBe(403);
    expect(unenrolledPaidAccess.body.error.code).toBe('ENROLLMENT_REQUIRED');

    // Student chưa mua không thể gọi POST .../complete kể cả trên bài học thử
    const unenrolledComplete = await request(app)
      .post(`/api/v1/courses/${courseId}/lessons/${freeLessonId}/complete`)
      .set('Authorization', `Bearer ${studentProToken}`);
    expect(unenrolledComplete.status).toBe(403);
    expect(unenrolledComplete.body.error.code).toBe('ENROLLMENT_REQUIRED');

    // 11. Cấp Enrollment cho studentPro -> mở khoá video Presigned URL & tính tiến độ 100% cấp Certificate
    await prisma.enrollment.create({
      data: {
        userId: studentProId,
        courseId,
        progress: 0,
        completedLessons: 0,
        totalLessons: 2,
      },
    });

    const enrolledPaidAccess = await request(app)
      .get(`/api/v1/courses/${courseId}/lessons/${paidLessonId}/access`)
      .set('Authorization', `Bearer ${studentProToken}`);
    expect(enrolledPaidAccess.status).toBe(200);
    expect(enrolledPaidAccess.body.data.videoUrl).toContain(fileKey);
    expect(enrolledPaidAccess.body.data.presignedExpiresIn).toBe(900);

    // Hoàn thành bài 1 (50%) + gọi lặp idempotent
    const comp1 = await request(app)
      .post(`/api/v1/courses/${courseId}/lessons/${freeLessonId}/complete`)
      .set('Authorization', `Bearer ${studentProToken}`);
    expect(comp1.status).toBe(200);
    expect(comp1.body.data.enrollment.progress).toBe(50);
    expect(comp1.body.data.enrollment.certificateIssued).toBe(false);
    expect(comp1.body.data.certificate).toBeNull();

    const comp1Dup = await request(app)
      .post(`/api/v1/courses/${courseId}/lessons/${freeLessonId}/complete`)
      .set('Authorization', `Bearer ${studentProToken}`);
    expect(comp1Dup.status).toBe(200);
    expect(comp1Dup.body.data.enrollment.progress).toBe(50);

    // Hoàn thành bài 2 (100% -> Tự động sinh Certificate)
    const comp2 = await request(app)
      .post(`/api/v1/courses/${courseId}/lessons/${paidLessonId}/complete`)
      .set('Authorization', `Bearer ${studentProToken}`);
    expect(comp2.status).toBe(200);
    expect(comp2.body.data.enrollment.progress).toBe(100);
    expect(comp2.body.data.enrollment.certificateIssued).toBe(true);
    expect(comp2.body.data.certificate).not.toBeNull();

    const certCode = comp2.body.data.certificate.code as string;
    expect(certCode).toMatch(/^CERT-\d{4}-[A-F0-9]+$/);

    // Kiểm tra /api/v1/enrollments/me
    const myEnrollments = await request(app)
      .get('/api/v1/enrollments/me')
      .set('Authorization', `Bearer ${studentProToken}`);
    expect(myEnrollments.status).toBe(200);
    const matchedEnrollment = myEnrollments.body.data.find((e: any) => e.courseId === courseId);
    expect(matchedEnrollment).toBeDefined();
    expect(matchedEnrollment.progress).toBe(100);
    expect(matchedEnrollment.certificateCode).toBe(certCode);

    // Tra cứu chứng nhận công khai tại /api/v1/certificates/:code
    const verifyCert = await request(app).get(`/api/v1/certificates/${certCode.toLowerCase()}`);
    expect(verifyCert.status).toBe(200);
    expect(verifyCert.body.data.valid).toBe(true);
    expect(verifyCert.body.data.code).toBe(certCode);
    expect(verifyCert.body.data.courseId).toBe(courseId);

    const invalidCert = await request(app).get('/api/v1/certificates/CERT-INVALID-0000');
    expect(invalidCert.status).toBe(404);

    // 12. Đánh giá sao khoá học (/api/v1/courses/:id/ratings)
    const unenrolledRate = await request(app)
      .post(`/api/v1/courses/${courseId}/ratings`)
      .set('Authorization', `Bearer ${studentFreeToken}`)
      .send({ rating: 5, comment: 'Chưa mua khoá học' });
    expect(unenrolledRate.status).toBe(403);

    const validRate = await request(app)
      .post(`/api/v1/courses/${courseId}/ratings`)
      .set('Authorization', `Bearer ${studentProToken}`)
      .send({ rating: 5, comment: 'Nội dung thực chiến rất xuất sắc!' });
    expect(validRate.status).toBe(201);
    expect(validRate.body.data.rating).toBe(5);

    const courseAfterRate = await request(app).get(`/api/v1/courses/${courseId}`);
    expect(courseAfterRate.status).toBe(200);
    expect(courseAfterRate.body.data.rating).toBe(5);
    expect(courseAfterRate.body.data.ratingCount).toBe(1);

    // 13. Kiểm chứng Quyết định A1 & A2:
    // - A2: Chủ khoá học gọi POST .../complete không cần mua trước (tự khởi tạo Enrollment nội bộ)
    const ownerComplete = await request(app)
      .post(`/api/v1/courses/${courseId}/lessons/${freeLessonId}/complete`)
      .set('Authorization', `Bearer ${lecturerFreeToken}`);
    expect(ownerComplete.status).toBe(200);
    expect(ownerComplete.body.data.enrollment.progress).toBe(50);

    // - A1: Chủ khoá học cập nhật metadata trên khoá đã PUBLISHED vẫn giữ nguyên PUBLISHED
    const ownerUpdatePublished = await request(app)
      .patch(`/api/v1/lecturer/courses/${courseId}`)
      .set('Authorization', `Bearer ${lecturerFreeToken}`)
      .send({ hours: 22 });
    expect(ownerUpdatePublished.status).toBe(200);
    expect(ownerUpdatePublished.body.data.status).toBe('PUBLISHED');
    expect(ownerUpdatePublished.body.data.hours).toBe(22);
  });
});

afterAll(async () => {
  await prisma.$disconnect();
  redis.disconnect();
});
