export class ApiError extends Error {
  status: number;
  code?: string;
  data?: unknown;

  constructor(message: string, status: number, code?: string, data?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

// Legacy localStorage key is wiped cleanly if present; sessions now rely on HttpOnly cookies
try {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem('messmate_auth_token');
  }
} catch {
  // ignore storage cleanup errors
}

let inMemoryAuthToken: string | null = null;
let inMemoryActiveMessId: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export function setActiveMessId(messId: string | null): void {
  inMemoryActiveMessId = messId && messId.trim() ? messId.trim() : null;
}

export function getActiveMessId(): string | null {
  return inMemoryActiveMessId;
}

export const DEFAULT_API_BASE_URL = 'https://annix.onrender.com';

export function getApiBaseUrl(): string {
  const configured =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL
      ? String(import.meta.env.VITE_API_BASE_URL).trim()
      : '';
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined') {
    const protocol = window.location.protocol;
    if (protocol === 'http:' || protocol === 'https:') {
      return '';
    }
  }
  return DEFAULT_API_BASE_URL.replace(/\/+$/, '');
}

export function resolveApiUrl(path: string): string {
  if (!path) return '';
  if (/^(https?:|data:|blob:)/i.test(path)) return path;
  const base = getApiBaseUrl();
  if (!base) return path;
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

export async function logoutSession(): Promise<void> {
  inMemoryAuthToken = null;
  inMemoryActiveMessId = null;
  try {
    await fetch(resolveApiUrl('/api/auth/logout'), {
      method: 'POST',
      credentials: 'include',
      headers: {
        'X-Requested-With': 'MessMate-Client',
      },
    });
  } catch {
    // ignore network errors during sign-out
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  const method = (options.method || 'GET').toUpperCase();
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    headers.set('X-Requested-With', 'MessMate-Client');
  }
  if (inMemoryAuthToken) {
    headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
  }
  if (inMemoryActiveMessId && !headers.has('X-Mess-Id')) {
    headers.set('X-Mess-Id', inMemoryActiveMessId);
  }

  const targetUrl = resolveApiUrl(path);
  const response = await fetch(targetUrl, {
    ...options,
    credentials: 'include',
    headers,
  });

  const contentType = response.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const payload = isJson
    ? await response.json().catch(() => ({}))
    : await response.text().catch(() => '');

  if (!response.ok) {
    const errObj = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
    const message =
      typeof errObj.error === 'string'
        ? errObj.error
        : `Request failed with status ${response.status}`;
    const code = typeof errObj.code === 'string' ? errObj.code : undefined;
    throw new ApiError(message, response.status, code, payload);
  }

  if (path.startsWith('/api/') && !isJson) {
    throw new ApiError('Unexpected non-JSON response from Annix server.', response.status || 502);
  }

  return payload as T;
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Math.round(amount || 0));
}

export function formatShortDate(dateStr: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3) return dateStr;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}
