import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '@devstudy/shared';
import { ToastProvider } from '../../../lib/toast';
import { GeminiChatWidget } from '../components/GeminiChatWidget';

let mockUser: User | null = null;

vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
    isAuthReady: true,
    demoKey: mockUser ? 'student-free' : 'guest',
    getToken: () => (mockUser ? 'jwt-test-token' : null),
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
}));

function renderWidget(initialPath = '/dashboard') {
  const qc = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialPath]}>
        <ToastProvider>
          <GeminiChatWidget />
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

function jsonRes(data: unknown, status = 200) {
  return new Response(JSON.stringify({ data, error: null }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('GeminiChatWidget', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
    mockUser = null;
    // jsdom không cài sẵn scrollIntoView
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
  });

  it('hiển thị lời nhắc đăng nhập cho Guest khi mở cửa sổ chatbot', () => {
    renderWidget('/courses');

    const launcher = screen.getByRole('button', { name: /Mở Trợ lý AI Gemini/i });
    fireEvent.click(launcher);

    expect(screen.getByText(/Đăng nhập để trò chuyện với Gemini/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Đăng nhập ngay/i })).toHaveAttribute('href', '/login');
  });

  it('tự động ẩn Floating Widget khi người dùng đang ở trang /chat', () => {
    mockUser = {
      id: 'u-1',
      email: 'huy.nd@edu.vn',
      displayName: 'Nguyễn Đức Huy',
      role: 'STUDENT',
      plan: 'FREE',
      emailVerified: true,
    };

    renderWidget('/chat');
    expect(screen.queryByRole('button', { name: /Trợ lý AI Gemini/i })).not.toBeInTheDocument();
  });

  it('cho phép người dùng đã đăng nhập gửi câu hỏi và hiển thị câu trả lời Markdown từ API', async () => {
    mockUser = {
      id: 'u-1',
      email: 'huy.nd@edu.vn',
      displayName: 'Nguyễn Đức Huy',
      role: 'STUDENT',
      plan: 'FREE',
      emailVerified: true,
    };

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/chat/quota')) {
        return jsonRes({
          feature: 'ai_chat',
          plan: 'FREE',
          used: 2,
          limit: 10,
          remaining: 8,
          isUnlimited: false,
        });
      }
      if (url.includes('/chat/conversations')) {
        return jsonRes([]);
      }
      if (url.includes('/chat/messages') && init?.method === 'POST') {
        const now = new Date().toISOString();
        return jsonRes(
          {
            conversation: {
              id: 'conv-1',
              title: 'Process khác Thread như thế nào?',
              contextPath: '/dashboard',
              lastMessagePreview: 'Process có bộ nhớ riêng...',
              messageCount: 2,
              lastMessageAt: now,
              createdAt: now,
              updatedAt: now,
            },
            userMessage: {
              id: 'm-1',
              conversationId: 'conv-1',
              role: 'USER',
              content: 'Process khác Thread như thế nào?',
              modelName: null,
              createdAt: now,
            },
            assistantMessage: {
              id: 'm-2',
              conversationId: 'conv-1',
              role: 'ASSISTANT',
              content: '**Process** có không gian địa chỉ độc lập, còn **Thread** dùng chung bộ nhớ tiến trình.',
              modelName: 'gemini-4-hydrogen',
              createdAt: now,
            },
            quota: {
              feature: 'ai_chat',
              plan: 'FREE',
              used: 3,
              limit: 10,
              remaining: 7,
              isUnlimited: false,
            },
          },
          201
        );
      }
      return jsonRes({});
    }) as typeof fetch;

    renderWidget('/dashboard');

    fireEvent.click(screen.getByRole('button', { name: /Mở Trợ lý AI Gemini/i }));

    const input = await screen.findByLabelText(/Nội dung câu hỏi cho Trợ lý AI Gemini/i);
    fireEvent.change(input, { target: { value: 'Process khác Thread như thế nào?' } });
    fireEvent.click(screen.getByRole('button', { name: /Gửi tin nhắn/i }));

    await waitFor(() => {
      expect(screen.getByText(/không gian địa chỉ độc lập/i)).toBeInTheDocument();
      expect(screen.getByText('7/10')).toBeInTheDocument();
    });
  });
});
