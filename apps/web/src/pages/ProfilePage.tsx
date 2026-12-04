import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  ChangePasswordSchema,
  FREE_AI_QUOTA_PER_DAY,
  FREE_MEMORY_LIMIT_KB,
  FREE_RUN_QUOTA_PER_DAY,
  FREE_SNIPPET_LIMIT,
  PREMIUM_MEMORY_LIMIT_KB,
  PREMIUM_RUN_QUOTA_PER_DAY,
  PREMIUM_SNIPPET_LIMIT,
  UpdateProfileSchema,
  type ChangePasswordInput,
  type UpdateProfileInput,
} from '@devstudy/shared';
import { useAuth } from '../features/auth/AuthContext';
import { useCancelSubscription, useMySubscription } from '../features/subscription';
import { usePracticeQuota } from '../features/ai-practice/api';
import { useChatQuota } from '../features/chat';
import { useCodeQuota } from '../features/playground/api';
import { useToast } from '../lib/toast';
import { Badge, Button, Card, Field, Input, PageHeader, Select, Tabs } from '../components/ui';

const SCHOOLS = [
  'ĐH Bách Khoa Hà Nội',
  'ĐH Bách Khoa (Hà Nội / HCM)',
  'ĐH Công nghệ — ĐHQGHN',
  'ĐH Khoa học Tự nhiên',
  'Học viện Công nghệ Bưu chính (PTIT)',
  'ĐH Công nghệ Thông tin (UIT)',
  'Đại học FPT / FUNiX',
  'Trường Đại học khác / Tự học',
];

const MAJORS = [
  'Kỹ thuật Phần mềm',
  'Khoa học Máy tính',
  'Hệ thống Thông tin',
  'An toàn Thông tin',
  'Mạng máy tính & Truyền thông',
  'Trí tuệ nhân tạo & Khoa học Dữ liệu',
];

