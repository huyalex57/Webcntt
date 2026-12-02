import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NAV } from '../../components/layout/Header';
import { SIDEBAR } from '../../components/layout/Sidebar';
import { AuthProvider } from '../../features/auth/AuthContext';
import { RoleSwitcher } from '../../features/auth/components/RoleSwitcher';
import { ToastProvider } from '../toast';
import { FEATURE_FLAGS } from '../features';
import HomePage from '../../pages/HomePage';
import LoginPage from '../../pages/LoginPage';
import PricingPage from '../../pages/PricingPage';
import RegisterPage from '../../pages/RegisterPage';

vi.mock('../../features/resources/api', () => ({
  useResources: () => ({ data: [], isLoading: false }),
}));

vi.mock('../../features/courses/api', () => ({
  useCourses: () => ({ data: [], isLoading: false }),
}));

function renderWithProviders(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <ToastProvider>
          <AuthProvider>{ui}</AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Hidden Lecturer & Coding Exam Flows', () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  it('disables lecturerFlow and examsFlow flags by default', () => {
    expect(FEATURE_FLAGS.lecturerFlow).toBe(false);
    expect(FEATURE_FLAGS.examsFlow).toBe(false);
  });

  it('removes /exams from Header NAV and Sidebar SIDEBAR', () => {
    expect(NAV.some((item) => item.to === '/exams' || item.label.includes('Thi lập trình'))).toBe(false);
    expect(SIDEBAR.some((item) => item.to === '/exams' || item.label.includes('Thi lập trình'))).toBe(false);
  });

  it('hides LECTURER options from RoleSwitcher', () => {
    renderWithProviders(<RoleSwitcher />);
    const options = screen.getAllByRole('option').map((o) => o.textContent ?? '');
    expect(options.some((text) => text.includes('LECTURER'))).toBe(false);
    expect(options.some((text) => text.includes('STUDENT · Free'))).toBe(true);
  });

  it('hides LECTURER quick demo login button on LoginPage', () => {
    renderWithProviders(<LoginPage />);
    expect(screen.queryByText(/LECTURER Premium/i)).not.toBeInTheDocument();
    expect(screen.getByText(/STUDENT Free/i)).toBeInTheDocument();
  });

  it('hides exam room entry card on HomePage', () => {
    renderWithProviders(<HomePage />);
    expect(screen.queryByText(/Đang có mã phòng thi\?/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Vào thi/i })).not.toBeInTheDocument();
  });

  it('hides lecturer and exam copy on PricingPage and RegisterPage', () => {
    renderWithProviders(<PricingPage />);
    expect(screen.queryByText(/LECTURER/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/kỳ thi/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/bài thi/i)).not.toBeInTheDocument();
    cleanup();

    renderWithProviders(<RegisterPage />);
    expect(screen.queryByText(/Giảng viên/i)).not.toBeInTheDocument();
  });
});
