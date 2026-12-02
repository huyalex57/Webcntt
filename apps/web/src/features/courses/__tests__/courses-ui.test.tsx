import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import type { Section } from '@devstudy/shared';
import { SyllabusAccordion } from '../components/SyllabusAccordion';
import { CertificateModal } from '../components/CertificateModal';

vi.mock('../api', () => ({
  useCertificateByCode: vi.fn((code: string | null) => ({
    data: code
      ? {
          id: 'cert-1',
          code,
          userId: 'u-1',
          courseId: 'c7',
          recipientName: 'Nguyễn Đức Huy',
          courseTitle: 'Cơ sở dữ liệu quan hệ & SQL từ cơ bản đến tối ưu',
          instructorName: 'TS. Nguyễn Văn An',
          issuedAt: '2026-11-27T00:00:00.000Z',
          valid: true,
        }
      : undefined,
    isLoading: false,
    isError: false,
  })),
}));

const SAMPLE_SECTIONS: Section[] = [
  {
    id: 's1',
    title: 'Chương 1 — Nhập môn & Kiến trúc',
    lessons: [
      {
        id: 'l-free',
        title: 'Bài 1: Giới thiệu tổng quan',
        durationMin: 12,
        free: true,
        isFreePreview: true,
        done: false,
      },
      {
        id: 'l-paid',
        title: 'Bài 2: Tối ưu hoá Truy vấn & Index',
        durationMin: 28,
        free: false,
        isFreePreview: false,
        done: false,
      },
    ],
  },
];

describe('Courses UI Components (Epic #53)', () => {
  it('SyllabusAccordion: người chưa đăng ký mở được bài Học thử miễn phí và bị chặn bài Yêu cầu đăng ký', () => {
    const onSelectLesson = vi.fn();
    const onLockedLessonClick = vi.fn();

    render(
      <SyllabusAccordion
        sections={SAMPLE_SECTIONS}
        isEnrolled={false}
        onSelectLesson={onSelectLesson}
        onLockedLessonClick={onLockedLessonClick}
      />
    );

    expect(screen.getByText('Học thử miễn phí')).toBeInTheDocument();
    expect(screen.getByText('Yêu cầu đăng ký')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Bài 1: Giới thiệu tổng quan'));
    expect(onSelectLesson).toHaveBeenCalledTimes(1);
    expect(onSelectLesson).toHaveBeenCalledWith(expect.objectContaining({ id: 'l-free' }));

    fireEvent.click(screen.getByText('Bài 2: Tối ưu hoá Truy vấn & Index'));
    expect(onLockedLessonClick).toHaveBeenCalledTimes(1);
    expect(onLockedLessonClick).toHaveBeenCalledWith(expect.objectContaining({ id: 'l-paid' }));
    expect(onSelectLesson).toHaveBeenCalledTimes(1);
  });

  it('SyllabusAccordion: học viên đã Enrolled mở được bài trả phí và đánh dấu hoàn thành từng bài', () => {
    const onSelectLesson = vi.fn();
    const onToggleComplete = vi.fn();

    render(
      <SyllabusAccordion
        sections={SAMPLE_SECTIONS}
        isEnrolled={true}
        completedLessonIds={['l-free']}
        onSelectLesson={onSelectLesson}
        onToggleComplete={onToggleComplete}
      />
    );

    expect(screen.queryByText('Yêu cầu đăng ký')).not.toBeInTheDocument();
    expect(screen.getByText('Đã hoàn thành')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Bài 2: Tối ưu hoá Truy vấn & Index'));
    expect(onSelectLesson).toHaveBeenCalledWith(expect.objectContaining({ id: 'l-paid' }));

    const markButtons = screen.getAllByRole('button', { name: /đánh dấu xong/i });
    fireEvent.click(markButtons[0]);
    expect(onToggleComplete).toHaveBeenCalledWith(expect.objectContaining({ id: 'l-paid' }), true);
  });

  it('CertificateModal: hiển thị đúng mã chứng nhận thật và sao chép link xác thực /certificates/:code', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    render(
      <MemoryRouter>
        <CertificateModal
          open={true}
          onClose={vi.fn()}
          certificateCode="CERT-2026-CSDL-0001"
        />
      </MemoryRouter>
    );

    expect(screen.getByTestId('certificate-code')).toHaveTextContent('CERT-2026-CSDL-0001');
    expect(screen.getByText('Nguyễn Đức Huy')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /sao chép link xác thực/i }));

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        expect.stringContaining('/certificates/CERT-2026-CSDL-0001')
      );
    });
  });
});
