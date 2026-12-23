import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  useBookmarks,
  useResourcesPaginated,
} from '../features/resources/api';
import {
  ContributeResourceModal,
  ResourceCard,
  ResourceFilterBar,
  type ResourceSortOption,
} from '../features/resources/components';
import { Button, EmptyState, PageHeader, Pagination, SkeletonCard, Tabs } from '../components/ui';
import { FEATURE_FLAGS } from '../lib/features';
import { canCreateResource } from '../lib/gating';
import { useAuth } from '../features/auth/AuthContext';

const PAGE_SIZE = 6;

export default function ResourcesPage() {
  const { user } = useAuth();
  const session = user ? { role: user.role, plan: user.plan } : null;
  const canUploadResource =
    canCreateResource(session) &&
    (FEATURE_FLAGS.lecturerFlow || user?.role !== 'LECTURER');

  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<'all' | 'mine' | 'saved'>('all');
  const [q, setQ] = useState(() => searchParams.get('q') || '');
  const [topic, setTopic] = useState(() => searchParams.get('topic') || '');
  const [type, setType] = useState(() => searchParams.get('type') || '');
  const [source, setSource] = useState(() => searchParams.get('source') || '');
  const [sort, setSort] = useState<ResourceSortOption>('newest');
  const [page, setPage] = useState(1);
  const [contributeOpen, setContributeOpen] = useState(false);

  useEffect(() => {
    const urlTopic = searchParams.get('topic');
    if (urlTopic !== null && urlTopic !== topic) {
      setTopic(urlTopic);
      setPage(1);
    }
  }, [searchParams, topic]);

  // Reset restricted tabs whenever role changes (e.g. RoleSwitcher or logout)
  useEffect(() => {
    if (!user && activeTab !== 'all') {
      setActiveTab('all');
      setPage(1);
    } else if (!canUploadResource && activeTab === 'mine') {
      setActiveTab('all');
      setPage(1);
    }
  }, [user, canUploadResource, activeTab]);

  const filter = useMemo(
    () => ({
      q: q || undefined,
      topic: topic || undefined,
      type: type || undefined,
      source: source || undefined,
      sort: sort !== 'newest' ? sort : undefined,
      mine: activeTab === 'mine' ? true : undefined,
      saved: activeTab === 'saved' ? true : undefined,
      page,
      limit: PAGE_SIZE,
    }),
    [q, topic, type, source, sort, activeTab, page]
  );

  const shouldQuery = activeTab === 'all' || Boolean(user);
  const { data, isLoading } = useResourcesPaginated(filter, shouldQuery);
  const { data: bookmarks = [] } = useBookmarks(Boolean(user));
  const { data: mySummary } = useResourcesPaginated(
    { mine: true, limit: 1 },
    Boolean(user && canUploadResource)
  );

  const pageItems = data?.items ?? [];
  const totalCount = data?.meta?.total ?? pageItems.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  const visibleTabs = useMemo(() => {
    const tabs: Array<{ id: 'all' | 'mine' | 'saved'; label: string; count?: number }> = [
      { id: 'all', label: 'Tất cả tài liệu' },
    ];
    if (canUploadResource) {
      tabs.push({
        id: 'mine',
        label: 'Tài liệu của tôi',
        count: mySummary?.meta?.total ?? 0,
      });
    }
    if (user) {
      tabs.push({
        id: 'saved',
        label: 'Đã lưu (Bộ sưu tập)',
        count: bookmarks.length,
      });
    }
    return tabs;
  }, [canUploadResource, user, mySummary?.meta?.total, bookmarks.length]);

  const handleFilterChange = useCallback(
    (updates: {
      q?: string;
      topic?: string;
      type?: string;
      source?: string;
      sort?: ResourceSortOption;
    }) => {
      if (updates.q !== undefined) setQ(updates.q);
      if (updates.topic !== undefined) {
        setTopic(updates.topic);
        const nextParams = new URLSearchParams(searchParams);
        if (updates.topic) nextParams.set('topic', updates.topic);
        else nextParams.delete('topic');
        setSearchParams(nextParams, { replace: true });
      }
      if (updates.type !== undefined) setType(updates.type);
      if (updates.source !== undefined) setSource(updates.source);
      if (updates.sort !== undefined) setSort(updates.sort);
      setPage(1);
    },
    [searchParams, setSearchParams]
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="Kho tài liệu môn học CNTT"
        subtitle={
          FEATURE_FLAGS.lecturerFlow
            ? 'Thư viện giáo trình chính quy, slide bài giảng, đề thi mẫu, bài tập lớn và cheat-sheet — tìm kiếm toàn văn (FTS) & kiểm duyệt bởi giảng viên.'
            : 'Thư viện giáo trình chính quy, slide bài giảng, đề thi mẫu, bài tập lớn và cheat-sheet — tìm kiếm toàn văn (FTS) & kiểm duyệt học thuật.'
        }
        actions={
          canUploadResource ? (
            <Button onClick={() => setContributeOpen(true)}>
              + Đóng góp tài liệu
            </Button>
          ) : undefined
        }
      />

      {visibleTabs.length > 1 && (
        <Tabs
          tabs={visibleTabs}
          activeId={activeTab}
          onChange={(id) => {
            setActiveTab(id as typeof activeTab);
            setPage(1);
          }}
        />
      )}

      <ResourceFilterBar
        q={q}
        topic={topic}
        type={type}
        source={source}
        sort={sort}
        totalCount={totalCount}
        onFilterChange={handleFilterChange}
      />

      {!shouldQuery ? (
        <EmptyState
          title="Vui lòng đăng nhập"
          hint="Đăng nhập để xem bộ sưu tập tài liệu bạn đã lưu."
        />
      ) : isLoading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      ) : pageItems.length === 0 ? (
        <EmptyState
          title={
            activeTab === 'mine'
              ? 'Bạn chưa đăng tải tài liệu nào'
              : activeTab === 'saved'
                ? 'Bộ sưu tập của bạn đang trống'
                : !q && !topic && !type && !source
                  ? 'Hiện chưa có tài liệu nào.'
                  : 'Không tìm thấy tài liệu phù hợp'
          }
          hint={
            activeTab === 'mine'
              ? 'Hãy tải lên giáo trình, đề thi hoặc slide để chia sẻ cho sinh viên CNTT.'
              : activeTab === 'saved'
                ? 'Nhấn "Lưu vào bộ sưu tập" trên các tài liệu bạn muốn xem lại sau.'
                : !q && !topic && !type && !source
                  ? user
                    ? 'Hãy là người đầu tiên đóng góp tài liệu học tập cho cộng đồng sinh viên CNTT.'
                    : 'Dữ liệu tài liệu sẽ hiển thị tại đây khi được đăng tải.'
                  : 'Thử thay đổi từ khoá hoặc xoá các bộ lọc đang chọn.'
          }
          action={
            activeTab === 'mine' && canUploadResource ? (
              <Button onClick={() => setContributeOpen(true)}>Đăng tài liệu ngay</Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {pageItems.map((r) => (
            <ResourceCard key={r.id} resource={r} />
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="mt-4 flex justify-center">
          <Pagination page={page} totalPages={totalPages} onPage={setPage} />
        </div>
      )}

      {canUploadResource && (
        <ContributeResourceModal
          open={contributeOpen}
          onClose={() => setContributeOpen(false)}
        />
      )}
    </div>
  );
}
