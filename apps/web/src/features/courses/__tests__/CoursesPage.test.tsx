import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Course, User } from '@devstudy/shared';
import CoursesPage from '../../../pages/CoursesPage';
import { ToastProvider } from '../../../lib/toast';

let mockAuthUser: User | null = null;

vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({
    user: mockAuthUser,
    isAuthReady: true,
    demoKey: mockAuthUser?.role === 'ADMIN' ? 'admin' : 'student-free',
    getToken: () => 'test-jwt',
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    switchDemo: vi.fn(),
    upgradeToPremium: vi.fn(),
    updateProfile: vi.fn(),
    changePassword: vi.fn(),
    forgotPassword: vi.fn(),
    resetPassword: vi.fn(),
  }),
  useOptionalAuth: () => ({
    user: mockAuthUser,
    isAuthReady: true,
  }),
}));

function renderCoursesPage() {
  const qc = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/courses']}>
        <ToastProvider>
          <CoursesPage />
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const sampleCourse: Course = {
  id: 'c1',
  title: 'Lập trình Web Fullstack với React & Node.js',
  description: 'Xây dựng ứng dụng fullstack chuẩn doanh nghiệp.',
  instructor: 'ThS. Tạ Quang Bảo',
  instructorRole: 'Giảng viên Hệ thống Thông tin',
  category: 'Frontend & Fullstack',
  price: 490000,
  originalPrice: 1250000,
  rating: 4.9,
  ratingCount: 120,
  students: 540,
  hours: 20,
  lessonsCount: 10,
  labs: 8,
  level: 'Trung cấp',
  tags: ['React', 'Node.js'],
  certificate: true,
  sections: [
    {
      id: 'sec-1',
      title: 'Chương 1',
      lessons: [{ id: 'l-1', title: 'Bài 1', durationMin: 20, free: true, done: false }],
    },
  ],
};

describe('CoursesPage — Admin Online Course Creation', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
  });

  it('ẩn nút tạo khoá học đối với Student', async () => {
    mockAuthUser = {
      id: 'u-stu-1',
      email: 'linh.tt@edu.vn',
      displayName: 'Trần Thị Linh',
      role: 'STUDENT',
      plan: 'PREMIUM',
      emailVerified: true,
    };

    globalThis.fetch = vi.fn(async () =>
      jsonResponse({
        data: [sampleCourse],
        meta: { total: 1, page: 1, limit: 6 },
        error: null,
      })
    ) as any;

    renderCoursesPage();

    await screen.findByText(sampleCourse.title);
    expect(screen.queryByTestId('create-course-btn')).not.toBeInTheDocument();
  });

  it('hiển thị nút tạo khoá học cho ADMIN và gửi POST /api/v1/courses khi xuất bản', async () => {
    mockAuthUser = {
      id: 'u-admin-1',
      email: 'admin@devstudy.edu.vn',
      displayName: 'Quản Trị Viên Hệ Thống',
      role: 'ADMIN',
      plan: 'PREMIUM',
      emailVerified: true,
    };

    const coursesStore: Course[] = [sampleCourse];

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (
        url.includes('/courses') &&
        !url.includes('/lecturer/courses') &&
        (!init?.method || init.method === 'GET')
      ) {
        return jsonResponse({
          data: [...coursesStore],
          meta: { total: coursesStore.length, page: 1, limit: 6 },
          error: null,
        });
      }
      if (url.endsWith('/courses') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body || '{}'));
        const created: Course = {
          id: 'c-new-1',
          title: body.title,
          description: body.description,
          instructor: body.instructor,
          instructorRole: body.instructorRole,
          category: body.category,
          price: body.price,
          originalPrice: body.originalPrice ?? body.price,
          rating: 5.0,
          ratingCount: 0,
          students: 0,
          hours: 1,
          lessonsCount: body.sections.reduce((acc: number, s: any) => acc + s.lessons.length, 0),
          labs: body.labs,
          level: body.level,
          tags: body.tags,
          certificate: body.certificate,
          sections: body.sections.map((s: any, idx: number) => ({
            id: `sec-new-${idx}`,
            title: s.title,
            lessons: s.lessons.map((l: any, lIdx: number) => ({
              id: `les-new-${idx}-${lIdx}`,
              title: l.title,
              durationMin: l.durationMin,
              free: l.free,
              done: false,
            })),
          })),
        };
        coursesStore.unshift(created);
        return jsonResponse({ data: created, error: null }, 201);
      }
      return jsonResponse({ data: null, error: { message: 'Not found', status: 404 } }, 404);
    }) as any;

    renderCoursesPage();

    const createBtn = await screen.findByTestId('create-course-btn');
    fireEvent.click(createBtn);

    const form = await screen.findByTestId('create-course-form');
    const titleInput = form.querySelector('input[name="title"]') as HTMLInputElement;
    const descInput = form.querySelector('textarea[name="description"]') as HTMLTextAreaElement;

    fireEvent.change(titleInput, {
      target: { value: 'Khoá học Kubernetes & GitOps Thực chiến' },
    });
    fireEvent.change(descInput, {
      target: {
        value: 'Triển khai hệ thống microservices với Kubernetes, Helm và ArgoCD GitOps.',
      },
    });

    fireEvent.click(screen.getByTestId('submit-create-course-btn'));

    await waitFor(() => {
      expect(screen.getByText('Khoá học Kubernetes & GitOps Thực chiến')).toBeInTheDocument();
    });
  });
});
