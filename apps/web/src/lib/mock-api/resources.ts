import type { ContributeResourceInput, Resource, ResourceComment } from '@devstudy/shared';
import { RESOURCES } from '../seed/resources';
import { delay, ApiError } from './common';

export interface ResourceFilter {
  q?: string;
  topic?: string;
  type?: string;
  source?: string;
  status?: string;
  uploaderId?: string;
}

// In-memory comments store
const COMMENTS: Record<string, ResourceComment[]> = {};

export async function listResources(f: ResourceFilter = {}): Promise<Resource[]> {
  await delay();
  return RESOURCES.filter((r) => {
    if (f.q && !(r.title + r.description + r.tags.join(' ')).toLowerCase().includes(f.q.toLowerCase())) return false;
    if (f.topic && r.topic !== f.topic) return false;
    if (f.type && r.type !== f.type) return false;
    if (f.source && r.source !== f.source) return false;
    if (f.status && r.status !== f.status) return false;
    if (f.uploaderId && r.uploaderId !== f.uploaderId) return false;
    return true;
  });
}

export async function getResource(id: string): Promise<Resource> {
  await delay(200);
  const r = RESOURCES.find((x) => x.id === id);
  if (!r) throw new ApiError(404, 'Không tìm thấy tài liệu');
  return r;
}

export async function reportResource(resourceId: string, reason: string, detail: string): Promise<{ ok: boolean }> {
  await delay();
  void resourceId;
  void reason;
  void detail;
  return { ok: true };
}

export async function contributeResource(
  input: ContributeResourceInput & { author: string; uploaderId?: string }
): Promise<Resource> {
  await delay(500);
  const newRes: Resource = {
    id: `r-${Date.now()}`,
    title: input.title?.trim() || 'Không có tiêu đề',
    description: input.description?.trim() ?? '',
    topic: input.topic,
    type: input.type,
    language: input.language || 'Tiếng Việt',
    author: input.author,
    source: 'COMMUNITY',
    status: 'PENDING',
    downloads: 0,
    likeCount: 0,
    rating: 5.0,
    ratingCount: 1,
    fileSize: '15.4 MB',
    fileUrl: input.fileUrl,
    tags: (input.tags ?? '').split(',').map((t) => t.trim()).filter(Boolean),
    uploaderId: input.uploaderId,
    createdAt: new Date().toISOString().slice(0, 10),
  };
  RESOURCES.unshift(newRes);
  return newRes;
}

export async function rateResource(
  resourceId: string,
  userRating: number
): Promise<{ rating: number; ratingCount: number }> {
  await delay(300);
  const r = RESOURCES.find((x) => x.id === resourceId);
  if (!r) throw new ApiError(404, 'Không tìm thấy tài liệu');

  const newCount = r.ratingCount + 1;
  const newRating = Number(((r.rating * r.ratingCount + userRating) / newCount).toFixed(1));
  r.rating = newRating;
  r.ratingCount = newCount;
  return { rating: newRating, ratingCount: newCount };
}

export async function listComments(resourceId: string): Promise<ResourceComment[]> {
  await delay(200);
  return COMMENTS[resourceId] ?? [];
}

export async function addComment(
  resourceId: string,
  comment: { author: string; userRole?: string; content: string; rating?: number; parentId?: string }
): Promise<ResourceComment> {
  await delay(300);
  const list = COMMENTS[resourceId] ?? [];
  const newComment: ResourceComment = {
    id: `cmt-${Date.now()}`,
    resourceId,
    author: comment.author,
    userRole: comment.userRole ?? 'STUDENT',
    content: comment.content,
    rating: comment.rating,
    createdAt: new Date().toLocaleString('vi-VN'),
  };

  if (comment.parentId) {
    const parent = list.find((c) => c.id === comment.parentId);
    if (parent) {
      parent.replies = [...(parent.replies ?? []), newComment];
    } else {
      list.unshift(newComment);
    }
  } else {
    list.unshift(newComment);
  }

  COMMENTS[resourceId] = list;

  // If a rating is included, update resource rating
  if (comment.rating) {
    await rateResource(resourceId, comment.rating);
  }

  return newComment;
}
