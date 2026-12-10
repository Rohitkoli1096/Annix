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

export const DEFAULT_API_BASE_URL = 'https://annix-1.onrender.com';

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

  const configuredBase =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL
      ? String(import.meta.env.VITE_API_BASE_URL).trim()
      : '';
  const targetUrl = resolveApiUrl(path);
  const isRelativeApiCall = !configuredBase && path.startsWith('/api/') && targetUrl.startsWith('/');
  const canFallbackToDefaultOrigin =
    isRelativeApiCall &&
    typeof window !== 'undefined' &&
    window.location.origin !== DEFAULT_API_BASE_URL;

  const executeFetch = async (url: string): Promise<Response> => {
    try {
      return await fetch(url, {
        ...options,
        credentials: 'include',
        headers,
      });
    } catch (err) {
      if (method === 'GET' || method === 'HEAD') {
        await new Promise((resolve) => setTimeout(resolve, 750));
        return await fetch(url, {
          ...options,
          credentials: 'include',
          headers,
        });
      }
      throw err;
    }
  };

  let response: Response;
  try {
    response = await executeFetch(targetUrl);
  } catch (err) {
    if (canFallbackToDefaultOrigin) {
      try {
        response = await executeFetch(`${DEFAULT_API_BASE_URL}${path}`);
      } catch {
        throw new ApiError(
          'Unable to reach the Annix server right now. Please check your connection and try again.',
          0,
          'NETWORK_ERROR'
        );
      }
    } else {
      throw new ApiError(
        err instanceof Error && err.message && !/failed to fetch/i.test(err.message)
          ? err.message
          : 'Unable to reach the Annix server right now. Please check your connection and try again.',
        0,
        'NETWORK_ERROR'
      );
    }
  }

  let contentType = response.headers.get('content-type') || '';
  let isJson = contentType.includes('application/json');

  // If a static host or Vercel proxy returns non-JSON 404/405/502/504 for /api/*, retry directly against DEFAULT_API_BASE_URL
  if (
    canFallbackToDefaultOrigin &&
    !isJson &&
    (response.status === 404 || response.status === 405 || response.status === 502 || response.status === 504)
  ) {
    try {
      response = await executeFetch(`${DEFAULT_API_BASE_URL}${path}`);
      contentType = response.headers.get('content-type') || '';
      isJson = contentType.includes('application/json');
    } catch {
      throw new ApiError(
        'Unable to reach the Annix server right now. Please check your connection and try again.',
        0,
        'NETWORK_ERROR'
      );
    }
  }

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
  const raw = String(dateStr).trim();
  const datePartMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const dt = datePartMatch
    ? new Date(Date.UTC(Number(datePartMatch[1]), Number(datePartMatch[2]) - 1, Number(datePartMatch[3])))
    : new Date(raw);
  if (Number.isNaN(dt.getTime())) return raw;
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}
