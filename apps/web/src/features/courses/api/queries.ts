import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ApiResponseMeta,
  Certificate,
  Course,
  CourseRatingBody,
  CourseReviewItem,
  CreateAdminCourseBody,
  CreateCourseBody,
  CreateLessonBody,
  CreateSectionBody,
  Enrollment,
  Lesson,
  LessonCodeExecutionResponse,
  LessonDetail,
  LessonPresignUploadBody,
  Order,
  PaymentProvider,
  RunLessonCodeBody,
  Section,
  SubmitLessonCodeBody,
  SubmitLessonQuizBody,
  SubmitLessonQuizResponse,
  UpdateAdminCourseBody,
  UpdateCourseBody,
} from '@devstudy/shared';
import { apiClient, apiClientWithMeta, resolveStorageUrl } from '../../../lib/api-client';
import * as mockApi from '../../../lib/api';
import { useOptionalAuth } from '../../auth/AuthContext';
import { createAdminCourse, updateAdminCourse } from './client';

const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true';

export interface CourseQueryFilter {
  q?: string;
  category?: string;
  level?: string;
  sort?: string;
  page?: number;
  limit?: number;
  cursor?: string;
}

export type CourseDetailResponse = Course & {
  enrollment?: Enrollment | null;
};

export interface CompleteLessonResponse {
  enrollment: Enrollment;
  certificate: Certificate | null;
}

export interface CertificateVerification extends Certificate {
  valid?: boolean;
  course?: {
    id: string;
    slug: string;
    category: string;
    hours: number;
    level: string;
  };
}

export interface PresignCourseVideoResponse {
  uploadUrl: string;
  fileKey: string;
  expiresIn: number;
}

export interface ValidateCouponResponse {
  valid?: boolean;
  code: string;
  discountPercent?: number | null;
  discountAmount: number;
  totalAmount: number;
  finalAmount: number;
}

export interface WebhookProcessResult {
  processed: boolean;
  alreadyProcessed: boolean;
  idempotencyKey: string;
  orderId: string;
  orderStatus?: string;
}

function normalizeFilter(input?: CourseQueryFilter | string): CourseQueryFilter {
  if (!input) return {};
  if (typeof input === 'string') {
    return input.trim() ? { q: input.trim() } : {};
  }
  return input;
}

function buildCourseQueryString(f: CourseQueryFilter): string {
  const params = new URLSearchParams();
  if (f.q?.trim()) params.set('q', f.q.trim());
  if (f.category && f.category !== 'Tất cả') params.set('category', f.category);
  if (f.level && f.level !== 'ALL') params.set('level', f.level);
  if (f.sort) params.set('sort', f.sort);
  if (f.cursor) params.set('cursor', f.cursor);
  if (f.page) params.set('page', String(f.page));
  if (f.limit) params.set('limit', String(f.limit));
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export function uploadCourseAssetToPresignedUrl(
  uploadUrl: string,
  file: File,
  onProgress?: (percent: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', resolveStorageUrl(uploadUrl), true);
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve();
      } else {
        reject(new Error(`Tải tệp bài giảng lên S3 thất bại (HTTP ${xhr.status})`));
      }
    };

    xhr.onerror = () => {
      reject(new Error('Lỗi kết nối khi tải tệp bài giảng lên S3/MinIO'));
    };

    xhr.send(file);
  });
}

// ==========================================
// 1. Public & Student Course Hooks
// ==========================================

export function useCourses(filter?: CourseQueryFilter | string, enabled = true) {
  const { user, isAuthReady } = useOptionalAuth();
  const normalized = normalizeFilter(filter);
  const viewerKey = user?.id ?? 'guest';

  return useQuery<Course[]>({
    queryKey: ['courses', viewerKey, normalized],
    enabled: enabled && isAuthReady,
    queryFn: async () => {
      if (USE_MOCK) return mockApi.listCourses(normalized.q ?? '');
      return apiClient<Course[]>(`/courses${buildCourseQueryString(normalized)}`);
    },
  });
}

export function useCoursesPaginated(filter: CourseQueryFilter = {}, enabled = true) {
  const { user, isAuthReady } = useOptionalAuth();
  const viewerKey = user?.id ?? 'guest';

  return useQuery<{ items: Course[]; meta?: ApiResponseMeta }>({
    queryKey: ['courses-paginated', viewerKey, filter],
    enabled: enabled && isAuthReady,
    queryFn: async () => {
      if (USE_MOCK) {
        const items = await mockApi.listCourses(filter.q ?? '');
        return {
          items,
          meta: {
            page: filter.page ?? 1,
            limit: filter.limit ?? 6,
            total: items.length,
            hasNext: false,
          },
        };
      }
      const res = await apiClientWithMeta<Course[]>(`/courses${buildCourseQueryString(filter)}`);
      return { items: res.data, meta: res.meta };
    },
  });
}

