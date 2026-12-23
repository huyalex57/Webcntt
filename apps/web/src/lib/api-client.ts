import type { ApiResponseMeta } from '@devstudy/shared';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1';

/**
 * In Vite dev mode, rewrites local S3/MinIO presigned URLs (`http://localhost:9000/...`
 * or `http://127.0.0.1:9000/...`) to same-origin `/s3/...` so Vite's dev proxy forwards
 * them with `Host: localhost:9000` (preserving AWS SigV4 signatures) while avoiding
 * browser CORS preflight and ngrok HTTPS mixed-content blocks.
 */
export function resolveStorageUrl(rawUrl: string): string {
  if (!import.meta.env.DEV || !rawUrl) return rawUrl;
  try {
    const parsed = new URL(rawUrl);
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') &&
      parsed.port === '9000'
    ) {
      return `/s3${parsed.pathname}${parsed.search}`;
    }
  } catch {
    // Keep original URL if not a valid absolute URL
  }
  return rawUrl;
}

// Token in-memory
let inMemoryAccessToken: string | null = null;
let refreshPromise: Promise<{ accessToken: string; user?: any }> | null = null;

type AccountLockedListener = (message: string) => void;
const accountLockedListeners = new Set<AccountLockedListener>();

export function onAccountLocked(listener: AccountLockedListener): () => void {
  accountLockedListeners.add(listener);
  return () => {
    accountLockedListeners.delete(listener);
  };
}

function notifyAccountLocked(message: string) {
  for (const listener of accountLockedListeners) {
    listener(message);
  }
}

export function setAccessToken(token: string | null) {
  inMemoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function refreshSession<TUser = any>(): Promise<{ accessToken: string; user: TUser }> {
  if (refreshPromise) {
    return refreshPromise as Promise<{ accessToken: string; user: TUser }>;
  }

  refreshPromise = (async () => {
    let refreshRes: Response;
    try {
      refreshRes = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
      });
    } catch {
      throw {
        message: 'Không thể kết nối đến máy chủ API',
        status: 0,
        code: 'NETWORK_ERROR',
      };
    }

    let refreshJson: any = null;
    try {
      refreshJson = await refreshRes.json();
    } catch {
      refreshJson = null;
    }

    if (!refreshRes.ok || !refreshJson?.data?.accessToken) {
      setAccessToken(null);
      const errObj = refreshJson?.error || {
        message: 'Refresh failed',
        status: refreshRes.status,
      };
      if (errObj?.code === 'ACCOUNT_LOCKED') {
        notifyAccountLocked(errObj.message || 'Tài khoản đã bị khoá.');
      }
      throw errObj;
    }

    const newToken = refreshJson.data.accessToken as string;
    setAccessToken(newToken);
    return refreshJson.data as { accessToken: string; user: TUser };
  })().finally(() => {
    refreshPromise = null;
  });

  return refreshPromise as Promise<{ accessToken: string; user: TUser }>;
}

async function executeRequest<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<{ data: T; meta?: ApiResponseMeta }> {
  const url = endpoint.startsWith('http')
    ? endpoint
    : `${API_BASE}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;

  const isAuthEndpoint =
    endpoint.includes('/auth/refresh') ||
    endpoint.includes('/auth/login') ||
    endpoint.includes('/auth/register');

  // Chờ phiên refresh đang chạy nền (tránh gọi /auth/refresh trùng lặp gây Token Reuse Detection)
  let waitedRefreshFailed = false;
  if (!inMemoryAccessToken && refreshPromise && !isAuthEndpoint) {
    try {
      await refreshPromise;
    } catch {
      waitedRefreshFailed = true;
    }
  }

  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  if (inMemoryAccessToken) {
    headers.set('Authorization', `Bearer ${inMemoryAccessToken}`);
  }

  const config: RequestInit = {
    ...options,
    headers,
    credentials: 'include', // Mang cookie refreshToken
  };

  let response: Response;
  try {
    response = await fetch(url, config);
  } catch {
    throw {
      message: 'Không thể kết nối đến máy chủ API',
      status: 0,
      code: 'NETWORK_ERROR',
    };
  }

  // Xử lý 401: Thử refresh token (gộp chung một promise để tránh xoay vòng trùng)
  if (
    response.status === 401 &&
    !waitedRefreshFailed &&
    !endpoint.includes('/auth/refresh') &&
    !endpoint.includes('/auth/login')
  ) {
    try {
      const { accessToken: newToken } = await refreshSession();

      headers.set('Authorization', `Bearer ${newToken}`);
      const retryResponse = await fetch(url, { ...config, headers });
      let retryJson: any = null;
      try {
        retryJson = await retryResponse.json();
      } catch {
        retryJson = null;
      }

      if (!retryResponse.ok) {
        const retryErr = retryJson?.error || {
          message: `Yêu cầu thất bại với mã lỗi HTTP ${retryResponse.status}`,
          status: retryResponse.status,
        };
        if (retryErr?.code === 'ACCOUNT_LOCKED' && !endpoint.includes('/auth/login')) {
          notifyAccountLocked(retryErr.message || 'Tài khoản đã bị khoá.');
        }
        throw retryErr;
      }

      return {
        data: (retryJson?.data !== undefined ? retryJson.data : retryJson) as T,
        meta: retryJson?.meta,
      };
    } catch (refreshErr) {
      setAccessToken(null);
      throw refreshErr;
    }
  }

  let json: any;
  try {
    json = await response.json();
  } catch {
    json = null;
  }

  if (!response.ok) {
    const errObj = json?.error || {
      message: `Yêu cầu thất bại với mã lỗi HTTP ${response.status}`,
      status: response.status,
    };
    if (errObj?.code === 'ACCOUNT_LOCKED' && !endpoint.includes('/auth/login')) {
      notifyAccountLocked(errObj.message || 'Tài khoản đã bị khoá.');
    }
    throw errObj;
  }

  return {
    data: (json?.data !== undefined ? json.data : json) as T,
    meta: json?.meta,
  };
}

export async function apiClient<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const result = await executeRequest<T>(endpoint, options);
  return result.data;
}

export async function apiClientWithMeta<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<{ data: T; meta?: ApiResponseMeta }> {
  return executeRequest<T>(endpoint, options);
}
