import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type Level,
  type Resource,
  type ResourceComment,
  type ResourceType,
  type SourceType,
  type Topic,
} from '@devstudy/shared';
import { apiClient } from '../../../lib/api-client';

// ==========================================
// 1. Types & Data Transformers
// ==========================================

export interface ResourceFilter {
  q?: string;
  topic?: string;
  type?: string;
  format?: string;
  source?: string;
  sourceType?: string;
  level?: string;
  page?: number;
  limit?: number;
  status?: string;
}

export interface ResourceDetailReview {
  id: string;
  user: string;
  rating: number;
  comment?: string | null;
  createdAt: string;
}

export interface ResourceDetail extends Resource {
  level: Level;
  format: ResourceType;
  sourceType: SourceType;
  views: number;
  collectionsCount: number;
  isBookmarked: boolean;
  requiresAuth: boolean;
  downloadUrl?: string | null;
  rejectReason?: string | null;
  reviews: ResourceDetailReview[];
}

export type ResourceListResponse = ResourceDetail[] & {
  pagination?: {
    total?: number;
    page?: number;
    limit?: number;
    totalPages?: number;
    hasMore?: boolean;
    nextCursor?: string | null;
  };
};

export function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export function mapApiResource(r: any): ResourceDetail {
  const format = (r.format || r.type || 'TEXTBOOK') as ResourceType;
  const sourceType = (r.sourceType || r.source || 'COMMUNITY') as SourceType;
  const level = (r.level || 'CO_BAN') as Level;
  const topic = (r.topic || 'CTDL') as Topic;

  return {
    id: String(r.id),
    title: r.title || '',
    description: r.description || '',
    topic,
    type: format,
    format,
    language: r.language || 'Tiếng Việt',
    author: r.author || 'Tác giả ẩn danh',
    uploaderId: r.authorId || r.uploaderId,
    source: sourceType,
    sourceType,
    status: r.status || 'PUBLISHED',
    downloads: r.downloads ?? 0,
    views: r.views ?? 0,
    rating: Number(r.rating ?? 0),
    ratingCount: r.ratingCount ?? 0,
    fileSize: typeof r.fileSize === 'number' ? formatBytes(r.fileSize) : (r.fileSize || 'N/A'),
    fileUrl: r.url || r.fileUrl,
    tags: Array.isArray(r.tags) ? r.tags : [],
    createdAt: r.createdAt || new Date().toISOString(),
    level,
    collectionsCount: r.collectionsCount ?? 0,
    isBookmarked: Boolean(r.isBookmarked),
    requiresAuth: Boolean(r.requiresAuth),
    downloadUrl: r.downloadUrl,
    rejectReason: r.rejectReason,
    reviews: Array.isArray(r.reviews)
      ? r.reviews.map((rev: any) => ({
          id: String(rev.id),
          user: rev.user || rev.author || 'Thành viên',
          rating: Number(rev.rating || 5),
          comment: rev.comment || rev.content || '',
          createdAt: rev.createdAt || new Date().toISOString(),
        }))
      : [],
  };
}

// ==========================================
// 2. Direct S3 Upload Utility (XHR with Progress)
// ==========================================

export function uploadFileToS3(
  uploadUrl: string,
  file: File,
  onProgress?: (percent: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');

    if (onProgress && xhr.upload) {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          const percent = Math.round((event.loaded / event.total) * 100);
          onProgress(percent);
        }
      };
    }

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        reject(new Error(`Tải tệp lên kho lưu trữ thất bại (Mã phản hồi: ${xhr.status})`));
      }
    };

    xhr.onerror = () => {
      reject(new Error('Lỗi mạng hoặc CORS khi tải tệp lên máy chủ lưu trữ (MinIO/S3)'));
    };

    xhr.send(file);
  });
}

// ==========================================
// 3. React Query Hooks
// ==========================================

/**
 * Lấy danh sách tài liệu từ Backend API (Full-Text Search, Lọc đa tiêu chí, Phân trang)
 */
export const useResources = (f: ResourceFilter = {}) =>
  useQuery<ResourceListResponse>({
    queryKey: ['resources', f],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (f.q?.trim()) params.set('q', f.q.trim());
      if (f.topic) params.set('topic', f.topic);
      if (f.format || f.type) params.set('format', (f.format || f.type)!);
      if (f.sourceType || f.source) params.set('sourceType', (f.sourceType || f.source)!);
      if (f.level) params.set('level', f.level);
      if (f.page) params.set('page', String(f.page));
      if (f.limit) params.set('limit', String(f.limit));

      const queryStr = params.toString() ? `?${params.toString()}` : '';
      const res = await apiClient<{ data: any[]; meta?: any }>(
        `/resources${queryStr}`,
        { withMeta: true } as any
      );

      const items = Array.isArray(res.data) ? res.data.map(mapApiResource) : [];
      const list: ResourceListResponse = items as any;
      list.pagination = res.meta;
      return list;
    },
  });

/**
 * Xem chi tiết tài liệu (Guest xem được thông tin; cấp presigned download URL khi đã login)
 */
export const useResource = (id: string) =>
  useQuery<ResourceDetail>({
    queryKey: ['resource', id],
    queryFn: async () => {
      const raw = await apiClient<any>(`/resources/${id}`);
      return mapApiResource(raw);
    },
    enabled: !!id,
  });

/**
 * Yêu cầu presigned upload URL và đóng góp tài liệu lên S3/MinIO
 */
export interface ContributeResourcePayload {
  title: string;
  description: string;
  topic: Topic;
  type: ResourceType;
  file?: File | null;
  fileUrl?: string;
  tags: string;
  onProgress?: (percent: number) => void;
}

