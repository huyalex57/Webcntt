import type { PrismaClient } from '@prisma/client';

export async function seedCodeLearnCourses(
  _prisma: PrismaClient,
  _instructorId: string,
  _studentIds: string[]
) {
  console.log('✓ Skipped CodeLearn sample courses (seed data cleared)');
}
