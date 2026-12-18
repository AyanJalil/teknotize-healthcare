import type { User } from '../types';
import { ApiError, apiCall } from './config';
import { audit, clone, commit, currentUser, db, nowIso } from './mock/db';

export interface LoginResponse {
  user: User;
  token: string;
}

// Mock login throttle: 5 failures per email locks it for a minute (SRS §10:
// rate-limit login; generic error messages).
const failures: Record<string, { count: number; until: number }> = {};

export const login = (email: string, password: string) =>
  apiCall<LoginResponse>(
    { url: 'auth/login', method: 'post', data: { email, password }, auth: false },
    () => {
      const key = email.trim().toLowerCase();
      const f = failures[key];
      if (f && f.until > Date.now()) {
        throw new ApiError(429, 'Too many attempts. Please wait a minute and try again.');
      }
      const d = db();
      const user = d.users.find((u) => u.email.toLowerCase() === key);
      if (!user || d.passwords[user.id] !== password || user.status !== 'active') {
        const cur = failures[key] ?? { count: 0, until: 0 };
        cur.count += 1;
        if (cur.count >= 5) {
          cur.until = Date.now() + 60_000;
          cur.count = 0;
        }
        failures[key] = cur;
        throw new ApiError(401, 'Invalid email or password.');
      }
      delete failures[key];
      user.lastLoginAt = nowIso();
      const token = `mock.${user.id}`;
      // audit() resolves the actor from the stored token, which is not saved yet
      d.audit.unshift({ id: Math.random().toString(36).slice(2), at: nowIso(), actorId: user.id, actorName: user.name, action: 'login', entity: 'session' });
      commit();
      return { user: clone(user), token };
    },
  );

export const logoutApi = () =>
  apiCall<{ ok: true }>({ url: 'auth/logout', method: 'post' }, () => {
    try {
      audit('logout', 'session');
      commit();
    } catch {
      /* already expired */
    }
    return { ok: true };
  });

export const getMe = () =>
  apiCall<User>({ url: 'auth/me', method: 'get' }, () => clone(currentUser()));

// Always the same answer whether or not the email exists (no account enumeration).
export const forgotPassword = (email: string) =>
  apiCall<{ message: string }>(
    { url: 'auth/forgot-password', method: 'post', data: { email }, auth: false },
    () => ({ message: 'If an account exists for this email, a reset link has been sent.' }),
  );

export const resetPassword = (token: string, password: string) =>
  apiCall<{ message: string }>(
    { url: 'auth/reset-password', method: 'post', data: { token, password }, auth: false },
    () => {
      if (!token) throw new ApiError(400, 'This reset link is invalid or has expired.');
      if (password.length < 8) throw new ApiError(422, 'Password must be at least 8 characters.');
      return { message: 'Password updated. You can sign in now.' };
    },
  );

export const changePassword = (current: string, next: string) =>
  apiCall<{ message: string }>(
    { url: 'auth/change-password', method: 'post', data: { current, next } },
    () => {
      const user = currentUser();
      const d = db();
      if (d.passwords[user.id] !== current) throw new ApiError(422, 'Current password is incorrect.');
      if (next.length < 8) throw new ApiError(422, 'New password must be at least 8 characters.');
      d.passwords[user.id] = next;
      audit('change_password', 'user', user.id);
      commit();
      return { message: 'Password changed.' };
    },
  );