export const useContributeResource = () => {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (payload: ContributeResourcePayload) => {
      let fileKey: string | undefined;
      let fileSize: number | undefined;

      // Bước 1 & 2: Nếu có chọn file -> Xin Presigned PUT URL và upload lên S3
      if (payload.file) {
        const presignRes = await apiClient<{ uploadUrl: string; fileKey: string }>(
          '/resources/presign-upload',
          {
            method: 'POST',
            body: JSON.stringify({
              fileName: payload.file.name,
              fileType: payload.file.type || 'application/pdf',
              fileSize: payload.file.size,
              topic: payload.topic,
            }),
          }
        );

        await uploadFileToS3(presignRes.uploadUrl, payload.file, payload.onProgress);
        fileKey = presignRes.fileKey;
        fileSize = payload.file.size;
      }

      // Bước 3: Gửi metadata về Backend tạo bản ghi PENDING
      const createRes = await apiClient<any>('/resources', {
        method: 'POST',
        body: JSON.stringify({
          title: payload.title,
          description: payload.description,
          topic: payload.topic,
          format: payload.type,
          tags: payload.tags,
          fileKey,
          fileSize,
          url: payload.fileUrl || undefined,
        }),
      });

      return mapApiResource(createRes);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['resources'] });
      qc.invalidateQueries({ queryKey: ['admin-resources-pending'] });
    },
  });
};

/**
 * Bookmark / Bỏ lưu tài liệu
 */
export const useToggleBookmark = () => {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (resourceId: string) => {
      return apiClient<{ bookmarked: boolean }>(`/resources/${resourceId}/bookmark`, {
        method: 'POST',
      });
    },
    onSuccess: (_, resourceId) => {
      qc.invalidateQueries({ queryKey: ['resource', resourceId] });
      qc.invalidateQueries({ queryKey: ['resources'] });
    },
  });
};

/**
 * Đánh giá tài liệu (1-5 sao và bình luận)
 */
export const useCreateReview = (resourceId: string) => {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async ({ rating, comment }: { rating: number; comment?: string }) => {
      return apiClient<any>(`/resources/${resourceId}/reviews`, {
        method: 'POST',
        body: JSON.stringify({ rating, comment }),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['resource', resourceId] });
      qc.invalidateQueries({ queryKey: ['resources'] });
      qc.invalidateQueries({ queryKey: ['resource-comments', resourceId] });
    },
  });
};

/**
 * Gửi báo cáo vi phạm
 */
export const useReportResource = () =>
  useMutation({
    mutationFn: async ({
      id,
      reason,
      detail,
    }: {
      id: string;
      reason: string;
      detail: string;
    }) => {
      return apiClient<any>(`/resources/${id}/report`, {
        method: 'POST',
        body: JSON.stringify({ reason, detail }),
      });
    },
  });

// ==========================================
// 4. Moderator & Admin Endpoints Hooks
// ==========================================

/**
 * Lấy danh sách hàng đợi tài liệu PENDING chờ duyệt
 */
export const usePendingResources = () =>
  useQuery<ResourceDetail[]>({
    queryKey: ['admin-resources-pending'],
    queryFn: async () => {
      const res = await apiClient<{ items: any[]; total: number }>(
        '/admin/resources?status=PENDING'
      );
      const items = res?.items ?? (Array.isArray(res) ? res : []);
      return items.map(mapApiResource);
    },
  });

/**
 * Phê duyệt tài liệu -> chuyển PUBLISHED
 */
export const useApproveResource = () => {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      return apiClient<any>(`/admin/resources/${id}/approve`, {
        method: 'PATCH',
      });
    },
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: ['admin-resources-pending'] });
      qc.invalidateQueries({ queryKey: ['resources'] });
      qc.invalidateQueries({ queryKey: ['resource', id] });
    },
  });
};

/**
 * Từ chối tài liệu -> chuyển REJECTED kèm lý do
 */
export const useRejectResource = () => {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
      return apiClient<any>(`/admin/resources/${id}/reject`, {
        method: 'PATCH',
        body: JSON.stringify({ reason }),
      });
    },
    onSuccess: (_, { id }) => {
      qc.invalidateQueries({ queryKey: ['admin-resources-pending'] });
      qc.invalidateQueries({ queryKey: ['resources'] });
      qc.invalidateQueries({ queryKey: ['resource', id] });
    },
  });
};

// ==========================================
// 5. Compatibility Shims for Comments
// ==========================================

export const useResourceComments = (resourceId: string) =>
  useQuery<ResourceComment[]>({
    queryKey: ['resource-comments', resourceId],
    queryFn: async () => {
      const raw = await apiClient<any>(`/resources/${resourceId}`);
      const detail = mapApiResource(raw);
      return detail.reviews.map((rev) => ({
        id: rev.id,
        resourceId,
        author: rev.user,
        userRole: 'STUDENT',
        content: rev.comment || '',
        rating: rev.rating,
        createdAt: new Date(rev.createdAt).toLocaleDateString('vi-VN'),
        replies: [],
      }));
    },
    enabled: !!resourceId,
  });

export const useAddComment = (resourceId: string) => {
  const createReview = useCreateReview(resourceId);
  return {
    ...createReview,
    mutateAsync: async (data: {
      content: string;
      rating?: number;
      author?: string;
      userRole?: string;
      parentId?: string;
    }) => {
      return createReview.mutateAsync({
        rating: data.rating || 5,
        comment: data.content,
      });
    },
  };
};

export const useRateResource = (resourceId: string) => {
  const createReview = useCreateReview(resourceId);
  return {
    ...createReview,
    mutateAsync: async (rating: number) => {
      return createReview.mutateAsync({ rating });
    },
  };
};
