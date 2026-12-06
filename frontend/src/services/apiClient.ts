const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, '') || '';

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(message: string, status: number, code = 'API_ERROR', details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function isAiConfigError(message: string): boolean {
  return /not configured|GEMINI_API_KEY|GEMINI_MODEL|OPENAI_API_KEY|authentication failed|error 404|was not found/i.test(
    message,
  );
}

const TOKEN_STORAGE_KEY = 'medilens_access_token';
const REFRESH_STORAGE_KEY = 'medilens_refresh_token';

export function getStoredToken(): string | null {
  return sessionStorage.getItem(TOKEN_STORAGE_KEY) || localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function getStoredRefreshToken(): string | null {
  return sessionStorage.getItem(REFRESH_STORAGE_KEY) || localStorage.getItem(REFRESH_STORAGE_KEY);
}

export function setStoredTokens(accessToken: string, refreshToken?: string | null): void {
  localStorage.setItem(TOKEN_STORAGE_KEY, accessToken);
  if (refreshToken) {
    localStorage.setItem(REFRESH_STORAGE_KEY, refreshToken);
  }
}

export function clearStoredTokens(): void {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(REFRESH_STORAGE_KEY);
  sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  sessionStorage.removeItem(REFRESH_STORAGE_KEY);
}

export function buildApiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${normalized}`;
}

export function buildWsUrl(path: string): string {
  const httpUrl = buildApiUrl(path);
  if (httpUrl.startsWith('https://')) {
    return `wss://${httpUrl.slice('https://'.length)}`;
  }
  if (httpUrl.startsWith('http://')) {
    return `ws://${httpUrl.slice('http://'.length)}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}${httpUrl}`;
}

let refreshInFlight: Promise<string | null> | null = null;

async function attemptTokenRefresh(): Promise<string | null> {
  const refreshToken = getStoredRefreshToken();
  if (!refreshToken) return null;

  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const res = await fetch(buildApiUrl('/api/auth/refresh'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refresh_token: refreshToken }),
        });
        if (!res.ok) {
          clearStoredTokens();
          return null;
        }
        const data = await res.json();
        if (data?.access_token) {
          setStoredTokens(data.access_token, data.refresh_token || refreshToken);
          return data.access_token as string;
        }
        clearStoredTokens();
        return null;
      } catch {
        return null;
      } finally {
        refreshInFlight = null;
      }
    })();
  }

  return refreshInFlight;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError(
        'The server took too long to respond. If the backend was waking up from sleep, please retry in a few seconds.',
        408,
        'REQUEST_TIMEOUT',
      );
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  _retried = false,
): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});

  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const isUpload = options.body instanceof FormData;
  const isLongOp =
    path.includes('/explain') ||
    path.includes('/chat/') ||
    path.includes('/compare');
  const timeoutMs = isUpload ? 150000 : isLongOp ? 65000 : 30000;

  const response = await fetchWithTimeout(
    buildApiUrl(path),
    { ...options, headers },
    timeoutMs,
  );

  if (
    response.status === 401 &&
    !_retried &&
    !path.startsWith('/api/auth/') &&
    getStoredRefreshToken()
  ) {
    const newAccessToken = await attemptTokenRefresh();
    if (newAccessToken) {
      const retryHeaders = new Headers(options.headers || {});
      if (!(options.body instanceof FormData) && !retryHeaders.has('Content-Type')) {
        retryHeaders.set('Content-Type', 'application/json');
      }
      retryHeaders.set('Authorization', `Bearer ${newAccessToken}`);
      return apiRequest<T>(path, { ...options, headers: retryHeaders }, true);
    }
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const payload = isJson
    ? await response.json().catch(() => null)
    : await response.text().catch(() => '');

  if (!response.ok) {
    const message =
      (payload &&
        typeof payload === 'object' &&
        ('detail' in payload
          ? String(payload.detail)
          : 'message' in payload
          ? String(payload.message)
          : null)) ||
      (typeof payload === 'string' && payload) ||
      `Request failed with status ${response.status}`;
    const code =
      payload && typeof payload === 'object' && 'error_code' in payload
        ? String(payload.error_code)
        : `HTTP_${response.status}`;
    throw new ApiError(message, response.status, code, payload);
  }

  return payload as T;
}

export async function apiDownloadBlob(path: string, _retried = false): Promise<Blob> {
  const token = getStoredToken();
  const headers = new Headers();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const response = await fetchWithTimeout(buildApiUrl(path), { headers }, 45000);
  if (response.status === 401 && !_retried && getStoredRefreshToken()) {
    const newAccessToken = await attemptTokenRefresh();
    if (newAccessToken) {
      return apiDownloadBlob(path, true);
    }
  }
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new ApiError(text || `Download failed (${response.status})`, response.status);
  }
  return response.blob();
}