export function useCourse(id: string, enabled = true) {
  const { user, isAuthReady } = useOptionalAuth();
  const viewerKey = user?.id ?? 'guest';

  return useQuery<CourseDetailResponse | undefined>({
    queryKey: ['course', viewerKey, id],
    enabled: Boolean(id) && enabled && isAuthReady,
    queryFn: async () => {
      if (USE_MOCK) return mockApi.getCourse(id);
      return apiClient<CourseDetailResponse>(`/courses/${id}`);
    },
  });
}

export function useEnrollments(enabled = true) {
  const { user, isAuthReady } = useOptionalAuth();
  const viewerKey = user?.id ?? 'guest';

  return useQuery<Enrollment[]>({
    queryKey: ['enrollments', viewerKey],
    enabled: Boolean(user) && enabled && isAuthReady,
    queryFn: async () => {
      if (USE_MOCK) return [];
      return apiClient<Enrollment[]>('/enrollments/me');
    },
  });
}

export function useLessonAccess(
  courseId: string,
  lessonId: string | null,
  enabled = true
) {
  const { user, isAuthReady } = useOptionalAuth();
  const viewerKey = user?.id ?? 'guest';

  return useQuery<LessonDetail>({
    queryKey: ['lesson-access', viewerKey, courseId, lessonId],
    enabled: Boolean(courseId) && Boolean(lessonId) && enabled && isAuthReady,
    staleTime: 10 * 60 * 1000, // Presigned S3 GET URL lasts 15 minutes
    retry: false,
    queryFn: async () => {
      return apiClient<LessonDetail>(`/courses/${courseId}/lessons/${lessonId}/access`);
    },
  });
}

export function useCompleteLesson(courseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      lessonId,
      completed = true,
    }: {
      lessonId: string;
      completed?: boolean;
    }) => {
      return apiClient<CompleteLessonResponse>(
        `/courses/${courseId}/lessons/${lessonId}/complete`,
        {
          method: 'POST',
          body: JSON.stringify({ completed }),
        }
      );
    },
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ['course'] });
      qc.invalidateQueries({ queryKey: ['enrollments'] });
      qc.invalidateQueries({ queryKey: ['lesson-access'] });
      qc.invalidateQueries({ queryKey: ['courses'] });
      if (vars.lessonId) {
        qc.invalidateQueries({ queryKey: ['courses-paginated'] });
      }
    },
  });
}

export function useSubmitLessonQuiz(courseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      lessonId,
      body,
    }: {
      lessonId: string;
      body: SubmitLessonQuizBody;
    }) => {
      return apiClient<SubmitLessonQuizResponse>(
        `/courses/${courseId}/lessons/${lessonId}/quiz-submit`,
        {
          method: 'POST',
          body: JSON.stringify(body),
        }
      );
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['course'] });
      qc.invalidateQueries({ queryKey: ['enrollments'] });
      qc.invalidateQueries({ queryKey: ['lesson-access'] });
    },
  });
}

export function useRunLessonCode(courseId: string) {
  return useMutation({
    mutationFn: async ({
      lessonId,
      body,
    }: {
      lessonId: string;
      body: RunLessonCodeBody;
    }) => {
      return apiClient<LessonCodeExecutionResponse>(
        `/courses/${courseId}/lessons/${lessonId}/code-run`,
        {
          method: 'POST',
          body: JSON.stringify(body),
        }
      );
    },
  });
}

export function useSubmitLessonCode(courseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      lessonId,
      body,
    }: {
      lessonId: string;
      body: SubmitLessonCodeBody;
    }) => {
      return apiClient<LessonCodeExecutionResponse>(
        `/courses/${courseId}/lessons/${lessonId}/code-submit`,
        {
          method: 'POST',
          body: JSON.stringify(body),
        }
      );
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['course'] });
      qc.invalidateQueries({ queryKey: ['enrollments'] });
      qc.invalidateQueries({ queryKey: ['lesson-access'] });
    },
  });
}

export function useCourseRatings(courseId: string, enabled = true) {
  return useQuery<CourseReviewItem[]>({
    queryKey: ['course-ratings', courseId],
    enabled: Boolean(courseId) && enabled,
    queryFn: async () => {
      if (USE_MOCK) return [];
      return apiClient<CourseReviewItem[]>(`/courses/${courseId}/ratings`);
    },
  });
}

