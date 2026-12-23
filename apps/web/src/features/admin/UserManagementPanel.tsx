import { useState } from 'react';
import type { AdminUserItem, PlanTier, Role, UserStatus } from '@devstudy/shared';
import { FEATURE_FLAGS } from '../../lib/features';
import { useToast } from '../../lib/toast';
import {
  Badge,
  Button,
  Card,
  Field,
  Input,
  Modal,
  Pagination,
  Select,
  Textarea,
} from '../../components/ui';
import {
  useAdminChangeUserPlan,
  useAdminChangeUserRole,
  useAdminChangeUserStatus,
  useAdminUsers,
} from './api';

export interface UserManagementPanelProps {
  currentUserId: string;
}

const PAGE_SIZE = 10;

export function UserManagementPanel({ currentUserId }: UserManagementPanelProps) {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [roleFilter, setRoleFilter] = useState<'' | Role>('');
  const [planFilter, setPlanFilter] = useState<'' | PlanTier>('');
  const [statusFilter, setStatusFilter] = useState<'' | UserStatus>('');
  const [page, setPage] = useState(1);

  const { data, isLoading } = useAdminUsers({
    q: q.trim() || undefined,
    role: roleFilter || undefined,
    plan: planFilter || undefined,
    status: statusFilter || undefined,
    page,
    limit: PAGE_SIZE,
  });

  const changeRoleMut = useAdminChangeUserRole();
  const changeStatusMut = useAdminChangeUserStatus();
  const changePlanMut = useAdminChangeUserPlan();

  const [roleTarget, setRoleTarget] = useState<AdminUserItem | null>(null);
  const [nextRole, setNextRole] = useState<Role>('STUDENT');
  const [roleReason, setRoleReason] = useState('');

  const [statusTarget, setStatusTarget] = useState<AdminUserItem | null>(null);
  const [statusReason, setStatusReason] = useState('');

  const [planTarget, setPlanTarget] = useState<AdminUserItem | null>(null);
  const [planAction, setPlanAction] = useState<'GRANT_PREMIUM' | 'REVOKE_PREMIUM'>('GRANT_PREMIUM');
  const [durationDays, setDurationDays] = useState('30');
  const [planReason, setPlanReason] = useState('');

  const users = data?.items ?? [];
  const total = data?.meta?.total ?? users.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const roleChoices: Role[] = FEATURE_FLAGS.lecturerFlow
    ? ['STUDENT', 'LECTURER', 'MODERATOR', 'ADMIN']
    : ['STUDENT', 'MODERATOR', 'ADMIN'];

  const handleConfirmRole = async () => {
    if (!roleTarget) return;
    if (roleReason.trim().length < 5) {
      toast.push('Vui lòng nhập lý do đổi vai trò (tối thiểu 5 ký tự)', 'error');
      return;
    }
    try {
      await changeRoleMut.mutateAsync({
        userId: roleTarget.id,
        body: { role: nextRole, reason: roleReason.trim() },
      });
      toast.push(`Đã đổi role của ${roleTarget.email} → ${nextRole} (đã ghi AuditLog)`);
      setRoleTarget(null);
      setRoleReason('');
    } catch (err: any) {
      toast.push(err?.message || 'Không thể thay đổi vai trò', 'error');
    }
  };

  const handleConfirmStatus = async () => {
    if (!statusTarget) return;
    if (statusReason.trim().length < 5) {
      toast.push('Vui lòng nhập lý do thay đổi trạng thái (tối thiểu 5 ký tự)', 'error');
      return;
    }
    const targetStatus: UserStatus = statusTarget.status === 'LOCKED' ? 'ACTIVE' : 'LOCKED';
    try {
      await changeStatusMut.mutateAsync({
        userId: statusTarget.id,
        body: { status: targetStatus, reason: statusReason.trim() },
      });
      toast.push(
        targetStatus === 'LOCKED'
          ? `Đã khoá tài khoản ${statusTarget.email} & thu hồi phiên đăng nhập`
          : `Đã mở khoá tài khoản ${statusTarget.email}`
      );
      setStatusTarget(null);
      setStatusReason('');
    } catch (err: any) {
      toast.push(err?.message || 'Không thể cập nhật trạng thái tài khoản', 'error');
    }
  };

  const handleConfirmPlan = async () => {
    if (!planTarget) return;
    if (planReason.trim().length < 5) {
      toast.push('Vui lòng nhập lý do thay đổi gói (tối thiểu 5 ký tự)', 'error');
      return;
    }
    const days = Number(durationDays) || 30;
    if (planAction === 'GRANT_PREMIUM' && (days < 1 || days > 365)) {
      toast.push('Số ngày cấp Premium phải từ 1 đến 365 ngày', 'error');
      return;
    }
    try {
      await changePlanMut.mutateAsync({
        userId: planTarget.id,
        body: {
          action: planAction,
          durationDays: days,
          reason: planReason.trim(),
        },
      });
      toast.push(
        planAction === 'GRANT_PREMIUM'
          ? `Đã cấp gói PREMIUM (${days} ngày) cho ${planTarget.email} — Role không thay đổi`
          : `Đã thu hồi gói PREMIUM của ${planTarget.email} → FREE`
      );
      setPlanTarget(null);
      setPlanReason('');
    } catch (err: any) {
      toast.push(err?.message || 'Không thể cập nhật gói dịch vụ', 'error');
    }
  };

  return (
    <Card className="space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-semibold">Quản trị người dùng &amp; gói (ADMIN)</h3>
          <p className="mt-1 text-sm text-slate-600">
            Đổi role, khoá/mở khoá tài khoản và cấp/thu hồi Premium là các thao tác độc lập. Mọi
            thay đổi đều ghi <code>AuditLog</code>.
          </p>
        </div>
        <Badge color="navy">{total.toLocaleString('vi-VN')} tài khoản</Badge>
      </div>

      <div className="grid gap-3 md:grid-cols-4">
        <Input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
          placeholder="Tìm theo email, họ tên, MSSV…"
        />
        <Select
          value={roleFilter}
          onChange={(e) => {
            setRoleFilter(e.target.value as '' | Role);
            setPage(1);
          }}
          aria-label="Lọc theo vai trò"
        >
          <option value="">Tất cả vai trò</option>
          {roleChoices.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </Select>
        <Select
          value={planFilter}
          onChange={(e) => {
            setPlanFilter(e.target.value as '' | PlanTier);
            setPage(1);
          }}
          aria-label="Lọc theo gói"
        >
          <option value="">Tất cả gói</option>
          <option value="FREE">FREE</option>
          <option value="PREMIUM">PREMIUM</option>
        </Select>
        <Select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as '' | UserStatus);
            setPage(1);
          }}
          aria-label="Lọc theo trạng thái"
        >
          <option value="">Tất cả trạng thái</option>
          <option value="ACTIVE">ACTIVE</option>
          <option value="LOCKED">LOCKED</option>
        </Select>
      </div>

      {isLoading ? (
        <p className="text-sm text-slate-500">Đang tải danh sách người dùng…</p>
      ) : users.length === 0 ? (
        <p className="text-sm text-slate-500">Không tìm thấy tài khoản nào khớp bộ lọc.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-slate-500">
                <th className="py-2 pr-3">Người dùng</th>
                <th className="pr-3">Role</th>
                <th className="pr-3">Plan hiệu lực</th>
                <th className="pr-3">Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const isSelf = u.id === currentUserId;
                return (
                  <tr key={u.id} className="border-b last:border-0">
                    <td className="py-2.5 pr-3">
                      <p className="font-medium text-ink">
                        {u.displayName}{' '}
                        {isSelf && <span className="text-xs text-primary">(Bạn)</span>}
                      </p>
                      <p className="text-xs text-slate-500">
                        {u.email}
                        {u.studentId ? ` · ${u.studentId}` : ''}
                      </p>
                    </td>
                    <td className="pr-3">
                      <Badge
                        color={
                          u.role === 'ADMIN'
                            ? 'red'
                            : u.role === 'MODERATOR'
                              ? 'amber'
                              : u.role === 'LECTURER'
                                ? 'navy'
                                : 'blue'
                        }
                      >
                        {u.role}
                      </Badge>
                    </td>
                    <td className="pr-3">
                      <div className="space-y-0.5">
                        <Badge color={u.plan === 'PREMIUM' ? 'green' : 'slate'}>{u.plan}</Badge>
                        {u.subscriptionExpiresAt && (
                          <p className="text-[11px] text-slate-500">
                            Hạn: {new Date(u.subscriptionExpiresAt).toLocaleDateString('vi-VN')}
                          </p>
                        )}
                      </div>
                    </td>
                    <td className="pr-3">
                      <Badge color={u.status === 'LOCKED' ? 'red' : 'green'}>{u.status}</Badge>
                      {u.status === 'LOCKED' && u.lockReason && (
                        <p className="mt-0.5 max-w-[180px] truncate text-[11px] text-red-600" title={u.lockReason}>
                          {u.lockReason}
                        </p>
                      )}
                    </td>
                    <td className="py-2">
                      <div className="flex flex-wrap gap-1.5">
                        <Button
                          variant="outline"
                          disabled={isSelf}
                          title={isSelf ? 'Không thể tự đổi role chính mình' : undefined}
                          onClick={() => {
                            setRoleTarget(u);
                            setNextRole(u.role);
                            setRoleReason('');
                          }}
                        >
                          Đổi role
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() => {
                            setPlanTarget(u);
                            setPlanAction(
                              u.plan === 'PREMIUM' ? 'REVOKE_PREMIUM' : 'GRANT_PREMIUM'
                            );
                            setDurationDays('30');
                            setPlanReason('');
                          }}
                        >
                          {u.plan === 'PREMIUM' ? 'Quản lý Premium' : 'Cấp Premium'}
                        </Button>
                        <Button
                          variant={u.status === 'LOCKED' ? 'outline' : 'danger'}
                          disabled={isSelf}
                          title={isSelf ? 'Không thể tự khoá chính mình' : undefined}
                          onClick={() => {
                            setStatusTarget(u);
                            setStatusReason('');
                          }}
                        >
                          {u.status === 'LOCKED' ? 'Mở khoá' : 'Khoá'}
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex justify-center pt-2">
          <Pagination page={page} totalPages={totalPages} onPage={setPage} />
        </div>
      )}

      {/* Modal Đổi Role */}
      <Modal
        open={Boolean(roleTarget)}
        onClose={() => setRoleTarget(null)}
        title="Thay đổi vai trò người dùng"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Tài khoản: <strong>{roleTarget?.displayName}</strong> ({roleTarget?.email})
          </p>
          <Field label="Vai trò mới *">
            <Select
              value={nextRole}
              onChange={(e) => setNextRole(e.target.value as Role)}
            >
              {roleChoices.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Lý do thay đổi (lưu AuditLog) *">
            <Textarea
              rows={3}
              value={roleReason}
              onChange={(e) => setRoleReason(e.target.value)}
              placeholder="VD: Bổ nhiệm kiểm duyệt viên nội dung học kỳ mới…"
            />
          </Field>
          <p className="text-xs text-slate-500">
            Lưu ý: Thay đổi role không tự động kích hoạt hoặc huỷ gói Premium của người dùng.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRoleTarget(null)}>
              Huỷ
            </Button>
            <Button disabled={changeRoleMut.isPending} onClick={handleConfirmRole}>
              {changeRoleMut.isPending ? 'Đang lưu…' : 'Xác nhận đổi role'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal Khoá / Mở khoá */}
      <Modal
        open={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        title={
          statusTarget?.status === 'LOCKED' ? 'Mở khoá tài khoản' : 'Khoá tài khoản người dùng'
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Tài khoản: <strong>{statusTarget?.displayName}</strong> ({statusTarget?.email})
          </p>
          {statusTarget?.status !== 'LOCKED' && (
            <div className="rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              Khoá tài khoản sẽ thu hồi ngay toàn bộ phiên đăng nhập (Refresh Token) và chặn truy
              cập API.
            </div>
          )}
          <Field label="Lý do thực hiện (lưu AuditLog) *">
            <Textarea
              rows={3}
              value={statusReason}
              onChange={(e) => setStatusReason(e.target.value)}
              placeholder="VD: Vi phạm quy định cộng đồng / Yêu cầu khôi phục hỗ trợ…"
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setStatusTarget(null)}>
              Huỷ
            </Button>
            <Button
              variant={statusTarget?.status === 'LOCKED' ? 'primary' : 'danger'}
              disabled={changeStatusMut.isPending}
              onClick={handleConfirmStatus}
            >
              {changeStatusMut.isPending
                ? 'Đang xử lý…'
                : statusTarget?.status === 'LOCKED'
                  ? 'Xác nhận mở khoá'
                  : 'Xác nhận khoá tài khoản'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal Cấp / Thu hồi Premium */}
      <Modal
        open={Boolean(planTarget)}
        onClose={() => setPlanTarget(null)}
        title="Quản trị gói dịch vụ (Premium)"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Tài khoản: <strong>{planTarget?.displayName}</strong> ({planTarget?.email}) · Gói hiện
            tại: <strong>{planTarget?.plan}</strong>
          </p>
          <Field label="Thao tác gói dịch vụ *">
            <Select
              value={planAction}
              onChange={(e) =>
                setPlanAction(e.target.value as 'GRANT_PREMIUM' | 'REVOKE_PREMIUM')
              }
            >
              <option value="GRANT_PREMIUM">Cấp / Gia hạn PREMIUM</option>
              <option value="REVOKE_PREMIUM">Thu hồi PREMIUM (đưa về FREE)</option>
            </Select>
          </Field>
          {planAction === 'GRANT_PREMIUM' && (
            <Field label="Thời hạn (số ngày cộng thêm) *">
              <Input
                type="number"
                min={1}
                max={365}
                value={durationDays}
                onChange={(e) => setDurationDays(e.target.value)}
              />
            </Field>
          )}
          <Field label="Lý do thay đổi gói (lưu AuditLog) *">
            <Textarea
              rows={3}
              value={planReason}
              onChange={(e) => setPlanReason(e.target.value)}
              placeholder="VD: Kích hoạt học bổng Premium học kỳ II / Hết thời hạn hỗ trợ…"
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPlanTarget(null)}>
              Huỷ
            </Button>
            <Button
              variant={planAction === 'REVOKE_PREMIUM' ? 'danger' : 'primary'}
              disabled={changePlanMut.isPending}
              onClick={handleConfirmPlan}
            >
              {changePlanMut.isPending ? 'Đang xử lý…' : 'Xác nhận cập nhật gói'}
            </Button>
          </div>
        </div>
      </Modal>
    </Card>
  );
}
