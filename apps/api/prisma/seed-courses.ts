import { CourseLevel, CourseStatus, type PrismaClient } from '@prisma/client';

function mapSeedCourseLevel(level: string): CourseLevel {
  if (level === 'Cơ bản' || level === 'BEGINNER') return CourseLevel.BEGINNER;
  if (level === 'Nâng cao' || level === 'ADVANCED') return CourseLevel.ADVANCED;
  return CourseLevel.INTERMEDIATE;
}

interface SeedLessonInput {
  id: string;
  title: string;
  durationMin: number;
  free: boolean;
  order: number;
}

interface SeedSectionInput {
  id: string;
  title: string;
  order: number;
  lessons: SeedLessonInput[];
}

interface SeedCourseInput {
  id: string;
  slug: string;
  title: string;
  description: string;
  instructor: string;
  instructorRole: string;
  category: string;
  price: number;
  originalPrice: number;
  rating: number;
  ratingCount: number;
  students: number;
  hours: number;
  lessonsCount: number;
  labs: number;
  level: string;
  tags: string[];
  certificate: boolean;
  sections: SeedSectionInput[];
}

export const SEED_COURSES_DATA: SeedCourseInput[] = [];

async function upsertSeedCourse(
  prisma: PrismaClient,
  c: SeedCourseInput,
  instructorId: string
): Promise<void> {
  const course = await prisma.course.upsert({
    where: { id: c.id },
    update: {
      slug: c.slug,
      title: c.title,
      description: c.description,
      category: c.category,
      price: c.price,
      originalPrice: c.originalPrice,
      level: mapSeedCourseLevel(c.level),
      status: CourseStatus.PUBLISHED,
      hours: c.hours,
      labsCount: c.labs,
      certificate: c.certificate,
      rating: c.rating,
      ratingCount: c.ratingCount,
      studentsCount: c.students,
      tags: c.tags,
      instructorName: c.instructor,
      instructorRole: c.instructorRole,
      instructorId,
    },
    create: {
      id: c.id,
      slug: c.slug,
      title: c.title,
      description: c.description,
      category: c.category,
      price: c.price,
      originalPrice: c.originalPrice,
      level: mapSeedCourseLevel(c.level),
      status: CourseStatus.PUBLISHED,
      hours: c.hours,
      labsCount: c.labs,
      certificate: c.certificate,
      rating: c.rating,
      ratingCount: c.ratingCount,
      studentsCount: c.students,
      tags: c.tags,
      instructorName: c.instructor,
      instructorRole: c.instructorRole,
      instructorId,
    },
  });

  for (const s of c.sections) {
    await prisma.section.upsert({
      where: { id: s.id },
      update: { title: s.title, orderIndex: s.order },
      create: {
        id: s.id,
        courseId: course.id,
        title: s.title,
        orderIndex: s.order,
      },
    });

    for (const l of s.lessons) {
      await prisma.lesson.upsert({
        where: { id: l.id },
        update: {
          title: l.title,
          durationMin: l.durationMin,
          isFreePreview: l.free,
          orderIndex: l.order,
        },
        create: {
          id: l.id,
          sectionId: s.id,
          title: l.title,
          durationMin: l.durationMin,
          isFreePreview: l.free,
          orderIndex: l.order,
          contentMarkdown: `### ${l.title}\nNội dung thực hành và tài liệu hướng dẫn cho bài học **${l.title}**.`,
        },
      });
    }
  }
}

export async function seedAllCourses(
  prisma: PrismaClient,
  defaultInstructorId?: string,
  instructorIdByName: Record<string, string> = {}
): Promise<void> {
  if (SEED_COURSES_DATA.length === 0) {
    console.log('✓ Skipped course seed data (SEED_COURSES_DATA is empty)');
    return;
  }

  let fallbackId = defaultInstructorId;
  if (!fallbackId) {
    const fallbackInstructor = await prisma.user.findFirst({
      where: { role: { in: ['LECTURER', 'ADMIN'] } },
      select: { id: true },
    });
    if (!fallbackInstructor) {
      throw new Error('Cannot seed courses without an existing LECTURER or ADMIN user');
    }
    fallbackId = fallbackInstructor.id;
  }

  for (const c of SEED_COURSES_DATA) {
    const mappedInstructorId = instructorIdByName[c.instructor] ?? fallbackId;
    await upsertSeedCourse(prisma, c, mappedInstructorId);
  }

  console.log(`✓ Seeded ${SEED_COURSES_DATA.length} courses with sections & lessons`);
}

export async function seedMissingCourses(
  prisma: PrismaClient,
  defaultInstructorId: string,
  instructorIdByName: Record<string, string> = {}
): Promise<number> {
  if (SEED_COURSES_DATA.length === 0) return 0;

  const existing = await prisma.course.findMany({
    where: { id: { in: SEED_COURSES_DATA.map((c) => c.id) } },
    select: { id: true },
  });
  const existingIds = new Set(existing.map((c) => c.id));
  const missing = SEED_COURSES_DATA.filter((c) => !existingIds.has(c.id));

  for (const c of missing) {
    const mappedInstructorId = instructorIdByName[c.instructor] ?? defaultInstructorId;
    await upsertSeedCourse(prisma, c, mappedInstructorId);
  }

  if (missing.length > 0) {
    console.log(
      `✓ Seeded ${missing.length} additional course(s) (${missing.map((c) => c.id).join(', ')})`
    );
  }
  return missing.length;
}
