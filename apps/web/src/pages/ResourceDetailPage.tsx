import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { RESOURCE_TYPE_LABELS, TOPIC_LABELS } from '@devstudy/shared';
import {
  useResource,
  useReportResource,
  useToggleBookmark,
} from '../features/resources/api';
import { ReportModal, ResourceCommentsSection } from '../features/resources/components';
import { useAuth } from '../features/auth/AuthContext';
import { useToast } from '../lib/toast';
import { Badge, Button, Card, EmptyState, PageHeader } from '../components/ui';

export default function ResourceDetailPage() {
  const { id = '' } = useParams();
  const { data: r, isLoading } = useResource(id);
  const { user } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const reportMutation = useReportResource();
  const bookmarkMutation = useToggleBookmark();

  const [reportOpen, setReportOpen] = useState(false);

  if (isLoading) return <p className="text-sm text-slate-500">Đang tải chi tiết tài liệu…</p>;
  if (!r) {
    return (
      <EmptyState
        title="Không tìm thấy tài liệu"
        action={
          <Link to="/resources">
            <Button>Về kho tài liệu</Button>
          </Link>
        }
      />
    );
  }

  const handleDownload = () => {
    if (!user) {
      nav('/login', { state: { redirect: `/resources/${id}` } });
      toast.push('Bạn cần đăng nhập để tải tài liệu học tập', 'info');
      return;
    }

    if (!r.downloadUrl) {
      toast.push('Tài liệu chưa có liên kết tải xuống khả dụng hoặc đang được kiểm tra', 'error');
      return;
    }

    // Tải xuống trực tiếp từ Presigned GET URL của S3/MinIO
    const link = document.createElement('a');
    link.href = r.downloadUrl;
    link.setAttribute('download', r.title);
    link.target = '_blank';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.push(`Đang bắt đầu tải “${r.title}” (${r.fileSize})`);
  };

  const handleToggleBookmark = async () => {
    if (!user) {
      nav('/login', { state: { redirect: `/resources/${id}` } });
      toast.push('Vui lòng đăng nhập để lưu tài liệu vào bộ sưu tập', 'info');
      return;
    }

    try {
      const res = await bookmarkMutation.mutateAsync(id);
      toast.push(res.bookmarked ? 'Đã lưu vào bộ sưu tập của tôi' : 'Đã xoá khỏi bộ sưu tập');
    } catch {
      toast.push('Không thể cập nhật bộ sưu tập, vui lòng thử lại sau', 'error');
    }
  };

  const handleReportSubmit = async (reason: string, detail: string) => {
    if (detail.trim().length < 10) {
      toast.push('Mô tả vi phạm tối thiểu 10 ký tự', 'error');
      return;
    }
    try {
      await reportMutation.mutateAsync({ id, reason, detail });
      toast.push('Đã gửi báo cáo vi phạm — Moderator sẽ xem xét và xử lý');
    } catch (err: any) {
      toast.push(err?.message || 'Lỗi gửi báo cáo vi phạm', 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title={r.title}
        subtitle={`${TOPIC_LABELS[r.topic]} · ${RESOURCE_TYPE_LABELS[r.type]} · ${r.author}`}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <div className="flex flex-wrap gap-2">
            <Badge color="blue">{TOPIC_LABELS[r.topic]}</Badge>
            <Badge>{RESOURCE_TYPE_LABELS[r.type]}</Badge>
            <Badge
              color={
                r.status === 'PUBLISHED'
                  ? 'green'
                  : r.status === 'PENDING'
                  ? 'amber'
                  : 'red'
              }
            >
              {r.status === 'PUBLISHED' ? 'Đã xuất bản' : r.status === 'PENDING' ? 'Đang chờ duyệt' : 'Bị từ chối'}
            </Badge>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-slate-700">{r.description}</p>
          <div className="mt-3 flex flex-wrap gap-1">
            {r.tags.map((t) => (
              <span key={t} className="rounded bg-surface px-2 py-0.5 text-xs text-slate-600">
                #{t}
              </span>
            ))}
          </div>
          <p className="mt-4 text-sm text-slate-500">
            Ngôn ngữ: {r.language} · Kích thước: {r.fileSize} · Nguồn:{' '}
            {r.source === 'OFFICIAL'
              ? 'Chính quy khoa CNTT'
              : r.source === 'LECTURER'
              ? 'Giảng viên chia sẻ'
              : 'Cộng đồng sinh viên'}
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button onClick={handleDownload}>↓ Tải xuống {user ? '' : '(cần đăng nhập)'}</Button>
            <Button variant="outline" onClick={handleToggleBookmark}>
              {r.isBookmarked ? '★ Đã lưu vào bộ sưu tập' : '☆ Lưu vào bộ sưu tập'}
            </Button>
            <Button variant="outline" onClick={() => setReportOpen(true)}>
              Báo cáo vi phạm
            </Button>
          </div>
          {!user && (
            <p className="mt-3 text-sm text-amber-700">
              Guest chỉ xem trước thông tin tài liệu. Đăng nhập để tải toàn bộ tệp và lưu vào bộ sưu tập cá nhân.
            </p>
          )}

          <div className="mt-6 border-t border-border pt-6">
            <ResourceCommentsSection resourceId={id} />
          </div>
        </Card>
        <Card className="p-5">
          <h3 className="font-semibold">Thống kê</h3>
          <dl className="mt-2 space-y-1 text-sm">
            <div className="flex justify-between">
              <dt className="text-slate-500">Lượt tải</dt>
              <dd className="font-medium">{r.downloads.toLocaleString('vi-VN')}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Lượt xem</dt>
              <dd className="font-medium">{r.views.toLocaleString('vi-VN')}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Đánh giá</dt>
              <dd className="font-medium">
                ★ {r.rating} ({r.ratingCount} lượt)
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Ngày đăng</dt>
              <dd className="font-medium">{new Date(r.createdAt).toLocaleDateString('vi-VN')}</dd>
            </div>
          </dl>
          <h3 className="mt-5 font-semibold">Tài liệu liên quan</h3>
          <p className="mt-1 text-sm text-slate-500">
            Xem thêm tài liệu cùng môn {TOPIC_LABELS[r.topic]} trong{' '}
            <Link to={`/resources?topic=${r.topic}`} className="font-semibold text-primary">
              kho tài liệu →
            </Link>
          </p>
        </Card>
      </div>

      <ReportModal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        onSubmit={handleReportSubmit}
      />
    </div>
  );
}
