import {
  S3Client,
  HeadBucketCommand,
  HeadObjectCommand,
  CreateBucketCommand,
  PutBucketCorsCommand,
  PutObjectCommand,
  GetObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import crypto from 'crypto';
import {
  ALLOWED_RESOURCE_MIME_TYPES,
  MAX_RESOURCE_FILE_SIZE_BYTES,
} from '@devstudy/shared';
import { env } from './env.js';
import { logger } from './logger.js';

export const s3Client = new S3Client({
  endpoint: env.S3_ENDPOINT,
  region: env.S3_REGION,
  credentials: {
    accessKeyId: env.S3_ACCESS_KEY,
    secretAccessKey: env.S3_SECRET_KEY,
  },
  forcePathStyle: true,
  // Disable automatic CRC32 checksum injection on presigned PUT URLs (AWS SDK v3 >= 3.729)
  // so browser XMLHttpRequest uploads to S3/MinIO/CloudServer do not fail with 400 BadDigest.
  requestChecksumCalculation: 'WHEN_REQUIRED',
  responseChecksumValidation: 'WHEN_REQUIRED',
});

let bucketInitialized = false;
let bucketInitPromise: Promise<void> | null = null;

export async function ensureBucketExists(): Promise<void> {
  if (bucketInitialized) return;
  if (bucketInitPromise) return bucketInitPromise;

  bucketInitPromise = (async () => {
    let bucketReady = false;

    try {
      await s3Client.send(new HeadBucketCommand({ Bucket: env.S3_BUCKET }));
      bucketReady = true;
    } catch {
      try {
        await s3Client.send(new CreateBucketCommand({ Bucket: env.S3_BUCKET }));
        logger.info(`Created S3 bucket: ${env.S3_BUCKET}`);
        bucketReady = true;
      } catch (createErr: any) {
        if (
          createErr?.name === 'BucketAlreadyOwnedByYou' ||
          createErr?.name === 'BucketAlreadyExists'
        ) {
          bucketReady = true;
        } else {
          logger.warn({ err: createErr }, 'Could not auto-create S3 bucket (will retry on next request)');
        }
      }
    }

    if (!bucketReady) {
      return;
    }

    const allowedOrigins = Array.from(
      new Set(
        env.NODE_ENV === 'production'
          ? [env.CLIENT_URL]
          : [env.CLIENT_URL, 'http://localhost:5173', 'http://localhost:3000']
      )
    );

    try {
      await s3Client.send(
        new PutBucketCorsCommand({
          Bucket: env.S3_BUCKET,
          CORSConfiguration: {
            CORSRules: [
              {
                AllowedHeaders: ['*'],
                AllowedMethods: ['GET', 'PUT', 'HEAD'],
                AllowedOrigins: allowedOrigins,
                ExposeHeaders: ['ETag'],
                MaxAgeSeconds: 3600,
              },
            ],
          },
        })
      );
    } catch (corsErr) {
      logger.debug({ err: corsErr }, 'S3 PutBucketCors skipped or unsupported');
    }

    bucketInitialized = true;
  })().finally(() => {
    bucketInitPromise = null;
  });

  return bucketInitPromise;
}

function sanitizeFileName(fileName: string): string {
  const base = fileName.split(/[\\/]/).pop() || 'file';
  return base
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 120);
}

export interface PresignUploadInput {
  fileName: string;
  contentType: string;
  fileSize: number;
  userId: string;
}

export async function createPresignedUploadUrl(input: PresignUploadInput) {
  if (!ALLOWED_RESOURCE_MIME_TYPES.includes(input.contentType as any)) {
    throw {
      status: 400,
      code: 'INVALID_MIME_TYPE',
      message: 'Định dạng file không được hỗ trợ. Chỉ chấp nhận PDF, DOCX, ZIP.',
    };
  }

  if (input.fileSize <= 0 || input.fileSize > MAX_RESOURCE_FILE_SIZE_BYTES) {
    throw {
      status: 400,
      code: 'FILE_TOO_LARGE',
      message: 'Kích thước file vượt quá giới hạn tối đa 50MB.',
    };
  }

  await ensureBucketExists();

  const safeName = sanitizeFileName(input.fileName);
  const uniquePrefix = crypto.randomBytes(6).toString('hex');
  const fileKey = `resources/${input.userId}/${Date.now()}-${uniquePrefix}-${safeName}`;
  const expiresIn = 900; // 15 minutes

  const command = new PutObjectCommand({
    Bucket: env.S3_BUCKET,
    Key: fileKey,
    ContentType: input.contentType,
    ContentLength: input.fileSize,
  });

  const uploadUrl = await getSignedUrl(s3Client, command, { expiresIn });

  return {
    uploadUrl,
    fileKey,
    bucket: env.S3_BUCKET,
    expiresIn,
  };
}

export interface VerifyUploadedObjectOptions {
  expectedPrefix?: string;
  allowedMimeTypes?: readonly string[];
  maxSizeBytes?: number;
}

export interface UploadedObjectMetadata {
  fileKey: string;
  contentLength: number;
  contentType: string;
  eTag: string | null;
  lastModified: Date | null;
}

/**
 * Verifies via S3 HeadObjectCommand that a client-provided `fileKey` actually exists
 * in the bucket, belongs to the expected key prefix, and satisfies MIME/size limits.
 */
