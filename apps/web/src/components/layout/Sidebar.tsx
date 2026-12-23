import { useMemo } from 'react';
import { Link, NavLink } from 'react-router-dom';
import {
  FREE_MEMORY_LIMIT_KB,
  FREE_RUN_QUOTA_PER_DAY,
  PREMIUM_MEMORY_LIMIT_KB,
  PREMIUM_RUN_QUOTA_PER_DAY,
} from '@devstudy/shared';
import { useAuth } from '../../features/auth/AuthContext';
import { getSidebarItems } from '../../lib/navigation';

export const SIDEBAR = getSidebarItems(null);

export function Sidebar() {
  const { user } = useAuth();
  const isPremium = user?.plan === 'PREMIUM';
  const isStaff = Boolean(user && (user.role === 'MODERATOR' || user.role === 'ADMIN'));
  const items = useMemo(() => getSidebarItems(user), [user]);

  const freeRamMb = Math.round(FREE_MEMORY_LIMIT_KB / 1024);
  const premiumRamMb = Math.round(PREMIUM_MEMORY_LIMIT_KB / 1024);

  return (
    <aside className="hidden w-56 shrink-0 md:block">
      <nav className="sticky top-24 space-y-1">
        {items.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            className={({ isActive }) =>
              `flex items-center justify-between gap-2 rounded px-3 py-2 text-sm font-medium ${
                isActive
                  ? 'bg-primary text-white'
                  : 'text-slate-600 hover:bg-white hover:text-primary'
              }`
            }
          >
            <span>{n.label}</span>
            {n.requiresAuth && (
              <span aria-hidden="true" title="Yêu cầu đăng nhập" className="text-[11px] opacity-70">
                🔒
              </span>
            )}
          </NavLink>
        ))}

        {!user ? (
          <div className="mt-4 rounded-lg border border-border bg-white p-3 text-xs text-slate-600">
            <p className="font-semibold text-ink">Chế độ Khách (GUEST)</p>
            <p className="mt-1">
              Đăng ký miễn phí để tải tài liệu, chạy Code Playground và luyện tập với AI.
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Link to="/register" className="font-semibold text-primary hover:underline">
                Đăng ký miễn phí →
              </Link>
              <Link to="/login" className="text-slate-500 hover:text-primary">
                Đăng nhập
              </Link>
            </div>
          </div>
        ) : isStaff ? (
          <div className="mt-4 rounded-lg border border-border bg-white p-3 text-xs text-slate-600">
            <p className="font-semibold text-primary">
              {user.role === 'ADMIN' ? 'Quản trị viên (ADMIN)' : 'Kiểm duyệt viên (MODERATOR)'}
            </p>
            <p className="mt-1">
              {user.role === 'ADMIN'
                ? 'Quản lý người dùng, phân quyền, gói dịch vụ, kiểm duyệt nội dung và AuditLog.'
                : 'Duyệt tài liệu/khoá học và xử lý báo cáo vi phạm học thuật.'}
            </p>
            <Link to="/admin" className="mt-2 inline-block font-semibold text-primary hover:underline">
              Mở bảng điều khiển →
            </Link>
          </div>
        ) : (
          <div className="mt-4 rounded-lg border border-border bg-white p-3 text-xs text-slate-500">
            {isPremium ? (
              <>
                <div className="flex items-center justify-between">
                  <p className="font-semibold text-primary">Gói Premium</p>
                  <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                    Đang dùng
                  </span>
                </div>
                <p className="mt-1">
                  30 bộ đề AI/ngày · Sandbox {premiumRamMb} MB · {PREMIUM_RUN_QUOTA_PER_DAY} lần chạy/ngày.
                </p>
                <Link to="/pricing" className="mt-2 inline-block font-semibold text-primary">
                  Xem chi tiết quyền lợi →
                </Link>
              </>
            ) : (
              <>
                <p className="font-semibold text-ink">Gói Free</p>
                <p className="mt-1">
                  3 bộ đề AI/ngày · Sandbox {freeRamMb} MB · {FREE_RUN_QUOTA_PER_DAY} lần chạy/ngày.
                </p>
                <Link to="/pricing" className="mt-2 inline-block font-semibold text-primary">
                  Xem quyền lợi Premium →
                </Link>
              </>
            )}
          </div>
        )}
      </nav>
    </aside>
  );
}
