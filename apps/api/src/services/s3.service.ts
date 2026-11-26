import crypto from 'node:crypto';
import { s3Config, ALLOWED_MIME_TYPES, MAX_FILE_SIZE } from '../config/s3.js';

export interface PresignedUploadResult {
  uploadUrl: string;
  fileKey: string;
  expiresAt: string;
}

export function validateMimeType(mimeType: string): boolean {
  return (ALLOWED_MIME_TYPES as readonly string[]).includes(mimeType.toLowerCase());
}

export function validateFileSize(fileSize: number): boolean {
  return fileSize > 0 && fileSize <= MAX_FILE_SIZE;
}

export function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_');
}

export function generateFileKey(topic: string, fileName: string): string {
  const cleanName = sanitizeFileName(fileName);
  const timestamp = Date.now();
  const uuid = crypto.randomUUID().slice(0, 8);
  return `resources/${topic.toLowerCase()}/${timestamp}-${uuid}-${cleanName}`;
}

function getSignatureKey(key: string, dateStamp: string, regionName: string, serviceName: string) {
  const kDate = crypto.createHmac('sha256', 'AWS4' + key).update(dateStamp).digest();
  const kRegion = crypto.createHmac('sha256', kDate).update(regionName).digest();
  const kService = crypto.createHmac('sha256', kRegion).update(serviceName).digest();
  return crypto.createHmac('sha256', kService).update('aws4_request').digest();
}

/**
 * Sinh Presigned URL theo chuẩn AWS Signature Version 4
 */
export function generatePresignedUrl(params: {
  method: 'GET' | 'PUT';
  key: string;
  expiresInSeconds?: number;
  contentType?: string;
  responseDispositionFilename?: string;
}): string {
  const {
    method,
    key,
    expiresInSeconds = 900,
    contentType,
    responseDispositionFilename,
  } = params;

  const endpointUrl = new URL(s3Config.endpoint);
  const host = endpointUrl.host;
  const bucket = s3Config.bucket;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const credentialScope = `${dateStamp}/${s3Config.region}/s3/aws4_request`;

  const canonicalUri = `/${bucket}/${encodeURIComponent(key).replace(/%2F/g, '/')}`;

  const queryParams: Record<string, string> = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${s3Config.accessKeyId}/${credentialScope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(expiresInSeconds),
    'X-Amz-SignedHeaders': 'host',
  };

  if (contentType && method === 'PUT') {
    queryParams['Content-Type'] = contentType;
    queryParams['X-Amz-SignedHeaders'] = 'content-type;host';
  }

  if (responseDispositionFilename && method === 'GET') {
    queryParams['response-content-disposition'] = `attachment; filename="${encodeURIComponent(responseDispositionFilename)}"`;
  }

  // Canonical Query String (phải sắp xếp theo thứ tự bảng chữ cái)
  const sortedKeys = Object.keys(queryParams).sort();
  const canonicalQueryString = sortedKeys
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(queryParams[k])}`)
    .join('&');

  const signedHeaders = queryParams['X-Amz-SignedHeaders'];
  const canonicalHeaders =
    signedHeaders === 'content-type;host'
      ? `content-type:${contentType?.toLowerCase().trim()}\nhost:${host}\n`
      : `host:${host}\n`;

  const canonicalRequest = [
    method,
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    signedHeaders,
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    crypto.createHash('sha256').update(canonicalRequest).digest('hex'),
  ].join('\n');

  const signingKey = getSignatureKey(
    s3Config.secretAccessKey,
    dateStamp,
    s3Config.region,
    's3'
  );

  const signature = crypto
    .createHmac('sha256', signingKey)
    .update(stringToSign)
    .digest('hex');

  const finalUrl = new URL(
    `${s3Config.endpoint}${canonicalUri}?${canonicalQueryString}&X-Amz-Signature=${signature}`
  );

  return finalUrl.toString();
}

export async function createPresignedUploadUrl(params: {
  fileName: string;
  fileType: string;
  fileSize: number;
  userId: string;
  topic?: string;
}): Promise<PresignedUploadResult> {
  const { fileName, fileType, fileSize, topic = 'CTDL' } = params;

  if (!validateMimeType(fileType)) {
    throw new Error('Định dạng file không được hỗ trợ. Chỉ chấp nhận PDF, ZIP, DOCX.');
  }

  if (!validateFileSize(fileSize)) {
    throw new Error('Kích thước file không hợp lệ hoặc vượt quá giới hạn 50MB.');
  }

  const fileKey = generateFileKey(topic, fileName);
  const expiresInSeconds = 900; // 15 phút
  const expiresAt = new Date(Date.now() + expiresInSeconds * 1000).toISOString();

  const uploadUrl = generatePresignedUrl({
    method: 'PUT',
    key: fileKey,
    expiresInSeconds,
    contentType: fileType,
  });

  return {
    uploadUrl,
    fileKey,
    expiresAt,
  };
}

export async function createPresignedDownloadUrl(params: {
  fileKey: string;
  fileName: string;
  expiresInSeconds?: number;
}): Promise<string> {
  const { fileKey, fileName, expiresInSeconds = 300 } = params;

  return generatePresignedUrl({
    method: 'GET',
    key: fileKey,
    expiresInSeconds,
    responseDispositionFilename: fileName,
  });
}
