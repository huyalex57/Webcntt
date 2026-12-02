import crypto from 'node:crypto';
import type { Prisma } from '@prisma/client';
import type { Course, CreateCourseBody } from '@devstudy/shared';
import { prisma } from '../../config/prisma.js';

type CourseWithRelations = Prisma.CourseGetPayload<{
  include: {
    sections: {
      include: {
        lessons: true;
      };
    };
  };
}>;

const courseInclude = {
  sections: {
    orderBy: { order: 'asc' as const },
    include: {
      lessons: {
        orderBy: { order: 'asc' as const },
      },
    },
  },
};

function slugifyTitle(title: string): string {
  const normalized = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const base = normalized || 'course';
  return `${base.slice(0, 80)}-${crypto.randomBytes(3).toString('hex')}`;
}

function mapCourse(c: CourseWithRelations): Course {
  return {
    id: c.id,
    title: c.title,
    description: c.description,
    instructor: c.instructor,
    instructorRole: c.instructorRole,
    category: c.category,
    price: c.price,
    originalPrice: c.originalPrice,
    rating: c.rating,
    ratingCount: c.ratingCount,
    students: c.students,
    hours: c.hours,
    lessonsCount: c.lessonsCount,
    labs: c.labs,
    level: c.level as Course['level'],
    tags: c.tags,
    certificate: c.certificate,
    sections: c.sections.map((s) => ({
      id: s.id,
      title: s.title,
      lessons: s.lessons.map((l) => ({
        id: l.id,
        title: l.title,
        durationMin: l.durationMin,
        free: l.free,
        done: false,
      })),
    })),
  };
}

export async function listCourses(q = ''): Promise<Course[]> {
  const courses = await prisma.course.findMany({
    where: { isPublished: true },
    include: courseInclude,
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
  });

  const keyword = q.trim().toLowerCase();
  const filtered = keyword
    ? courses.filter((c) =>
        `${c.title} ${c.description} ${c.instructor} ${c.category} ${c.tags.join(' ')}`
          .toLowerCase()
          .includes(keyword)
      )
    : courses;

  return filtered.map(mapCourse);
}

export async function getCourseById(id: string): Promise<Course> {
  const course = await prisma.course.findFirst({
    where: { id, isPublished: true },
    include: courseInclude,
  });

  if (!course) {
    throw {
      status: 404,
      code: 'COURSE_NOT_FOUND',
      message: 'Không tìm thấy khoá học',
    };
  }

  return mapCourse(course);
}

export async function createCourse(
  actorUserId: string,
  body: CreateCourseBody,
  meta: { ipAddress?: string; userAgent?: string } = {}
): Promise<Course> {
  const totalLessons = body.sections.reduce((acc, s) => acc + s.lessons.length, 0);
  const totalDurationMin = body.sections.reduce(
    (acc, s) => acc + s.lessons.reduce((sum, l) => sum + l.durationMin, 0),
    0
  );
  const hours =
    body.hours !== undefined && body.hours > 0
      ? body.hours
      : Math.max(1, Math.round(totalDurationMin / 60));
  const originalPrice = Math.max(body.price, body.originalPrice ?? body.price);
  const tags = Array.from(new Set(body.tags.map((t) => t.trim()).filter(Boolean)));
  const slug = slugifyTitle(body.title);

  const created = await prisma.$transaction(async (tx) => {
    const course = await tx.course.create({
      data: {
        slug,
        title: body.title.trim(),
        description: body.description.trim(),
        instructor: body.instructor.trim(),
        instructorRole: body.instructorRole.trim(),
        category: body.category.trim(),
        price: body.price,
        originalPrice,
        rating: 5.0,
        ratingCount: 0,
        students: 0,
        hours,
        lessonsCount: totalLessons,
        labs: body.labs,
        level: body.level,
        tags,
        certificate: body.certificate,
        isPublished: true,
        sections: {
          create: body.sections.map((sec, sIdx) => ({
            title: sec.title.trim(),
            order: sIdx + 1,
            lessons: {
              create: sec.lessons.map((les, lIdx) => ({
                title: les.title.trim(),
                durationMin: les.durationMin,
                free: les.free,
                order: lIdx + 1,
              })),
            },
          })),
        },
      },
      include: courseInclude,
    });

    await tx.auditLog.create({
      data: {
        userId: actorUserId,
        action: 'COURSE_CREATE',
        resource: 'Course',
        resourceId: course.id,
        metadata: {
          title: course.title,
          category: course.category,
          level: course.level,
          price: course.price,
          lessonsCount: course.lessonsCount,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    });

    return course;
  });

  return mapCourse(created);
}
