/**
 * API client. Authentication is an httpOnly session cookie set by the server -
 * no token is ever stored in JavaScript-accessible storage. Unsafe requests
 * carry the CSRF token from the `csrftoken` cookie in the X-CSRFToken header.
 */
import { isOutage, serverStatus } from './server';

export class ApiError extends Error {
  status: number;
  data: any;
  /** Field-level validation messages, e.g. { email: 'Already exists.' } */
  fields: Record<string, string>;

  constructor(status: number, data: any) {
    super(ApiError.describe(status, data));
    this.status = status;
    this.data = data;
    this.fields = {};
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      for (const [k, v] of Object.entries(data)) {
        if (k !== 'detail') this.fields[k] = flatten(v);
      }
    }
  }

  static describe(status: number, data: any): string {
    if (data && typeof data === 'object') {
      if (typeof data.detail === 'string') return data.detail;
      const first = Object.entries(data)[0];
      if (first) return `${label(first[0])}: ${flatten(first[1])}`;
    }
    if (status === 0) return 'Cannot reach the server. Check your connection and try again.';
    if (status === 429) return 'Too many requests. Please wait a moment and try again.';
    if (status >= 500) return 'The server ran into a problem. Please try again.';
    return `Request failed (${status}).`;
  }
}

function flatten(v: unknown): string {
  if (Array.isArray(v)) return v.map(flatten).join(' ');
  if (v && typeof v === 'object') return Object.values(v).map(flatten).join(' ');
  return String(v);
}

function label(key: string) {
  if (key === 'non_field_errors') return 'Error';
  const s = key.replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function cookie(name: string): string | null {
  const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return m ? decodeURIComponent(m[1]) : null;
}

async function csrfToken(): Promise<string> {
  let token = cookie('csrftoken');
  if (!token) {
    await fetch('/api/auth/csrf/', { credentials: 'same-origin' });
    token = cookie('csrftoken');
  }
  return token || '';
}

type Params = Record<string, string | number | boolean | null | undefined>;

export function withParams(url: string, params?: Params) {
  if (!params) return url;
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') q.set(k, String(v));
  }
  const s = q.toString();
  return s ? `${url}?${s}` : url;
}

async function request<T>(method: string, url: string, body?: unknown, params?: Params): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  let payload: BodyInit | undefined;
  if (body instanceof FormData) {
    payload = body;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  if (method !== 'GET') headers['X-CSRFToken'] = await csrfToken();

  let res: Response;
  try {
    res = await fetch(withParams(url, params), { method, headers, body: payload, credentials: 'same-origin' });
  } catch {
    serverStatus.reportUnreachable();        // the waiting page takes over until the server answers
    throw new ApiError(0, null);
  }
  const isJson = !!res.headers.get('content-type')?.includes('application/json');
  if (isOutage(res.status, isJson)) {
    serverStatus.reportUnreachable();
    throw new ApiError(0, null);
  }
  serverStatus.reportReachable();
  if (res.status === 204) return undefined as T;
  const data = isJson ? await res.json().catch(() => null) : null;
  if (!res.ok) {
    // Session expired or signed out in another tab: let the auth layer react.
    if (res.status === 403 && typeof data?.detail === 'string' && /credentials were not provided/i.test(data.detail)) {
      window.dispatchEvent(new Event('javaarena:unauthenticated'));
      throw new ApiError(401, { detail: 'Your session has expired. Please sign in again.' });
    }
    throw new ApiError(res.status, data);
  }
  return data as T;
}

export const api = {
  get: <T = any>(url: string, params?: Params) => request<T>('GET', url, undefined, params),
  post: <T = any>(url: string, body?: unknown) => request<T>('POST', url, body ?? {}),
  put: <T = any>(url: string, body?: unknown) => request<T>('PUT', url, body ?? {}),
  patch: <T = any>(url: string, body?: unknown) => request<T>('PATCH', url, body ?? {}),
  delete: <T = any>(url: string, params?: Params) => request<T>('DELETE', url, undefined, params),
};

/** Download a server-generated file (e.g. an .xlsx report) using the session cookie. */
export async function download(url: string, filename: string) {
  const res = await fetch(url, { credentials: 'same-origin' });
  if (!res.ok) throw new ApiError(res.status, null);
  const blob = await res.blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return 'Something went wrong.';
}
