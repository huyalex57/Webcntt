import { describe, expect, it } from 'vitest';
import type { User } from '@devstudy/shared';
import { getDefaultHomeForUser, getHeaderNav, getSidebarItems } from '../navigation';

function makeUser(role: User['role'], plan: User['plan'] = 'FREE'): User {
  return {
    id: `u-${role.toLowerCase()}`,
    email: `${role.toLowerCase()}@devstudy.edu.vn`,
    displayName: role,
    role,
    plan,
    emailVerified: true,
  };
}

describe('Role-based Navigation (navigation.ts)', () => {
  it('GUEST sees only public exploration items and no dashboard/my-courses/admin', () => {
    const sidebar = getSidebarItems(null);
    const header = getHeaderNav(null);

    expect(sidebar.some((i) => i.to === '/dashboard')).toBe(false);
    expect(sidebar.some((i) => i.to === '/my-courses')).toBe(false);
    expect(sidebar.some((i) => i.to === '/admin')).toBe(false);
    expect(sidebar.find((i) => i.to === '/practice')?.requiresAuth).toBe(true);
    expect(header.some((i) => i.to === '/pricing')).toBe(true);
    expect(header.some((i) => i.to === '/admin')).toBe(false);
    expect(getDefaultHomeForUser(null)).toBe('/');
  });

  it('STUDENT FREE and STUDENT PREMIUM do not see /admin and go to /dashboard by default', () => {
    for (const plan of ['FREE', 'PREMIUM'] as const) {
      const stu = makeUser('STUDENT', plan);
      const sidebar = getSidebarItems(stu);
      const header = getHeaderNav(stu);

      expect(sidebar.some((i) => i.to === '/dashboard')).toBe(true);
      expect(sidebar.some((i) => i.to === '/my-courses')).toBe(true);
      expect(sidebar.some((i) => i.to === '/admin')).toBe(false);
      expect(header.some((i) => i.to === '/pricing')).toBe(true);
      expect(header.some((i) => i.to === '/admin')).toBe(false);
      expect(getDefaultHomeForUser(stu)).toBe('/dashboard');
    }
  });

  it('MODERATOR sees Kiểm duyệt nội dung (/admin) and hides /pricing in header', () => {
    const mod = makeUser('MODERATOR');
    const sidebar = getSidebarItems(mod);
    const header = getHeaderNav(mod);

    expect(sidebar.find((i) => i.to === '/admin')?.label).toContain('Kiểm duyệt');
    expect(header.find((i) => i.to === '/admin')?.label).toBe('Kiểm duyệt');
    expect(header.some((i) => i.to === '/pricing')).toBe(false);
    expect(getDefaultHomeForUser(mod)).toBe('/admin');
  });

  it('ADMIN sees Quản trị hệ thống (/admin) and hides /pricing in header', () => {
    const admin = makeUser('ADMIN', 'PREMIUM');
    const sidebar = getSidebarItems(admin);
    const header = getHeaderNav(admin);

    expect(sidebar.find((i) => i.to === '/admin')?.label).toContain('Quản trị');
    expect(header.find((i) => i.to === '/admin')?.label).toBe('Quản trị');
    expect(header.some((i) => i.to === '/pricing')).toBe(false);
    expect(getDefaultHomeForUser(admin)).toBe('/admin');
  });
});
