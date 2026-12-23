import { Link } from 'react-router-dom';
import {
  FREE_AI_QUOTA_PER_DAY,
  FREE_CPU_LIMIT_S,
  FREE_MEMORY_LIMIT_KB,
  FREE_RUN_QUOTA_PER_DAY,
  FREE_SNIPPET_LIMIT,
  PREMIUM_CPU_LIMIT_S,
  PREMIUM_MEMORY_LIMIT_KB,
  PREMIUM_MONTHLY_PRICE_VND,
  PREMIUM_RUN_QUOTA_PER_DAY,
  PREMIUM_SNIPPET_LIMIT,
} from '@devstudy/shared';
import { useAuth } from '../features/auth/AuthContext';
import { useCancelSubscription, useMySubscription } from '../features/subscription';
import { FEATURE_FLAGS } from '../lib/features';
import { formatVND } from '../lib/utils';
import { useToast } from '../lib/toast';
import { Badge, Button, Card, PageHeader } from '../components/ui';

export default function PricingPage() {
  const { user, refreshUser } = useAuth();
  const toast = useToast();
  const { data: subscription, isLoading: loadingSub } = useMySubscription(Boolean(user));
  const cancelMut = useCancelSubscription();

  const freeRamMb = Math.round(FREE_MEMORY_LIMIT_KB / 1024);
  const premiumRamMb = Math.round(PREMIUM_MEMORY_LIMIT_KB / 1024);
  const effectivePlan = subscription?.effectiveTier ?? user?.plan ?? null;
  const isPremium = effectivePlan === 'PREMIUM';

  const handleCancelAutoRenew = async () => {
    try {
      await cancelMut.mutateAsync();
      await refreshUser();
      toast.push('Đã huỷ gia hạn tự động. Bạn vẫn giữ quyền lợi Premium đến hết chu kỳ hiện tại.');
    } catch (err: any) {
      toast.push(err?.message || 'Không thể huỷ gia hạn tự động', 'error');
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      <PageHeader
        title={isPremium ? 'Gói dịch vụ của bạn' : 'Bảng quyền lợi gói FREE & PREMIUM'}
        subtitle={
          isPremium
            ? 'Tài khoản của bạn đã đăng ký thành công gói PREMIUM và đang hoạt động.'
            : FEATURE_FLAGS.lecturerFlow
              ? 'Gói dịch vụ là thuộc tính độc lập của tài khoản — Premium không thay đổi role của bạn.'
              : 'So sánh hạn mức sử dụng tài nguyên học tập, AI luyện tập, Trợ lý Gemini và Code Playground.'
        }
      />

      {isPremium ? (
        <Card className="space-y-4 border-emerald-200 bg-emerald-50/50 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge color="green">Đã đăng ký thành công</Badge>
                <h3 className="text-lg font-bold text-ink">Bạn đang sử dụng gói PREMIUM</h3>
                {subscription && (
                  <Badge color={subscription.status === 'ACTIVE' ? 'blue' : 'amber'}>
                    {subscription.status}
                  </Badge>
                )}
              </div>
              {loadingSub ? (
                <p className="text-xs text-slate-500">Đang kiểm tra thông tin gói dịch vụ…</p>
              ) : subscription?.expiresAt ? (
                <p className="text-xs text-slate-600">
                  Hạn sử dụng:{' '}
                  <strong>{new Date(subscription.expiresAt).toLocaleDateString('vi-VN')}</strong>
                  {typeof subscription.daysRemaining === 'number'
                    ? ` (còn ${subscription.daysRemaining} ngày)`
                    : ''}
                  {subscription.status === 'CANCELED' ? ' · Đã huỷ tự động gia hạn' : ''}
                </p>
              ) : (
                <p className="text-sm text-slate-600">
                  Bạn đã có đầy đủ quyền lợi: AI luyện tập &amp; Trợ lý Gemini không giới hạn, lộ trình học tập thích ứng và Code Playground nâng cao.
                </p>
              )}
            </div>
            {subscription?.autoRenew && (
              <Button
                variant="outline"
                disabled={cancelMut.isPending}
                onClick={handleCancelAutoRenew}
              >
                {cancelMut.isPending ? 'Đang xử lý…' : 'Huỷ gia hạn tự động'}
              </Button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/courses">
              <Button>Khám phá khoá học</Button>
            </Link>
            <Link to="/dashboard">
              <Button variant="outline">Về Tổng quan</Button>
            </Link>
          </div>
        </Card>
      ) : (
        <>
          {user && (
            <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="space-y-1 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-ink">Trạng thái gói hiện tại:</span>
                  <Badge color="slate">{effectivePlan ?? user.plan}</Badge>
                  {subscription && (
                    <Badge color={subscription.status === 'ACTIVE' ? 'blue' : 'amber'}>
                      {subscription.status}
                    </Badge>
                  )}
                </div>
                {loadingSub ? (
                  <p className="text-xs text-slate-500">Đang kiểm tra thông tin gói dịch vụ…</p>
                ) : (
                  <p className="text-xs text-slate-500">
                    Tài khoản đang sử dụng gói FREE học thuật mặc định.
                  </p>
                )}
              </div>
            </Card>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <Card className="p-6">
              <h3 className="text-lg font-bold">FREE</h3>
              <p className="mt-1 text-2xl font-bold">
                0đ <span className="text-sm font-normal text-slate-500">/ mãi mãi</span>
              </p>
              <ul className="mt-4 space-y-2 text-sm text-slate-600">
                <li>✓ Tải tài liệu học thuật đã duyệt (sau khi đăng nhập)</li>
                <li>
                  ✓ AI luyện tập: {FREE_AI_QUOTA_PER_DAY} câu/ngày · Trợ lý Gemini:{' '}
                  {FREE_AI_QUOTA_PER_DAY} lượt/ngày
                </li>
                <li>✓ AI Review: 3 bộ đề 20 câu/ngày · 150.000 token/tháng</li>
                <li>
                  ✓ Playground: {freeRamMb} MB RAM, timeout {FREE_CPU_LIMIT_S}s CPU,{' '}
                  {FREE_RUN_QUOTA_PER_DAY} lần chạy/ngày, {FREE_SNIPPET_LIMIT} snippet
                </li>
              </ul>
              <p className="mt-4 text-sm text-slate-500">
                Gói hiện tại của bạn: {user ? effectivePlan ?? user.plan : 'Guest'}
              </p>
            </Card>

            <Card className="border-primary p-6">
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-bold">PREMIUM</h3>
                <Badge color="navy">Nâng cao</Badge>
              </div>
              <p className="mt-1 text-2xl font-bold">
                {formatVND(PREMIUM_MONTHLY_PRICE_VND)}{' '}
                <span className="text-sm font-normal text-slate-500">/ tháng (mức tham chiếu)</span>
              </p>
              <ul className="mt-4 space-y-2 text-sm text-slate-600">
                <li>✓ AI luyện tập &amp; Trợ lý Gemini không giới hạn lượt/ngày</li>
                <li>✓ AI Review: 30 bộ đề 20 câu/ngày · 5.000.000 token/tháng</li>
                <li>✓ Lộ trình học tập thích ứng AI theo từng khoá học &amp; gói bổ trợ</li>
                <li>
                  ✓ Playground: {premiumRamMb} MB RAM, timeout {PREMIUM_CPU_LIMIT_S}s CPU,{' '}
                  {PREMIUM_RUN_QUOTA_PER_DAY} lần chạy/ngày, {PREMIUM_SNIPPET_LIMIT} snippet
                </li>
              </ul>

              <div className="mt-5 rounded border border-border bg-surface p-3 text-xs text-slate-600">
                {!user ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>Đăng nhập để xem trạng thái gói của tài khoản.</span>
                    <Link to="/login" state={{ redirect: '/pricing' }}>
                      <Button variant="outline">Đăng nhập</Button>
                    </Link>
                  </div>
                ) : (
                  <p>
                    Luồng thanh toán trực tuyến và tích hợp cổng thanh toán điện tử nằm ngoài phạm vi
                    triển khai hiện tại. Quản trị viên (ADMIN) có thể cấp hoặc gia hạn gói PREMIUM trực
                    tiếp tại mục Quản trị người dùng.
                  </p>
                )}
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