export async function verifyUploadedObject(
  fileKey: string,
  options: VerifyUploadedObjectOptions = {}
): Promise<UploadedObjectMetadata> {
  const trimmedKey = fileKey?.trim();
  if (
    !trimmedKey ||
    trimmedKey.startsWith('/') ||
    trimmedKey.includes('..') ||
    trimmedKey.includes('\\')
  ) {
    throw {
      status: 400,
      code: 'INVALID_FILE_KEY',
      message: 'Đường dẫn tệp tải lên (fileKey) không hợp lệ.',
    };
  }

  if (options.expectedPrefix && !trimmedKey.startsWith(options.expectedPrefix)) {
    throw {
      status: 403,
      code: 'FORBIDDEN_FILE_KEY',
      message: 'Bạn không có quyền sử dụng tệp tải lên này.',
    };
  }

  let head;
  try {
    head = await s3Client.send(
      new HeadObjectCommand({
        Bucket: env.S3_BUCKET,
        Key: trimmedKey,
      })
    );
  } catch (err: any) {
    const httpStatus = err?.$metadata?.httpStatusCode;
    if (err?.name === 'NotFound' || err?.name === 'NoSuchKey' || httpStatus === 404) {
      throw {
        status: 400,
        code: 'UPLOADED_FILE_NOT_FOUND',
        message: 'Tệp tin chưa được tải lên kho lưu trữ S3 hoặc đã hết hạn.',
      };
    }

    logger.error({ err, fileKey: trimmedKey }, 'Failed to verify uploaded S3 object');
    throw {
      status: 503,
      code: 'STORAGE_UNAVAILABLE',
      message: 'Không thể kết nối kho lưu trữ S3 để kiểm chứng tệp tải lên.',
    };
  }

  const contentLength = head.ContentLength ?? 0;
  const contentType = (head.ContentType || 'application/octet-stream')
    .split(';')[0]
    .trim()
    .toLowerCase();

  if (contentLength <= 0) {
    throw {
      status: 400,
      code: 'EMPTY_UPLOADED_FILE',
      message: 'Tệp tin tải lên bị rỗng (0 byte).',
    };
  }

  const maxBytes = options.maxSizeBytes ?? MAX_RESOURCE_FILE_SIZE_BYTES;
  if (contentLength > maxBytes) {
    throw {
      status: 400,
      code: 'FILE_TOO_LARGE',
      message: `Kích thước tệp thực tế vượt quá giới hạn tối đa (${Math.round(
        maxBytes / (1024 * 1024)
      )}MB).`,
    };
  }

  if (options.allowedMimeTypes && options.allowedMimeTypes.length > 0) {
    const normalizedAllowed = options.allowedMimeTypes.map((m) => m.toLowerCase());
    if (!normalizedAllowed.includes(contentType)) {
      throw {
        status: 400,
        code: 'INVALID_MIME_TYPE',
        message: `Định dạng tệp thực tế (${contentType}) không nằm trong danh sách cho phép.`,
      };
    }
  }

  return {
    fileKey: trimmedKey,
    contentLength,
    contentType,
    eTag: head.ETag ?? null,
    lastModified: head.LastModified ?? null,
  };
}

export const ALLOWED_COURSE_ASSET_MIME_TYPES = [
  'video/mp4',
  'video/webm',
  'application/pdf',
  'application/zip',
  'application/x-zip-compressed',
] as const;
export const MAX_COURSE_ASSET_SIZE_BYTES = 500 * 1024 * 1024; // 500 MB

export async function createPresignedCourseAssetUploadUrl(input: {
  fileName: string;
  contentType: string;
  fileSize: number;
  courseId: string;
  userId: string;
}) {
  if (!ALLOWED_COURSE_ASSET_MIME_TYPES.includes(input.contentType as any)) {
    throw {
      status: 400,
      code: 'INVALID_MIME_TYPE',
      message: 'Định dạng không được hỗ trợ. Chỉ chấp nhận MP4, WEBM, PDF hoặc ZIP.',
    };
  }

  if (input.fileSize <= 0 || input.fileSize > MAX_COURSE_ASSET_SIZE_BYTES) {
    throw {
      status: 400,
      code: 'FILE_TOO_LARGE',
      message: 'Dung lượng video/tài liệu bài giảng tối đa là 500MB.',
    };
  }

  await ensureBucketExists();

  const safeName = sanitizeFileName(input.fileName);
  const uniquePrefix = crypto.randomBytes(6).toString('hex');
  const fileKey = `courses/${input.courseId}/${input.userId}/${Date.now()}-${uniquePrefix}-${safeName}`;
  const expiresIn = 900; // 15 minutes

  const command = new PutObjectCommand({
    Bucket: env.S3_BUCKET,
    Key: fileKey,
    ContentType: input.contentType,
    ContentLength: input.fileSize,
  });

  const uploadUrl = await getSignedUrl(s3Client, command, { expiresIn });

  return {
    uploadUrl,
    fileKey,
    bucket: env.S3_BUCKET,
    expiresIn,
  };
}

export async function createPresignedDownloadUrl(
  fileKey: string,
  downloadFileName?: string,
  expiresIn = 300
) {
  await ensureBucketExists();

  const command = new GetObjectCommand({
    Bucket: env.S3_BUCKET,
    Key: fileKey,
    ...(downloadFileName
      ? {
          ResponseContentDisposition: `attachment; filename="${sanitizeFileName(downloadFileName)}"`,
        }
      : {}),
  });

  const downloadUrl = await getSignedUrl(s3Client, command, { expiresIn });

  return {
    downloadUrl,
    expiresIn,
  };
}