export default function ProfilePage() {
  const { user, isAuthReady, updateProfile, changePassword, refreshUser } = useAuth();
  const toast = useToast();
  const [activeTab, setActiveTab] = useState<'profile' | 'security' | 'plan'>('profile');

  const enabled = Boolean(user && isAuthReady);
  const { data: subscription, isLoading: loadingSub } = useMySubscription(enabled);
  const cancelSubMut = useCancelSubscription();
  const { data: codeQuota } = useCodeQuota(enabled);
  const { data: chatQuota } = useChatQuota(user?.id, user?.plan, enabled);
  const { data: practiceQuota } = usePracticeQuota(enabled, user?.id);

  const schoolOptions = useMemo(() => {
    if (!user?.university || SCHOOLS.includes(user.university)) return SCHOOLS;
    return [user.university, ...SCHOOLS];
  }, [user?.university]);

  const majorOptions = useMemo(() => {
    if (!user?.major || MAJORS.includes(user.major)) return MAJORS;
    return [user.major, ...MAJORS];
  }, [user?.major]);

  // Form profile
  const {
    register: regProfile,
    handleSubmit: handleProfileSubmit,
    formState: { errors: profileErrors, isSubmitting: isProfileSubmitting },
  } = useForm<UpdateProfileInput>({
    resolver: zodResolver(UpdateProfileSchema),
    values: {
      displayName: user?.displayName ?? '',
      studentId: user?.studentId ?? '',
      university: user?.university ?? schoolOptions[0],
      major: user?.major ?? majorOptions[0],
    },
  });

  // Form password
  const {
    register: regPass,
    handleSubmit: handlePassSubmit,
    reset: resetPassForm,
    formState: { errors: passErrors, isSubmitting: isPassSubmitting },
  } = useForm<ChangePasswordInput>({
    resolver: zodResolver(ChangePasswordSchema),
  });

  if (!user) {
    return (
      <div className="p-8 text-center">
        <h1 className="text-xl font-bold">Vui lòng đăng nhập để xem hồ sơ</h1>
        <Link to="/login" className="mt-4 inline-block">
          <Button>Đăng nhập ngay</Button>
        </Link>
      </div>
    );
  }

  const effectivePlan = subscription?.effectiveTier ?? user.plan;
  const isPremium = effectivePlan === 'PREMIUM';

  const onUpdateProfile = async (data: UpdateProfileInput) => {
    try {
      await updateProfile(data);
      toast.push('Cập nhật thông tin hồ sơ thành công!');
    } catch (err: any) {
      toast.push(err?.message || 'Lỗi cập nhật hồ sơ, thử lại sau.', 'error');
    }
  };

  const onChangePassword = async (data: ChangePasswordInput) => {
    try {
      await changePassword(data.currentPassword, data.newPassword);
      toast.push('Đổi mật khẩu thành công!');
      resetPassForm();
    } catch (err: any) {
      toast.push(err?.message || 'Mật khẩu hiện tại không chính xác.', 'error');
    }
  };

  const handleCancelSubscription = async () => {
    try {
      await cancelSubMut.mutateAsync();
      await refreshUser();
      toast.push('Đã huỷ gia hạn tự động. Gói Premium vẫn hiệu lực tới hết hạn kỳ hiện tại.');
    } catch (err: any) {
      toast.push(err?.message || 'Không thể huỷ gia hạn gói dịch vụ', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hồ sơ tài khoản"
        subtitle="Quản lý thông tin cá nhân, vai trò học vụ và thiết lập bảo mật tài khoản"
      />

      <div className="grid gap-6 md:grid-cols-3">
        {/* User summary card */}
        <Card className="h-fit p-6 md:col-span-1">
          <div className="flex flex-col items-center text-center">
            <div className="flex h-20 w-20 items-center justify-center rounded-full bg-primary text-2xl font-bold text-white shadow-md">
              {user.displayName.charAt(0)}
            </div>
            <h2 className="mt-4 w-full truncate text-xl font-bold text-ink">{user.displayName}</h2>
            <p className="w-full break-all text-sm text-slate-500">{user.email}</p>

            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Badge
                color={
                  user.role === 'ADMIN'
                    ? 'red'
                    : user.role === 'MODERATOR'
                      ? 'amber'
                      : user.role === 'LECTURER'
                        ? 'navy'
                        : 'blue'
                }
              >
                {user.role}
              </Badge>
              <Badge color={isPremium ? 'green' : 'slate'}>Gói: {effectivePlan}</Badge>
            </div>

            <div className="mt-6 w-full space-y-3 border-t border-border pt-4 text-left text-sm">
              <div>
                <span className="text-xs text-slate-500">Mã định danh / MSSV:</span>
                <p className="font-medium text-slate-800">{user.studentId || 'Chưa cập nhật'}</p>
              </div>
              <div>
                <span className="text-xs text-slate-500">Đơn vị / Trường Đại học:</span>
                <p className="font-medium text-slate-800">{user.university || 'Chưa cập nhật'}</p>
              </div>
              <div>
                <span className="text-xs text-slate-500">Chuyên ngành / Bộ phận:</span>
                <p className="font-medium text-slate-800">{user.major || 'Chưa cập nhật'}</p>
              </div>
            </div>
          </div>
        </Card>

        {/* Tabbed settings container */}
        <div className="space-y-4 md:col-span-2">
          <Card className="overflow-hidden p-0">
            <Tabs
              tabs={[
                { id: 'profile', label: 'Thông tin cá nhân' },
                { id: 'security', label: 'Bảo mật & Mật khẩu' },
                { id: 'plan', label: 'Gói dịch vụ & Quota' },
              ]}
              activeId={activeTab}
              onChange={(id) => setActiveTab(id as typeof activeTab)}
              className="bg-surface px-4 pt-2"
            />

            <div className="p-6">
              {activeTab === 'profile' && (
                <form onSubmit={handleProfileSubmit(onUpdateProfile)} className="space-y-4">
                  <h3 className="text-lg font-semibold text-ink">Chỉnh sửa thông tin</h3>

                  <Field label="Họ và tên *">
                    <Input
                      {...regProfile('displayName')}
                      aria-invalid={!!profileErrors.displayName}
                    />
                    {profileErrors.displayName && (
                      <p className="mt-1 text-xs text-red-600">
                        {profileErrors.displayName.message}
                      </p>
                    )}
                  </Field>

                  <Field label="Email đăng ký (không thể thay đổi)">
                    <Input
                      value={user.email}
                      disabled
                      className="cursor-not-allowed bg-slate-100 text-slate-500"
                    />
                  </Field>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Mã số sinh viên / ID">
                      <Input {...regProfile('studentId')} placeholder="20220001" />
                    </Field>

                    <Field label="Chuyên ngành">
                      <Select {...regProfile('major')}>
                        {majorOptions.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  </div>

                  <Field label="Trường Đại học / Đơn vị">
                    <Select {...regProfile('university')}>
                      {schoolOptions.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </Select>
                  </Field>

                  <div className="pt-2">
                    <Button type="submit" disabled={isProfileSubmitting}>
                      {isProfileSubmitting ? 'Đang lưu…' : 'Lưu thay đổi'}
                    </Button>
                  </div>
                </form>
              )}

              {activeTab === 'security' && (
                <form onSubmit={handlePassSubmit(onChangePassword)} className="space-y-4">
                  <h3 className="text-lg font-semibold text-ink">Thay đổi mật khẩu</h3>

                  <Field label="Mật khẩu hiện tại *">
                    <Input
                      type="password"
                      placeholder="••••••••"
                      {...regPass('currentPassword')}
                      aria-invalid={!!passErrors.currentPassword}
                    />
                    {passErrors.currentPassword && (
                      <p className="mt-1 text-xs text-red-600">
                        {passErrors.currentPassword.message}
                      </p>
                    )}
                  </Field>

                  <Field label="Mật khẩu mới *">
                    <Input
                      type="password"
                      placeholder="•••••••• (tối thiểu 8 ký tự)"
                      {...regPass('newPassword')}
                      aria-invalid={!!passErrors.newPassword}
                    />
                    {passErrors.newPassword && (
                      <p className="mt-1 text-xs text-red-600">{passErrors.newPassword.message}</p>
                    )}
                  </Field>

                  <Field label="Xác nhận mật khẩu mới *">
                    <Input
                      type="password"
                      placeholder="••••••••"
                      {...regPass('confirmNewPassword')}
                      aria-invalid={!!passErrors.confirmNewPassword}
                    />
                    {passErrors.confirmNewPassword && (
                      <p className="mt-1 text-xs text-red-600">
                        {passErrors.confirmNewPassword.message}
                      </p>
                    )}
                  </Field>

                  <div className="pt-2">
                    <Button type="submit" disabled={isPassSubmitting}>
                      {isPassSubmitting ? 'Đang xử lý…' : 'Đổi mật khẩu'}
                    </Button>
                  </div>
                </form>
              )}

              {activeTab === 'plan' && (
                <div className="space-y-5">
                  <h3 className="text-lg font-semibold text-ink">Trạng thái gói dịch vụ</h3>
                  <div className="rounded-lg border border-border bg-surface p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-lg font-bold text-primary">
                            Gói hiện tại:{' '}
                            {isPremium ? 'PREMIUM (Chuyên sâu)' : 'FREE (Học thuật)'}
                          </p>
                          {subscription && (
                            <Badge
                              color={
                                subscription.status === 'ACTIVE'
                                  ? 'blue'
                                  : subscription.status === 'CANCELED'
                                    ? 'amber'
                                    : 'red'
                              }
                            >
                              {subscription.status}
                            </Badge>
                          )}
                        </div>
                        <p className="text-sm text-slate-600">
                          {isPremium
                            ? `AI luyện tập & Trợ lý Gemini không giới hạn, 30 bộ đề AI Review/ngày, lộ trình học tập thích ứng, Sandbox ${Math.round(PREMIUM_MEMORY_LIMIT_KB / 1024)} MB (${PREMIUM_RUN_QUOTA_PER_DAY} lượt/ngày & ${PREMIUM_SNIPPET_LIMIT} snippets).`
                            : `Miễn phí học thuật cho sinh viên. Giới hạn ${FREE_AI_QUOTA_PER_DAY} câu luyện tập & ${FREE_AI_QUOTA_PER_DAY} lượt Trợ lý AI/ngày, 3 bộ đề AI Review/ngày, Sandbox ${Math.round(FREE_MEMORY_LIMIT_KB / 1024)} MB (${FREE_RUN_QUOTA_PER_DAY} lượt/ngày & ${FREE_SNIPPET_LIMIT} snippets).`}
                        </p>
                        {loadingSub ? (
                          <p className="text-xs text-slate-400">Đang đồng bộ từ máy chủ…</p>
                        ) : subscription?.expiresAt ? (
                          <p className="text-xs text-slate-500">
                            Hiệu lực tới:{' '}
                            <strong>
                              {new Date(subscription.expiresAt).toLocaleDateString('vi-VN')}
                            </strong>
                            {typeof subscription.daysRemaining === 'number'
                              ? ` (còn ${subscription.daysRemaining} ngày)`
                              : ''}
                          </p>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {isPremium && subscription?.autoRenew && (
                          <Button
                            variant="outline"
                            disabled={cancelSubMut.isPending}
                            onClick={handleCancelSubscription}
                          >
                            {cancelSubMut.isPending ? 'Đang xử lý…' : 'Huỷ gia hạn'}
                          </Button>
                        )}
                        <Link to="/pricing">
                          <Button variant="outline">Xem bảng quyền lợi</Button>
                        </Link>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <h4 className="text-sm font-semibold text-slate-700">
                      Hạn mức sử dụng hôm nay (đồng bộ từ Redis/API)
                    </h4>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="rounded border border-border p-3">
                        <span className="text-xs text-slate-500">Code Playground</span>
                        <p className="text-base font-bold text-ink">
                          {codeQuota
                            ? `${codeQuota.used}/${codeQuota.limit} lượt`
                            : `${isPremium ? PREMIUM_RUN_QUOTA_PER_DAY : FREE_RUN_QUOTA_PER_DAY} lượt / ngày`}
                        </p>
                      </div>
                      <div className="rounded border border-border p-3">
                        <span className="text-xs text-slate-500">Luyện tập chủ đề</span>
                        <p className="text-base font-bold text-ink">
                          {practiceQuota
                            ? practiceQuota.isUnlimited
                              ? `${practiceQuota.used} / Không giới hạn`
                              : `${practiceQuota.used}/${practiceQuota.limit} câu`
                            : isPremium
                              ? 'Không giới hạn'
                              : `${FREE_AI_QUOTA_PER_DAY} câu / ngày`}
                        </p>
                      </div>
                      <div className="rounded border border-border p-3">
                        <span className="text-xs text-slate-500">Trợ lý AI Gemini</span>
                        <p className="text-base font-bold text-ink">
                          {chatQuota
                            ? chatQuota.isUnlimited
                              ? `${chatQuota.used} / Không giới hạn`
                              : `${chatQuota.used}/${chatQuota.limit} lượt`
                            : isPremium
                              ? 'Không giới hạn'
                              : `${FREE_AI_QUOTA_PER_DAY} lượt / ngày`}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
