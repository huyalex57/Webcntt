import { useState } from 'react';
import { Badge, Card, Pagination, Select } from '../../components/ui';
import { useAdminAuditLogs } from './api';

const ACTION_OPTIONS = [
  'USER_ROLE_CHANGE',
  'USER_LOCK',
  'USER_UNLOCK',
  'SUBSCRIPTION_ADMIN_GRANT',
  'SUBSCRIPTION_ADMIN_REVOKE',
  'RESOURCE_APPROVE',
  'RESOURCE_HIDE',
  'RESOURCE_REJECT',
  'REPORT_RESOLVE',
  'COURSE_CREATE',
  'COURSE_APPROVE',
  'COURSE_REJECT',
];

const PAGE_SIZE = 15;

export function AuditLogPanel() {
  const [actionFilter, setActionFilter] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading } = useAdminAuditLogs({
    action: actionFilter || undefined,
    page,
    limit: PAGE_SIZE,
  });

  const logs = data?.items ?? [];
  const total = data?.meta?.total ?? logs.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <Card className="space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold">Nhật ký hệ thống (AuditLog)</h3>
          <p className="mt-1 text-sm text-slate-600">
            Theo dõi toàn bộ thao tác nhạy cảm: đổi role, khoá/mở khoá, thay đổi gói và kiểm duyệt
            nội dung.
          </p>
        </div>
        <div className="w-64">
          <Select
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Lọc theo hành động"
          >
            <option value="">Tất cả hành động</option>
            {ACTION_OPTIONS.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {isLoading ? (
        <p className="text-sm text-slate-500">Đang tải nhật ký hệ thống…</p>
      ) : logs.length === 0 ? (
        <p className="text-sm text-slate-500">Chưa có bản ghi nhật ký phù hợp.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b text-left text-slate-500">
                <th className="py-2 pr-3">Thời gian</th>
                <th className="pr-3">Người thực hiện</th>
                <th className="pr-3">Hành động</th>
                <th className="pr-3">Đối tượng</th>
                <th>Chi tiết</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log.id} className="border-b last:border-0 align-top">
                  <td className="whitespace-nowrap py-2.5 pr-3 text-slate-500">
                    {new Date(log.createdAt).toLocaleString('vi-VN')}
                  </td>
                  <td className="py-2.5 pr-3">
                    {log.actorDisplayName ? (
                      <>
                        <p className="font-medium text-ink">{log.actorDisplayName}</p>
                        <p className="text-slate-500">
                          {log.actorEmail} ({log.actorRole})
                        </p>
                      </>
                    ) : (
                      <span className="text-slate-400">Hệ thống / Webhook</span>
                    )}
                  </td>
                  <td className="py-2.5 pr-3">
                    <Badge color="navy">{log.action}</Badge>
                  </td>
                  <td className="py-2.5 pr-3">
                    <span className="font-medium">{log.resource}</span>
                    {log.resourceId && (
                      <p className="font-mono text-[11px] text-slate-500">{log.resourceId}</p>
                    )}
                  </td>
                  <td className="py-2.5">
                    {log.metadata ? (
                      <pre className="max-w-sm overflow-x-auto rounded bg-surface p-1.5 font-mono text-[11px] text-slate-700">
                        {JSON.stringify(log.metadata)}
                      </pre>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex justify-center pt-2">
          <Pagination page={page} totalPages={totalPages} onPage={setPage} />
        </div>
      )}
    </Card>
  );
}