export function useRateCourse(courseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: CourseRatingBody) => {
      return apiClient<CourseReviewItem>(`/courses/${courseId}/ratings`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['course-ratings', courseId] });
      qc.invalidateQueries({ queryKey: ['course'] });
      qc.invalidateQueries({ queryKey: ['courses'] });
      qc.invalidateQueries({ queryKey: ['courses-paginated'] });
    },
  });
}

export function useCertificateByCode(code: string | null, enabled = true) {
  return useQuery<CertificateVerification>({
    queryKey: ['certificate', code],
    enabled: Boolean(code) && enabled,
    retry: false,
    queryFn: async () => {
      return apiClient<CertificateVerification>(`/certificates/${encodeURIComponent(code!)}`);
    },
  });
}

// ==========================================
// 2. Course Order & Sandbox Checkout Bridge
// ==========================================

export function useCreateCourseOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      courseId: string;
      couponCode?: string;
      provider?: PaymentProvider;
    }) => {
      return apiClient<Order>('/orders', {
        method: 'POST',
        body: JSON.stringify({
          itemType: 'COURSE',
          courseId: input.courseId,
          couponCode: input.couponCode?.trim() || undefined,
          provider: input.provider ?? 'MOCK_GATEWAY',
        }),
      });
    },
    onSuccess: (order) => {
      qc.invalidateQueries({ queryKey: ['orders'] });
      if (order.status === 'PAID') {
        qc.invalidateQueries({ queryKey: ['enrollments'] });
        qc.invalidateQueries({ queryKey: ['course'] });
        qc.invalidateQueries({ queryKey: ['courses'] });
      }
    },
  });
}

export function useOrderDetail(orderId: string | null, enabled = true) {
  const { user, isAuthReady } = useOptionalAuth();
  const viewerKey = user?.id ?? 'guest';

  return useQuery<Order>({
    queryKey: ['order', viewerKey, orderId],
    enabled: Boolean(user) && Boolean(orderId) && enabled && isAuthReady,
    retry: false,
    queryFn: async () => {
      return apiClient<Order>(`/orders/${orderId}`);
    },
  });
}

export function useValidateCourseCoupon() {
  return useMutation({
    mutationFn: async (input: { code: string; courseId: string }) => {
      return apiClient<ValidateCouponResponse>('/orders/validate-coupon', {
        method: 'POST',
        body: JSON.stringify({
          code: input.code,
          itemType: 'COURSE',
          courseId: input.courseId,
        }),
      });
    },
  });
}

export function useSimulateSandboxPayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { orderId: string; outcome?: 'succeeded' | 'failed' }) => {
      return apiClient<WebhookProcessResult>('/payments/sandbox/simulate', {
        method: 'POST',
        body: JSON.stringify({
          orderId: input.orderId,
          outcome: input.outcome ?? 'succeeded',
        }),
      });
    },
    onSuccess: (_res, vars) => {
      qc.invalidateQueries({ queryKey: ['order'] });
      qc.invalidateQueries({ queryKey: ['orders'] });
      qc.invalidateQueries({ queryKey: ['enrollments'] });
      qc.invalidateQueries({ queryKey: ['course'] });
      qc.invalidateQueries({ queryKey: ['courses'] });
      qc.invalidateQueries({ queryKey: ['courses-paginated'] });
      if (vars.orderId) {
        qc.invalidateQueries({ queryKey: ['subscription'] });
      }
    },
  });
}

// ==========================================
// 3. Lecturer Authoring Hooks (LECTURER / ADMIN)
// ==========================================

export function useLecturerCourses(enabled = true) {
  const { user, isAuthReady } = useOptionalAuth();
  const viewerKey = user?.id ?? 'guest';

  return useQuery<Course[]>({
    queryKey: ['lecturer-courses', viewerKey],
    enabled: Boolean(user) && enabled && isAuthReady,
    queryFn: async () => {
      if (USE_MOCK) return [];
      return apiClient<Course[]>('/lecturer/courses');
    },
  });
}

export function useCreateCourse() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: CreateCourseBody) => {
      return apiClient<Course>('/lecturer/courses', {
        method: 'POST',
        body: JSON.stringify(body),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['lecturer-courses'] });
    },
  });
}

export function useCreateAdminCourse() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateAdminCourseBody) => createAdminCourse(payload),
    onSuccess: (created) => {
      qc.setQueryData(['course', created.id], created);
      qc.invalidateQueries({ queryKey: ['courses'] });
      qc.invalidateQueries({ queryKey: ['courses-paginated'] });
      qc.invalidateQueries({ queryKey: ['admin-courses'] });
      qc.invalidateQueries({ queryKey: ['lecturer-courses'] });
    },
  });
}

