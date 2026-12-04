import { Request, Response } from 'express';
import { AdminUsersQuerySchema, AuditLogQuerySchema } from '@devstudy/shared';
import * as adminService from './admin.service.js';
import { sendError, sendSuccess } from '../../utils/response.js';

function handleErr(res: Response, err: any, fallbackMessage: string) {
  if (err && typeof err.status === 'number') {
    return sendError(res, err.message, err.status, err.code, err.details);
  }
  console.error(fallbackMessage, err);
  return sendError(res, fallbackMessage, 500, 'INTERNAL_ERROR');
}

export async function listUsersHandler(req: Request, res: Response) {
  const parsed = AdminUsersQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return sendError(
      res,
      'Tham số truy vấn người dùng không hợp lệ',
      400,
      'VALIDATION_ERROR',
      parsed.error.flatten()
    );
  }

  try {
    const result = await adminService.listUsers(parsed.data);
    return sendSuccess(res, result.items, 200, result.meta);
  } catch (err) {
    return handleErr(res, err, 'Lỗi tải danh sách người dùng');
  }
}

export async function changeUserRoleHandler(req: Request, res: Response) {
  try {
    const updated = await adminService.changeUserRole(
      String(req.params.id),
      req.user!.userId,
      req.body,
      {
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      }
    );
    return sendSuccess(res, updated);
  } catch (err) {
    return handleErr(res, err, 'Lỗi cập nhật vai trò người dùng');
  }
}

export async function changeUserStatusHandler(req: Request, res: Response) {
  try {
    const updated = await adminService.changeUserStatus(
      String(req.params.id),
      req.user!.userId,
      req.body,
      {
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      }
    );
    return sendSuccess(res, updated);
  } catch (err) {
    return handleErr(res, err, 'Lỗi cập nhật trạng thái tài khoản');
  }
}

export async function changeUserPlanHandler(req: Request, res: Response) {
  try {
    const updated = await adminService.changeUserPlan(
      String(req.params.id),
      req.user!.userId,
      req.body,
      {
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      }
    );
    return sendSuccess(res, updated);
  } catch (err) {
    return handleErr(res, err, 'Lỗi cập nhật gói dịch vụ người dùng');
  }
}

export async function listAuditLogsHandler(req: Request, res: Response) {
  const parsed = AuditLogQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return sendError(
      res,
      'Tham số truy vấn nhật ký hệ thống không hợp lệ',
      400,
      'VALIDATION_ERROR',
      parsed.error.flatten()
    );
  }

  try {
    const result = await adminService.listAuditLogs(parsed.data);
    return sendSuccess(res, result.items, 200, result.meta);
  } catch (err) {
    return handleErr(res, err, 'Lỗi tải nhật ký hệ thống');
  }
}
