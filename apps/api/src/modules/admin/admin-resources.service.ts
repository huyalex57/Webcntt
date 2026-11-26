import { prisma } from '../../config/prisma.js';
import { redis } from '../../config/redis.js';
import { ResourceStatus } from '@prisma/client';
import { ResourceServiceError } from '../resources/resources.service.js';

export class AdminResourcesService {
  /**
   * Lấy hàng đợi tài liệu theo trạng thái (mặc định PENDING)
   */
  static async getQueue(status: ResourceStatus = 'PENDING', page = 1, limit = 20) {
    const skip = (page - 1) * limit;

    const [total, items] = await Promise.all([
      prisma.resource.count({ where: { status } }),
      prisma.resource.findMany({
        where: { status },
        skip,
        take: limit,
        orderBy: { createdAt: 'asc' }, // Xử lý tài liệu gửi sớm nhất trước
        include: {
          author: {
            select: {
              id: true,
              displayName: true,
              email: true,
              role: true,
            },
          },
          tags: {
            include: {
              tag: true,
            },
          },
        },
      }),
    ]);

    return {
      items: items.map((r) => ({
        id: r.id,
        title: r.title,
        description: r.description,
        topic: r.topic,
        level: r.level,
        format: r.format,
        sourceType: r.sourceType,
        url: r.url,
        fileKey: r.fileKey,
        fileSize: r.fileSize,
        fileHash: r.fileHash,
        status: r.status,
        rejectReason: r.rejectReason,
        author: r.author.displayName,
        authorEmail: r.author.email,
        authorId: r.authorId,
        tags: r.tags.map((t) => t.tag.name),
        createdAt: r.createdAt.toISOString(),
      })),
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Duyệt tài liệu -> Chuyển PUBLISHED và ghi AuditLog trong một transaction
   */
  static async approveResource(
    id: string,
    reviewerId: string,
    ipAddress?: string,
    userAgent?: string
  ) {
    const resource = await prisma.resource.findUnique({
      where: { id },
    });

    if (!resource) {
      throw new ResourceServiceError('Không tìm thấy tài liệu', 404, 'RESOURCE_NOT_FOUND');
    }

    if (resource.status === 'PUBLISHED') {
      throw new ResourceServiceError('Tài liệu này đã được duyệt trước đó', 400, 'ALREADY_PUBLISHED');
    }

    const [updatedResource] = await prisma.$transaction([
      prisma.resource.update({
        where: { id },
        data: {
          status: 'PUBLISHED',
          rejectReason: null,
        },
      }),
      prisma.auditLog.create({
        data: {
          action: 'RESOURCE_APPROVE',
          resource: 'Resource',
          resourceId: id,
          userId: reviewerId,
          metadata: {
            title: resource.title,
            previousStatus: resource.status,
            newStatus: 'PUBLISHED',
          },
          ipAddress: ipAddress || null,
          userAgent: userAgent || null,
        },
      }),
    ]);

    // Xoá cache thịnh hành trên Redis để cập nhật tài liệu mới duyệt
    try {
      const keys = await redis.keys('resources:popular:*');
      if (keys.length > 0) {
        await redis.del(...keys);
      }
    } catch {
      // ignore redis error
    }

    return {
      id: updatedResource.id,
      title: updatedResource.title,
      status: updatedResource.status,
      message: 'Tài liệu đã được duyệt thành công và hiển thị công khai.',
    };
  }

  /**
   * Từ chối tài liệu -> Chuyển REJECTED, ghi lý do và AuditLog trong transaction
   */
  static async rejectResource(
    id: string,
    reviewerId: string,
    reason: string,
    ipAddress?: string,
    userAgent?: string
  ) {
    const resource = await prisma.resource.findUnique({
      where: { id },
    });

    if (!resource) {
      throw new ResourceServiceError('Không tìm thấy tài liệu', 404, 'RESOURCE_NOT_FOUND');
    }

    const [updatedResource] = await prisma.$transaction([
      prisma.resource.update({
        where: { id },
        data: {
          status: 'REJECTED',
          rejectReason: reason,
        },
      }),
      prisma.auditLog.create({
        data: {
          action: 'RESOURCE_REJECT',
          resource: 'Resource',
          resourceId: id,
          userId: reviewerId,
          metadata: {
            title: resource.title,
            previousStatus: resource.status,
            newStatus: 'REJECTED',
            reason,
          },
          ipAddress: ipAddress || null,
          userAgent: userAgent || null,
        },
      }),
    ]);

    return {
      id: updatedResource.id,
      title: updatedResource.title,
      status: updatedResource.status,
      rejectReason: updatedResource.rejectReason,
      message: 'Tài liệu đã bị từ chối phê duyệt.',
    };
  }
}