export function useUpdateAdminCourse() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      courseId,
      payload,
    }: {
      courseId: string;
      payload: UpdateAdminCourseBody;
    }) => updateAdminCourse(courseId, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['courses'] });
      qc.invalidateQueries({ queryKey: ['courses-paginated'] });
      qc.invalidateQueries({ queryKey: ['course'] });
      qc.invalidateQueries({ queryKey: ['admin-courses'] });
      qc.invalidateQueries({ queryKey: ['lecturer-courses'] });
    },
  });
}

export function useUpdateCourse() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ courseId, body }: { courseId: string; body: UpdateCourseBody }) => {
      return apiClient<Course>(`/lecturer/courses/${courseId}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['lecturer-courses'] });
      qc.invalidateQueries({ queryKey: ['course'] });
      qc.invalidateQueries({ queryKey: ['courses'] });
      qc.invalidateQueries({ queryKey: ['courses-paginated'] });
    },
  });
}

export function useAddCourseSection(courseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: CreateSectionBody) => {
      return apiClient<Section>(`/lecturer/courses/${courseId}/sections`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['lecturer-courses'] });
      qc.invalidateQueries({ queryKey: ['course'] });
    },
  });
}

export function useDeleteCourseSection(courseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (sectionId: string) => {
      return apiClient<{ id: string; deleted: boolean }>(
        `/lecturer/courses/${courseId}/sections/${sectionId}`,
        { method: 'DELETE' }
      );
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['lecturer-courses'] });
      qc.invalidateQueries({ queryKey: ['course'] });
    },
  });
}

export function useAddCourseLesson(courseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ sectionId, body }: { sectionId: string; body: CreateLessonBody }) => {
      return apiClient<Lesson>(`/lecturer/courses/${courseId}/sections/${sectionId}/lessons`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['lecturer-courses'] });
      qc.invalidateQueries({ queryKey: ['course'] });
    },
  });
}

export function useDeleteCourseLesson(courseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (lessonId: string) => {
      return apiClient<{ id: string; deleted: boolean }>(
        `/lecturer/courses/${courseId}/lessons/${lessonId}`,
        { method: 'DELETE' }
      );
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['lecturer-courses'] });
      qc.invalidateQueries({ queryKey: ['course'] });
    },
  });
}

export function usePresignCourseVideo(courseId: string) {
  return useMutation({
    mutationFn: async (body: LessonPresignUploadBody) => {
      return apiClient<PresignCourseVideoResponse>(`/lecturer/courses/${courseId}/presign-video`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
    },
  });
}

export function useSubmitCourse() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (courseId: string) => {
      return apiClient<Course>(`/lecturer/courses/${courseId}/submit`, {
        method: 'PATCH',
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['lecturer-courses'] });
      qc.invalidateQueries({ queryKey: ['admin-courses'] });
    },
  });
}

// ==========================================
// 4. Moderator / Admin Course Review Hooks
// ==========================================

export function useAdminCourses(status = 'PENDING', enabled = true) {
  const { user, isAuthReady } = useOptionalAuth();
  const viewerKey = user?.id ?? 'guest';

  return useQuery<Course[]>({
    queryKey: ['admin-courses', viewerKey, status],
    enabled: Boolean(user) && enabled && isAuthReady,
    queryFn: async () => {
      if (USE_MOCK) return [];
      const qs = status ? `?status=${encodeURIComponent(status)}` : '';
      return apiClient<Course[]>(`/admin/courses${qs}`);
    },
  });
}

export function useApproveCourse() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (courseId: string) => {
      return apiClient<Course>(`/admin/courses/${courseId}/approve`, {
        method: 'PATCH',
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-courses'] });
      qc.invalidateQueries({ queryKey: ['lecturer-courses'] });
      qc.invalidateQueries({ queryKey: ['courses'] });
      qc.invalidateQueries({ queryKey: ['courses-paginated'] });
      qc.invalidateQueries({ queryKey: ['course'] });
    },
  });
}

export function useRejectCourse() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ courseId, reason }: { courseId: string; reason: string }) => {
      return apiClient<Course>(`/admin/courses/${courseId}/reject`, {
        method: 'PATCH',
        body: JSON.stringify({ reason }),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-courses'] });
      qc.invalidateQueries({ queryKey: ['lecturer-courses'] });
      qc.invalidateQueries({ queryKey: ['course'] });
    },
  });
}
