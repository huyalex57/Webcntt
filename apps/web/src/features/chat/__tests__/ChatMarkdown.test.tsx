import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChatMarkdown } from '../components/ChatMarkdown';

describe('ChatMarkdown', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('hiển thị tiêu đề, danh sách, định dạng in đậm/inline code và khối code có nút Sao chép', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const md = [
      '### Phân tích Binary Search',
      '',
      '- Độ phức tạp: **O(log n)** với `left <= right`.',
      '',
      '```python',
      'def search(arr, x):',
      '    return x in arr',
      '```',
    ].join('\n');

    render(<ChatMarkdown content={md} />);

    expect(screen.getByText('Phân tích Binary Search')).toBeInTheDocument();
    expect(screen.getByText('O(log n)')).toBeInTheDocument();
    expect(screen.getByText('left <= right')).toBeInTheDocument();
    expect(screen.getByText('python')).toBeInTheDocument();
    expect(screen.getByText(/def search\(arr, x\):/)).toBeInTheDocument();

    const copyBtn = screen.getByRole('button', { name: /Sao chép đoạn mã/i });
    fireEvent.click(copyBtn);

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith('def search(arr, x):\n    return x in arr');
      expect(screen.getByText(/Đã chép/)).toBeInTheDocument();
    });
  });

  it('vô hiệu hoá liên kết javascript: và không thực thi thẻ HTML/script (chống XSS)', () => {
    const unsafeMd =
      'Thử [nhấp vào đây](javascript:alert(1)) và [an toàn](https://example.com) <script>window.__xss=true</script>';

    const { container } = render(<ChatMarkdown content={unsafeMd} />);

    // Không có thẻ script thật trong DOM
    expect(container.querySelector('script')).toBeNull();
    // Link javascript: bị chuyển thành text thường, không tạo thẻ <a>
    const links = container.querySelectorAll('a');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute('href', 'https://example.com');
    expect(links[0]).toHaveAttribute('rel', 'noopener noreferrer');
  });
});
