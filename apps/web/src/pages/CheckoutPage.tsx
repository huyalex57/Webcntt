import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ORDER_STATUS_LABELS, type Order } from '@devstudy/shared';
import {
  useCreateCourseOrder,
  useOrderDetail,
  useSimulateSandboxPayment,
  useValidateCourseCoupon,
} from '../features/courses/api';
import { useToast } from '../lib/toast';
import { formatVND } from '../lib/utils';
import { Badge, Button, Card, EmptyState, Input, PageHeader } from '../components/ui';

export default function CheckoutPage() {
  const { orderId = '' } = useParams();
  const location = useLocation();
  const nav = useNavigate();
  const toast = useToast();

  const initialOrder = (location.state as { order?: Order } | null)?.order;
  const { data: fetchedOrder, isLoading, isError, refetch } = useOrderDetail(orderId);
  const order = fetchedOrder ?? initialOrder;

  const validateCouponMut = useValidateCourseCoupon();
  const createOrderMut = useCreateCourseOrder();
  const simulateMut = useSimulateSandboxPayment();

  const [couponInput, setCouponInput] = useState('');
  const [couponPreview, setCouponPreview] = useState<{
    code: string;
    discountAmount: number;
    finalAmount: number;
  } | null>(null);

  if (isLoading && !order) {
    return <p className="text-sm text-slate-500">Đang tải thông tin đơn hàng…</p>;
  }

  if (!order || (isError && !initialOrder)) {
    return (
      <EmptyState
        title="Không tìm thấy đơn hàng"
        hint="Đơn hàng không tồn tại hoặc bạn không có quyền truy cập đơn hàng này."
        action={
          <Link to="/courses">
            <Button>Quay lại khoá học</Button>
          </Link>
        }
      />
    );
  }

  const courseItem = order.items.find((i) => i.itemType === 'COURSE');
  const courseId = courseItem?.courseId ?? null;
  const isPending = order.status === 'PENDING';
  const isPaid = order.status === 'PAID';

  const handleApplyCoupon = async () => {
    if (!courseId || !couponInput.trim()) return;
    try {
      const preview = await validateCouponMut.mutateAsync({
        code: couponInput.trim(),
        courseId,
      });
      setCouponPreview({
        code: preview.code,
        discountAmount: preview.discountAmount,
        finalAmount: preview.finalAmount,
      });
      const updatedOrder = await createOrderMut.mutateAsync({
        courseId,
        couponCode: preview.code,
        provider: order.provider,
      });
      toast.push(`Đã áp mã ${preview.code} — Giảm ${formatVND(preview.discountAmount)}`);
      nav(`/checkout/${updatedOrder.orderId}`, { replace: true, state: { order: updatedOrder } });
    } catch (err: any) {
      toast.push(err?.message || 'Mã giảm giá không hợp lệ', 'error');
    }
  };

  const handleSandboxPay = async (outcome: 'succeeded' | 'failed') => {
    try {
      const res = await simulateMut.mutateAsync({ orderId: order.orderId, outcome });
      await refetch();
      if (outcome === 'succeeded' && res.orderStatus === 'PAID') {
        toast.push('Thanh toán Sandbox thành công! Webhook HMAC đã xác nhận và cấp quyền học.');
      } else if (outcome === 'failed') {
        toast.push('Đã mô phỏng webhook thanh toán thất bại (FAILED).', 'info');
      }
    } catch (err: any) {
      toast.push(err?.message || 'Không thể thực hiện thanh toán Sandbox', 'error');
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader
        title="Thanh toán đơn hàng"
        subtitle={`Mã đơn hàng: ${order.orderCode} · Cổng thanh toán: ${order.provider}`}
      />

      <Card className="space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <span className="text-sm font-medium text-slate-600">Trạng thái đơn hàng</span>
          <Badge
            color={
              isPaid
                ? 'green'
                : isPending
                  ? 'amber'
                  : order.status === 'FAILED'
                    ? 'red'
                    : 'slate'
            }
          >
            {ORDER_STATUS_LABELS[order.status] ?? order.status}
          </Badge>
        </div>

        <ul className="space-y-2 text-sm">
          {order.items.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-2">
              <span className="font-medium text-ink">{item.title}</span>
              <span>{formatVND(item.price)}</span>
            </li>
          ))}
        </ul>

        <div className="space-y-1 border-t border-border pt-3 text-sm">
          <div className="flex justify-between text-slate-600">
            <span>Tạm tính</span>
            <span>{formatVND(order.totalAmount)}</span>
          </div>
          {order.discountAmount > 0 && (
            <div className="flex justify-between text-emerald-700">
              <span>Giảm giá {order.couponCode ? `(${order.couponCode})` : ''}</span>
              <span>-{formatVND(order.discountAmount)}</span>
            </div>
          )}
          <div className="flex justify-between pt-1 text-base font-bold text-primary">
            <span>Tổng thanh toán</span>
            <span>{formatVND(order.finalAmount)}</span>
          </div>
        </div>

        {isPending && courseId && (
          <div className="space-y-2 rounded border border-border bg-surface p-3">
            <p className="text-xs font-medium text-slate-600">
              Mã giảm giá (VD: <code>DEVSTUDY20</code>, <code>DEVSTUDY50K</code>)
            </p>
            <div className="flex gap-2">
              <Input
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value)}
                placeholder="Nhập mã giảm giá…"
              />
              <Button
                variant="outline"
                onClick={handleApplyCoupon}
                disabled={validateCouponMut.isPending || createOrderMut.isPending}
              >
                Áp dụng
              </Button>
            </div>
            {couponPreview && (
              <p className="text-xs text-emerald-700">
                Đã áp mã {couponPreview.code}: còn {formatVND(couponPreview.finalAmount)}
              </p>
            )}
          </div>
        )}

        {isPaid ? (
          <div className="space-y-3 rounded border border-emerald-200 bg-emerald-50 p-4">
            <p className="text-sm font-semibold text-emerald-800">
              Đơn hàng đã thanh toán thành công! Quyền truy cập đã được cấp tự động qua Signed
              Webhook.
            </p>
            <div className="flex flex-wrap gap-2">
              {courseId && (
                <Link to={`/courses/${courseId}`}>
                  <Button>Vào học khoá học ngay →</Button>
                </Link>
              )}
              <Link to="/my-courses">
                <Button variant="outline">Xem Khoá học của tôi</Button>
              </Link>
            </div>
          </div>
        ) : isPending ? (
          <div className="space-y-3 border-t border-border pt-4">
            <p className="text-xs text-slate-500">
              Chế độ Sandbox (Dev/QA): Bấm nút bên dưới để gửi Webhook có chữ ký HMAC-SHA256 hợp lệ
              tới <code>POST /api/v1/payments/sandbox/simulate</code>.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => handleSandboxPay('succeeded')}
                disabled={simulateMut.isPending}
              >
                {simulateMut.isPending
                  ? 'Đang xác nhận Webhook…'
                  : 'Thanh toán thành công (Sandbox Webhook)'}
              </Button>
              <Button
                variant="outline"
                onClick={() => handleSandboxPay('failed')}
                disabled={simulateMut.isPending}
              >
                Giả lập thất bại
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex gap-2 pt-2">
            {courseId && (
              <Link to={`/courses/${courseId}`}>
                <Button>Quay lại trang khoá học</Button>
              </Link>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
