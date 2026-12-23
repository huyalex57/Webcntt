import type {
  AdminLessonFilePresignBody,
  Course,
  CreateAdminCourseBody,
  UpdateAdminCourseBody,
} from '@devstudy/shared';
import { apiClient, resolveStorageUrl } from '../../../lib/api-client';

export interface AdminLessonFilePresignResponse {
  uploadUrl: string;
  fileKey: string;
  fileName: string;
  contentType: string;
  fileSize: number;
  bucket: string;
  expiresIn: number;
}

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

export async function updateAdminCourse(
  courseId: string,
  payload: UpdateAdminCourseBody
): Promise<Course> {
  return apiClient<Course>(`/courses/${encodeURIComponent(courseId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function presignAdminLessonFile(
  payload: AdminLessonFilePresignBody
): Promise<AdminLessonFilePresignResponse> {
  return apiClient<AdminLessonFilePresignResponse>('/courses/lesson-files/presign', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function getAdminLessonFileDownloadUrl(
  fileKey: string,
  fileName?: string,
  inline = false
): Promise<{ downloadUrl: string; expiresIn: number }> {
  const params = new URLSearchParams({ fileKey });
  if (fileName) params.set('fileName', fileName);
  if (inline) params.set('inline', 'true');
  const res = await apiClient<{ downloadUrl: string; expiresIn: number }>(
    `/courses/lesson-files/download?${params.toString()}`
  );
  return {
    ...res,
    downloadUrl: resolveStorageUrl(res.downloadUrl),
  };
}
