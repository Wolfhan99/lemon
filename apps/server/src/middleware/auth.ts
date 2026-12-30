import type { Context, MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import { verifyAccessToken, type AccessTokenPayload } from '../lib/crypto.js';

export const ACCESS_COOKIE_NAME = 'lemon_access';
export const REFRESH_COOKIE_NAME = 'lemon_refresh';

export interface AuthVariables {
  user: AccessTokenPayload;
}

export function extractBearerOrCookieToken(c: Context): string | null {
  const authHeader = c.req.header('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const cookieToken = getCookie(c, ACCESS_COOKIE_NAME);
  if (cookieToken) return cookieToken;
  return null;
}

export function createAuthMiddleware(jwtSecret: string): MiddlewareHandler {
  return async (c, next) => {
    const token = extractBearerOrCookieToken(c);
    if (!token) {
      return c.json({ error: 'Unauthorized', message: '请先登录' }, 401);
    }
    const payload = await verifyAccessToken(token, jwtSecret);
    if (!payload) {
      return c.json({ error: 'Unauthorized', message: '登录状态已过期，请重新登录' }, 401);
    }
    c.set('user', payload);
    await next();
  };
}
