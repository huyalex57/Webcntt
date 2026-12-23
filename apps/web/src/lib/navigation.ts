import type { User } from '@devstudy/shared';
import { FEATURE_FLAGS } from './features';

export interface NavLinkItem {
  to: string;
  label: string;
  requiresAuth?: boolean;
}

export function getHeaderNav(user: User | null): NavLinkItem[] {
  const isStaff = Boolean(user && (user.role === 'MODERATOR' || user.role === 'ADMIN'));

  const items: NavLinkItem[] = [
    { to: '/resources', label: 'Kho tài liệu' },
    { to: '/courses', label: 'Khoá học' },
    { to: '/practice', label: 'Luyện AI', requiresAuth: !user },
    { to: '/chat', label: 'Trợ lý AI', requiresAuth: !user },
    { to: '/playground', label: 'Playground' },
    ...(FEATURE_FLAGS.examsFlow ? [{ to: '/exams', label: 'Thi lập trình' }] : []),
  ];

  if (!isStaff) {
    items.push({ to: '/pricing', label: 'Premium' });
  } else {
    items.push({
      to: '/admin',
      label: user?.role === 'ADMIN' ? 'Quản trị' : 'Kiểm duyệt',
    });
  }

  return items;
}

export function getSidebarItems(user: User | null): NavLinkItem[] {
  if (!user) {
    return [
      { to: '/resources', label: 'Kho tài liệu' },
      { to: '/courses', label: 'Khoá học trực tuyến' },
      { to: '/practice', label: 'AI ôn tập & Lộ trình', requiresAuth: true },
      { to: '/chat', label: 'Trợ lý AI Gemini', requiresAuth: true },
      { to: '/playground', label: 'Code Playground' },
      ...(FEATURE_FLAGS.examsFlow ? [{ to: '/exams', label: 'Thi lập trình' }] : []),
    ];
  }

  const isAdmin = user.role === 'ADMIN';
  const isModerator = user.role === 'MODERATOR';
  const isStaff = isAdmin || isModerator;

  const items: NavLinkItem[] = [
    ...(isStaff
      ? [
          {
            to: '/admin',
            label: isAdmin ? 'Quản trị hệ thống' : 'Kiểm duyệt nội dung',
          },
        ]
      : []),
    { to: '/dashboard', label: 'Tổng quan' },
    { to: '/resources', label: 'Kho tài liệu' },
    { to: '/courses', label: 'Khoá học trực tuyến' },
    { to: '/my-courses', label: 'Khoá học của tôi' },
    { to: '/practice', label: isStaff ? 'Luyện tập chủ đề' : 'AI ôn tập & Lộ trình' },
    { to: '/chat', label: 'Trợ lý AI Gemini' },
    { to: '/playground', label: 'Code Playground' },
    ...(FEATURE_FLAGS.examsFlow ? [{ to: '/exams', label: 'Thi lập trình' }] : []),
  ];

  return items;
}

export function getDefaultHomeForUser(user: User | null): string {
  if (!user) return '/';
  if (user.role === 'ADMIN' || user.role === 'MODERATOR') return '/admin';
  return '/dashboard';
}
