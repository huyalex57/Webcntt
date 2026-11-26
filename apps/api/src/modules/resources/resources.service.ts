import { prisma } from '../../config/prisma.js';
import { redis } from '../../config/redis.js';
import {
  CreateResourceInput,
  CreateReviewInput,
  PresignUploadInput,
  ReportResourceInput,
  ResourceQuery,
} from '@devstudy/shared';
import {
  createPresignedDownloadUrl,
  createPresignedUploadUrl,
  PresignedUploadResult,
} from '../../services/s3.service.js';
import { Prisma, Role } from '@prisma/client';

export class ResourceServiceError extends Error {
  statusCode: number;
  code: string;
  details?: any;

  constructor(message: string, statusCode = 400, code = 'RESOURCE_ERROR', details?: any) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export class ResourcesService {
  /**
   * Lấy danh sách tài liệu công khai với Full-Text Search, Lọc đa tiêu chí & Phân trang Cursor
   */
  static async getResources(query: ResourceQuery, currentUserId?: string) {
    const {
      q,
      topic,
      level,
      format,
      sourceType,
      cursor,
      page,
      limit = 10,
    } = query;

    // Cache Redis cho danh sách tài liệu thịnh hành (khi không search từ khoá và ở trang 1)
    const isTrendingQuery = !q && !cursor && (!page || page === 1);
    const cacheKey = `resources:popular:${topic || 'all'}:${format || 'all'}:${level || 'all'}:${sourceType || 'all'}`;

    if (isTrendingQuery) {
      try {
        const cached = await redis.get(cacheKey);
        if (cached) {
          return JSON.parse(cached);
        }
      } catch (err) {
        // Bỏ qua lỗi Redis nếu cache offline
      }
    }

    const where: Prisma.ResourceWhereInput = {
      status: 'PUBLISHED',
      ...(topic && { topic }),
      ...(level && { level }),
      ...(format && { format }),
      ...(sourceType && { sourceType }),
    };

    if (q && q.trim()) {
      const searchTerm = q.trim();
      where.OR = [
        { title: { contains: searchTerm, mode: 'insensitive' } },
        { description: { contains: searchTerm, mode: 'insensitive' } },
        { tags: { some: { tag: { name: { contains: searchTerm, mode: 'insensitive' } } } } },
      ];
    }

    const take = limit + 1;
    const skip = page && page > 1 && !cursor ? (page - 1) * limit : undefined;

    const resources = await prisma.resource.findMany({
      where,
      take,
      skip,
      ...(cursor && {
        cursor: { id: cursor },
        skip: 1,
      }),
      orderBy: [
        { downloads: 'desc' },
        { rating: 'desc' },
        { createdAt: 'desc' },
      ],
      include: {
        author: {
          select: {
            id: true,
            displayName: true,
            role: true,
          },
        },
        tags: {
          include: {
            tag: true,
          },
        },
        _count: {
          select: {
            collections: true,
            reviews: true,
          },
        },
      },
    });

    const hasMore = resources.length > limit;
    const items = hasMore ? resources.slice(0, limit) : resources;
    const nextCursor = hasMore ? items[items.length - 1].id : null;

    const formattedItems = items.map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description,
      topic: r.topic,
      level: r.level,
      format: r.format,
      sourceType: r.sourceType,
      url: r.url,
      fileSize: r.fileSize,
      downloads: r.downloads,
      views: r.views,
      rating: r.rating,
      ratingCount: r.ratingCount,
      author: r.author.displayName,
      authorId: r.authorId,
      tags: r.tags.map((t) => t.tag.name),
      collectionsCount: r._count.collections,
      createdAt: r.createdAt.toISOString(),
    }));

    const result = {
      items: formattedItems,
      pagination: {
        hasMore,
        nextCursor,
        limit,
      },
    };

    if (isTrendingQuery) {
      try {
        await redis.setex(cacheKey, 600, JSON.stringify(result)); // 10 phút
      } catch {
        // ignore
      }
    }

    return result;
  }

  /**
   * Xem chi tiết tài liệu (Guest được xem; Tải file yêu cầu đăng nhập)
   */
  static async getResourceById(id: string, user?: { userId: string; role: Role }) {
    const resource = await prisma.resource.findUnique({
      where: { id },
      include: {
        author: {
          select: {
            id: true,
            displayName: true,
            role: true,
          },
        },
        tags: {
          include: {
            tag: true,
          },
        },
        reviews: {
          include: {
            user: {
              select: {
                id: true,
                displayName: true,
              },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 5,
        },
        _count: {
          select: {
            collections: true,
            reviews: true,
          },
        },
      },
    });

    if (!resource) {
      throw new ResourceServiceError('Không tìm thấy tài liệu', 404, 'RESOURCE_NOT_FOUND');
    }

    // Nếu chưa PUBLISHED, chỉ tác giả hoặc Moderator/Admin mới được xem
    if (resource.status !== 'PUBLISHED') {
      const isAuthor = user && user.userId === resource.authorId;
      const isStaff = user && (user.role === 'MODERATOR' || user.role === 'ADMIN');
      if (!isAuthor && !isStaff) {
        throw new ResourceServiceError('Tài liệu đang chờ kiểm duyệt', 403, 'RESOURCE_NOT_PUBLISHED');
      }
    }

    // Tăng lượt xem (không chặn luồng)
    prisma.resource.update({
      where: { id },
      data: { views: { increment: 1 } },
    }).catch(() => {});

    // Xử lý download presigned URL
    let downloadUrl: string | null = null;
    const requiresAuth = !user;

    if (resource.fileKey) {
      if (user) {
        downloadUrl = await createPresignedDownloadUrl({
          fileKey: resource.fileKey,
          fileName: resource.title,
          expiresInSeconds: 300,
        });
      }
    } else if (resource.url) {
      downloadUrl = resource.url;
    }

    let isBookmarked = false;
    if (user) {
      const bookmark = await prisma.collection.findUnique({
        where: {
          userId_resourceId: {
            userId: user.userId,
            resourceId: id,
          },
        },
      });
      isBookmarked = !!bookmark;
    }

    return {
      id: resource.id,
      title: resource.title,
      description: resource.description,
      topic: resource.topic,
      level: resource.level,
      format: resource.format,
      sourceType: resource.sourceType,
      url: resource.url,
      fileKey: resource.fileKey,
      fileSize: resource.fileSize,
      status: resource.status,
      rejectReason: resource.rejectReason,
      downloads: resource.downloads,
      views: resource.views,
      rating: resource.rating,
      ratingCount: resource.ratingCount,
      author: resource.author.displayName,
      authorId: resource.authorId,
      tags: resource.tags.map((t) => t.tag.name),
      collectionsCount: resource._count.collections,
      isBookmarked,
      requiresAuth,
      downloadUrl,
      reviews: resource.reviews.map((rev) => ({
        id: rev.id,
        user: rev.user.displayName,
        rating: rev.rating,
        comment: rev.comment,
        createdAt: rev.createdAt.toISOString(),
      })),
      createdAt: resource.createdAt.toISOString(),
    };
  }

  /**
   * Xin Presigned URL upload trực tiếp lên S3/MinIO
   */
  static async requestPresignedUpload(
    input: PresignUploadInput,
    userId: string
  ): Promise<PresignedUploadResult> {
    return createPresignedUploadUrl({
      fileName: input.fileName,
      fileType: input.fileType,
      fileSize: input.fileSize,
      topic: input.topic,
      userId,
    });
  }

  /**
   * Tạo tài liệu mới (chống trùng lặp bằng SHA-256 hash hoặc URL) -> trạng thái PENDING
   */
  static async createResource(input: CreateResourceInput, authorId: string) {
    // 1. Chống trùng lặp mã băm file SHA-256
    if (input.fileHash) {
      const existingHash = await prisma.resource.findFirst({
        where: {
          fileHash: input.fileHash,
          status: { not: 'REJECTED' },
        },
      });

      if (existingHash) {
        throw new ResourceServiceError(
          'Tài liệu này đã tồn tại trên hệ thống (trùng khớp mã băm SHA-256)',
          409,
          'DUPLICATE_RESOURCE_HASH',
          { existingResourceId: existingHash.id }
        );
      }
    }

    // 2. Chống trùng lặp URL ngoài
    if (input.url && input.url.trim()) {
      const existingUrl = await prisma.resource.findFirst({
        where: {
          url: input.url.trim(),
          status: { not: 'REJECTED' },
        },
      });

      if (existingUrl) {
        throw new ResourceServiceError(
          'Đường dẫn tài liệu này đã tồn tại trên hệ thống',
          409,
          'DUPLICATE_RESOURCE_URL',
          { existingResourceId: existingUrl.id }
        );
      }
    }

    // 3. Chuẩn bị tags
    const tagNames = Array.isArray(input.tags) ? input.tags : [input.tags];
    const uniqueTagNames = [...new Set(tagNames.map((t) => t.trim().toLowerCase()).filter(Boolean))];

    const tagRecords = await Promise.all(
      uniqueTagNames.map(async (name) => {
        const slug = name.replace(/\s+/g, '-').replace(/[^a-zA-Z0-9-]/g, '');
        return prisma.tag.upsert({
          where: { name },
          update: {},
          create: { name, slug: slug || name },
        });
      })
    );

    // 4. Tạo Resource với status PENDING
    const resource = await prisma.resource.create({
      data: {
        title: input.title,
        description: input.description,
        topic: input.topic,
        level: input.level,
        format: input.format,
        sourceType: input.sourceType,
        url: input.url || null,
        fileKey: input.fileKey || null,
        fileSize: input.fileSize || null,
        fileHash: input.fileHash || null,
        status: 'PENDING',
        authorId,
        tags: {
          create: tagRecords.map((t) => ({
            tagId: t.id,
          })),
        },
      },
      include: {
        tags: {
          include: { tag: true },
        },
      },
    });

    return {
      id: resource.id,
      title: resource.title,
      status: resource.status,
      topic: resource.topic,
      format: resource.format,
      tags: resource.tags.map((t) => t.tag.name),
      createdAt: resource.createdAt.toISOString(),
      message: 'Tài liệu đã được tạo thành công và đang chờ Moderator kiểm duyệt.',
    };
  }

  /**
   * Lưu / Hủy lưu tài liệu vào Bookmark Collection
   */
  static async toggleBookmark(resourceId: string, userId: string) {
    const resource = await prisma.resource.findUnique({
      where: { id: resourceId },
    });

    if (!resource || resource.status !== 'PUBLISHED') {
      throw new ResourceServiceError('Không tìm thấy tài liệu', 404, 'RESOURCE_NOT_FOUND');
    }

    const existing = await prisma.collection.findUnique({
      where: {
        userId_resourceId: {
          userId,
          resourceId,
        },
      },
    });

    if (existing) {
      await prisma.collection.delete({
        where: { id: existing.id },
      });
      return { bookmarked: false, message: 'Đã xóa khỏi bộ sưu tập' };
    }

    await prisma.collection.create({
      data: {
        userId,
        resourceId,
      },
    });

    return { bookmarked: true, message: 'Đã lưu tài liệu vào bộ sưu tập' };
  }

  /**
   * Đánh giá sao & Nhận xét tài liệu
   */
  static async createReview(
    resourceId: string,
    userId: string,
    input: CreateReviewInput
  ) {
    const resource = await prisma.resource.findUnique({
      where: { id: resourceId },
    });

    if (!resource || resource.status !== 'PUBLISHED') {
      throw new ResourceServiceError('Không tìm thấy tài liệu', 404, 'RESOURCE_NOT_FOUND');
    }

    const review = await prisma.resourceReview.upsert({
      where: {
        userId_resourceId: {
          userId,
          resourceId,
        },
      },
      update: {
        rating: input.rating,
        comment: input.comment || null,
      },
      create: {
        resourceId,
        userId,
        rating: input.rating,
        comment: input.comment || null,
      },
    });

    // Cập nhật điểm rating trung bình
    const aggregate = await prisma.resourceReview.aggregate({
      where: { resourceId },
      _avg: { rating: true },
      _count: { rating: true },
    });

    const newRating = Math.round((aggregate._avg.rating || 0) * 10) / 10;
    const newCount = aggregate._count.rating;

    await prisma.resource.update({
      where: { id: resourceId },
      data: {
        rating: newRating,
        ratingCount: newCount,
      },
    });

    return {
      reviewId: review.id,
      rating: review.rating,
      comment: review.comment,
      resourceRating: newRating,
      resourceRatingCount: newCount,
    };
  }

  /**
   * Báo cáo vi phạm tài liệu
   */
  static async createReport(
    resourceId: string,
    reporterId: string,
    input: ReportResourceInput
  ) {
    const resource = await prisma.resource.findUnique({
      where: { id: resourceId },
    });

    if (!resource) {
      throw new ResourceServiceError('Không tìm thấy tài liệu', 404, 'RESOURCE_NOT_FOUND');
    }

    const report = await prisma.report.create({
      data: {
        resourceId,
        reporterId,
        reason: input.reason,
        detail: input.detail,
        status: 'OPEN',
      },
    });

    return {
      reportId: report.id,
      status: report.status,
      message: 'Báo cáo vi phạm đã được ghi nhận. Moderator sẽ xử lý trong thời gian sớm nhất.',
    };
  }
}
