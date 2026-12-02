import type { Course, CreateAdminCourseBody } from '@devstudy/shared';
import { apiClient } from '../../../lib/api-client';

export async function fetchCourses(q = ''): Promise<Course[]> {
  const trimmed = q.trim();
  const endpoint = trimmed ? `/courses?q=${encodeURIComponent(trimmed)}` : '/courses';
  return apiClient<Course[]>(endpoint);
}

export async function fetchCourse(id: string): Promise<Course> {
  return apiClient<Course>(`/courses/${encodeURIComponent(id)}`);
}

export async function createAdminCourse(payload: CreateAdminCourseBody): Promise<Course> {
  return apiClient<Course>('/courses', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
