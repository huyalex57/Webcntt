import { useMemo, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../features/auth/AuthContext';
import { RoleSwitcher } from '../../features/auth/components/RoleSwitcher';
import { getHeaderNav } from '../../lib/navigation';

export const NAV = getHeaderNav(null);

export function Header() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems = useMemo(() => getHeaderNav(user), [user]);
  const isStaff = Boolean(user && (user.role === 'ADMIN' || user.role === 'MODERATOR'));
  const closeMenu = () => setMobileMenuOpen(false);

  const handleLogout = () => {
    closeMenu();
    nav('/login', { replace: true, state: null });
    void logout();
  };

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-white">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-3">
          {/* Hamburger button on mobile */}
          <button
            onClick={() => setMobileMenuOpen((o) => !o)}
            className="flex h-9 w-9 items-center justify-center rounded-md border border-border text-slate-600 hover:bg-surface lg:hidden"
            aria-label="Mở menu điều hướng"
          >
            {mobileMenuOpen ? '✕' : '☰'}
          </button>

          <Link to="/" className="flex shrink-0 items-center gap-2" aria-label="DevStudy Hub - Trang chủ">
            <img
              src="/logo-icon.png"
              alt="DevStudy Hub logo"
              className="h-10 w-10 shrink-0 rounded-md object-contain"
            />
            <span className="leading-tight">
              <span className="block text-base font-extrabold tracking-tight">
                <span className="text-[#1E1B4A]">DevStudy</span>{' '}
                <span className="text-[#FF7A59]">Hub</span>
              </span>
              <span className="block text-[10px] font-medium uppercase tracking-wider text-slate-500">
                Học lập trình cùng AI
              </span>
            </span>
          </Link>
        </div>

        {/* Desktop Navigation */}
        <nav className="hidden items-center gap-0.5 lg:flex">
          {navItems.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              className={({ isActive }) =>
                `whitespace-nowrap rounded px-2.5 py-2 text-sm font-medium transition-colors ${
                  isActive ? 'bg-surface text-primary font-semibold' : 'text-slate-600 hover:bg-surface hover:text-ink'
                }`
              }
            >
              {n.label}
            </NavLink>
          ))}
        </nav>

        {/* Right Actions */}
        <div className="flex shrink-0 items-center gap-2">
          <div className="hidden md:flex">
            <RoleSwitcher />
          </div>

          {user ? (
            <div className="flex items-center gap-2">
              <Link
                to="/profile"
                className="flex items-center gap-1.5 rounded border border-border-strong px-2.5 py-1.5 text-sm font-medium hover:bg-surface transition-colors"
                title="Xem trang cá nhân"
              >
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-white">
                  {user.displayName.charAt(0)}
                </span>
                <span className="max-w-[110px] truncate xl:max-w-[160px]">{user.displayName}</span>
              </Link>
              <button
                onClick={handleLogout}
                className="whitespace-nowrap rounded px-2.5 py-1.5 text-xs text-slate-500 hover:bg-surface hover:text-red-600 transition-colors"
              >
                Đăng xuất
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                to="/login"
                className="rounded border border-border-strong px-3 py-1.5 text-sm font-medium hover:bg-surface transition-colors"
              >
                Đăng nhập
              </Link>
              <Link
                to="/register"
                className="hidden rounded bg-primary px-3 py-1.5 text-sm font-medium text-white hover:bg-primary-dark transition-colors sm:inline-block"
              >
                Đăng ký
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 top-[57px] z-50 flex flex-col bg-white p-4 shadow-xl lg:hidden">
          <div className="mb-4 pb-3 border-b border-border">
            <RoleSwitcher />
          </div>
          <nav className="flex flex-col gap-1">
            {navItems.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                onClick={closeMenu}
                className={({ isActive }) =>
                  `rounded-md px-3 py-2 text-base font-medium ${
                    isActive ? 'bg-primary/10 text-primary font-bold' : 'text-slate-700 hover:bg-surface'
                  }`
                }
              >
                {n.label}
              </NavLink>
            ))}
            {user && (
              <>
                <div className="my-2 border-t border-border" />
                {isStaff && (
                  <NavLink
                    to="/admin"
                    onClick={closeMenu}
                    className="rounded-md px-3 py-2 text-base font-medium text-primary hover:bg-surface"
                  >
                    {user.role === 'ADMIN' ? 'Quản trị hệ thống' : 'Kiểm duyệt nội dung'}
                  </NavLink>
                )}
                <NavLink
                  to="/dashboard"
                  onClick={closeMenu}
                  className="rounded-md px-3 py-2 text-base font-medium text-slate-700 hover:bg-surface"
                >
                  Dashboard
                </NavLink>
                <NavLink
                  to="/my-courses"
                  onClick={closeMenu}
                  className="rounded-md px-3 py-2 text-base font-medium text-slate-700 hover:bg-surface"
                >
                  Khoá học của tôi
                </NavLink>
                <NavLink
                  to="/profile"
                  onClick={closeMenu}
                  className="rounded-md px-3 py-2 text-base font-medium text-slate-700 hover:bg-surface"
                >
                  Hồ sơ cá nhân
                </NavLink>
              </>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}
