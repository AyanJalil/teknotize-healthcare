import axios, { AxiosError, AxiosRequestConfig } from 'axios';

export const api: string =
  import.meta.env.VITE_API_URL ?? 'http://localhost:5000/api/';

// Until the backend is built the whole app runs against an in-browser mock
// API (src/services/mock) seeded with synthetic data. Set VITE_USE_MOCK=false
// in .env.local once the Node backend is up — no page code changes.
export const USE_MOCK: boolean = import.meta.env.VITE_USE_MOCK !== 'false';

// Demo helpers (demo sign-in buttons, "reset demo data"). Always on with the
// mock API; against a real backend only when VITE_DEMO=true (a demo server
// seeded with synthetic data and DEMO_MODE=true).
export const DEMO: boolean = USE_MOCK || import.meta.env.VITE_DEMO === 'true';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// Staff and patients sign in separately, so each has its own stored session.
export const STAFF_SESSION_KEY = 'auth-storage';
export const PORTAL_SESSION_KEY = 'portal-auth-storage';

export const fetchToken = (portal = false): string | null => {
  const stored = localStorage.getItem(portal ? PORTAL_SESSION_KEY : STAFF_SESSION_KEY);
  return stored ? JSON.parse(stored)?.state?.token ?? null : null;
};

const clearSession = (portal = false) => {
  localStorage.removeItem(portal ? PORTAL_SESSION_KEY : STAFF_SESSION_KEY);
  const home = portal ? '/portal/login' : '/auth/signin';
  const authArea = portal ? ['/portal/login', '/portal/register', '/portal/forgot-password'] : ['/auth'];
  if (!authArea.some((p) => window.location.pathname.startsWith(p))) {
    window.location.href = home;
  }
};

/** Raw HTTP call (same shape as the HVAC frontend's request helper). */
export const request = (
  url: string,
  method: string,
  data?: unknown,
  auth = true,
  extraConfig: AxiosRequestConfig = {},
  portal = false,
) => {
  const config: AxiosRequestConfig = {
    method,
    url: api + url,
    headers: { 'content-type': 'application/json' },
    ...extraConfig,
  };
  if (auth) {
    config.headers!['x-auth-token'] = fetchToken(portal) ?? '';
  }
  if (method === 'get') config.params = data;
  else config.data = data ?? {};
  return axios(config);
};

type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';

interface CallConfig {
  url: string;
  method: Method;
  data?: unknown;
  auth?: boolean;
  /** Patient-portal call: uses the patient's session, not the staff one. */
  portal?: boolean;
}

/**
 * Every service function goes through here. In mock mode `mock` runs the same
 * business rules the backend will (validation, permissions, transactions);
 * otherwise the request goes to the real API. Either way failures surface as
 * an ApiError with a user-readable message.
 */
export async function apiCall<T>(
  cfg: CallConfig,
  mock: () => T | Promise<T>,
): Promise<T> {
  if (USE_MOCK) {
    await new Promise((r) => setTimeout(r, 120 + Math.random() * 180));
    try {
      return await mock();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401 && (cfg.auth ?? true)) clearSession(cfg.portal);
      throw e;
    }
  }
  try {
    const res = await request(cfg.url, cfg.method, cfg.data, cfg.auth ?? true, {}, cfg.portal);
    return res.data as T;
  } catch (e) {
    const err = e as AxiosError<{ message?: string }>;
    const status = err.response?.status ?? 0;
    if (status === 401 && (cfg.auth ?? true)) clearSession(cfg.portal);
    throw new ApiError(
      status,
      err.response?.data?.message ?? err.message ?? 'Request failed',
    );
  }
}
