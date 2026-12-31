import { changePasswordSchema, loginSchema, refreshSchema } from '@lemon/shared';
import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { ulid } from 'ulidx';
import type { ServerConfig } from '../config.js';
import type { DatabaseContext } from '../db/client.js';
import { sessions, users } from '../db/schema.js';
import {
  generateOpaqueToken,
  hashPassword,
  sha256Hex,
  signAccessToken,
  verifyAccessToken,
  verifyPassword,
} from '../lib/crypto.js';
import {
  ACCESS_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  createAuthMiddleware,
  extractBearerOrCookieToken,
  type AuthVariables,
} from '../middleware/auth.js';

const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const ACCESS_TTL_SECONDS = 2 * 60 * 60; // 2 hours
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_ATTEMPTS = 15;

export function createAuthRoutes(dbCtx: DatabaseContext, config: ServerConfig) {
  const router = new Hono<{ Variables: AuthVariables }>();
  const failedAttempts = new Map<string, { count: number; resetAt: number }>();

  function getClientKey(c: { req: { header: (name: string) => string | undefined } }): string {
    return (
      c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ||
      c.req.header('x-real-ip') ||
      'local'
    );
  }

  function isRateLimited(ip: string): boolean {
    const entry = failedAttempts.get(ip);
    if (!entry) return false;
    if (Date.now() > entry.resetAt) {
      failedAttempts.delete(ip);
      return false;
    }
    return entry.count >= RATE_MAX_ATTEMPTS;
  }

  function recordFailure(ip: string): void {
    const now = Date.now();
    const entry = failedAttempts.get(ip);
    if (!entry || now > entry.resetAt) {
      failedAttempts.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    } else {
      entry.count += 1;
    }
  }

  function setAuthCookies(
    c: Parameters<typeof setCookie>[0],
    accessToken: string,
    refreshToken: string,
  ): void {
    const baseOpts = {
      httpOnly: true,
      secure: config.cookieSecure,
      sameSite: 'Lax' as const,
      path: '/',
    };
    setCookie(c, ACCESS_COOKIE_NAME, accessToken, { ...baseOpts, maxAge: ACCESS_TTL_SECONDS });
    setCookie(c, REFRESH_COOKIE_NAME, refreshToken, {
      ...baseOpts,
      maxAge: Math.floor(REFRESH_TTL_MS / 1000),
    });
  }

  router.post('/login', async (c) => {
    const ip = getClientKey(c);
    if (isRateLimited(ip)) {
      return c.json({ error: 'TooManyRequests', message: '登录尝试过于频繁，请 15 分钟后再试' }, 429);
    }

    const body = await c.req.json().catch(() => null);
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'ValidationError', details: parsed.error.flatten() }, 400);
    }

    const { username, password, mode, deviceName } = parsed.data;
    const user = dbCtx.db.select().from(users).where(eq(users.username, username)).get();

    if (!user || !verifyPassword(password, user.passwordHash)) {
      recordFailure(ip);
      return c.json({ error: 'InvalidCredentials', message: '用户名或密码错误' }, 401);
    }

    failedAttempts.delete(ip);

    const accessToken = await signAccessToken(
      { sub: user.id, username: user.username },
      config.jwtSecret,
    );
    const refreshToken = generateOpaqueToken();
    const now = Date.now();

    dbCtx.db
      .insert(sessions)
      .values({
        id: ulid(),
        userId: user.id,
        refreshTokenHash: sha256Hex(refreshToken),
        deviceName: deviceName || null,
        expiresAt: now + REFRESH_TTL_MS,
        createdAt: now,
      })
      .run();

    const userDto = {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      createdAt: user.createdAt,
    };

    if (mode === 'cookie') {
      setAuthCookies(c, accessToken, refreshToken);
      return c.json({ user: userDto });
    }

    return c.json({
      user: userDto,
      accessToken,
      refreshToken,
      expiresIn: ACCESS_TTL_SECONDS,
    });
  });

  router.post('/refresh', async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const parsed = refreshSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'ValidationError', details: parsed.error.flatten() }, 400);
    }

    const rawRefresh = parsed.data.refreshToken || getCookie(c, REFRESH_COOKIE_NAME);
    if (!rawRefresh) {
      return c.json({ error: 'Unauthorized', message: '缺少刷新令牌' }, 401);
    }

    const tokenHash = sha256Hex(rawRefresh);
    const session = dbCtx.db
      .select()
      .from(sessions)
      .where(eq(sessions.refreshTokenHash, tokenHash))
      .get();

    if (!session || session.expiresAt < Date.now()) {
      if (session) {
        dbCtx.db.delete(sessions).where(eq(sessions.id, session.id)).run();
      }
      return c.json({ error: 'Unauthorized', message: '会话已失效，请重新登录' }, 401);
    }

    const user = dbCtx.db.select().from(users).where(eq(users.id, session.userId)).get();
    if (!user) {
      return c.json({ error: 'Unauthorized', message: '用户不存在' }, 401);
    }

    // Rotate refresh token
    const nextRefresh = generateOpaqueToken();
    const now = Date.now();
    dbCtx.db
      .update(sessions)
      .set({
        refreshTokenHash: sha256Hex(nextRefresh),
        expiresAt: now + REFRESH_TTL_MS,
      })
      .where(eq(sessions.id, session.id))
      .run();

    const accessToken = await signAccessToken(
      { sub: user.id, username: user.username },
      config.jwtSecret,
    );

    if (parsed.data.mode === 'cookie') {
      setAuthCookies(c, accessToken, nextRefresh);
      return c.json({ ok: true });
    }

    return c.json({
      accessToken,
      refreshToken: nextRefresh,
      expiresIn: ACCESS_TTL_SECONDS,
    });
  });

  function clearAuthCookies(c: Parameters<typeof deleteCookie>[0]): void {
    const opts = {
      httpOnly: true,
      secure: config.cookieSecure,
      sameSite: 'Lax' as const,
      path: '/',
    };
    deleteCookie(c, ACCESS_COOKIE_NAME, opts);
    deleteCookie(c, REFRESH_COOKIE_NAME, opts);
  }

  router.post('/logout', async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const rawRefresh =
      (typeof body?.refreshToken === 'string' && body.refreshToken) ||
      getCookie(c, REFRESH_COOKIE_NAME);

    if (rawRefresh) {
      dbCtx.db
        .delete(sessions)
        .where(eq(sessions.refreshTokenHash, sha256Hex(rawRefresh)))
        .run();
    }

    clearAuthCookies(c);
    return c.json({ ok: true });
  });

  router.get('/session', async (c) => {
    const token = extractBearerOrCookieToken(c);
    if (token) {
      const payload = await verifyAccessToken(token, config.jwtSecret);
      if (payload) {
        const user = dbCtx.db.select().from(users).where(eq(users.id, payload.sub)).get();
        if (user) {
          return c.json({
            authenticated: true,
            user: {
              id: user.id,
              username: user.username,
              displayName: user.displayName,
              createdAt: user.createdAt,
            },
          });
        }
      }
    }

    const rawRefresh = getCookie(c, REFRESH_COOKIE_NAME);
    let canRefresh = false;
    if (rawRefresh) {
      const session = dbCtx.db
        .select()
        .from(sessions)
        .where(eq(sessions.refreshTokenHash, sha256Hex(rawRefresh)))
        .get();
      if (session && session.expiresAt >= Date.now()) {
        const user = dbCtx.db.select().from(users).where(eq(users.id, session.userId)).get();
        canRefresh = Boolean(user);
      }
      if (!canRefresh) {
        clearAuthCookies(c);
      }
    }

    return c.json({
      authenticated: false,
      user: null,
      canRefresh,
    });
  });

  const requireAuth = createAuthMiddleware(config.jwtSecret);

  router.get('/me', requireAuth, (c) => {
    const payload = c.get('user');
    const user = dbCtx.db.select().from(users).where(eq(users.id, payload.sub)).get();
    if (!user) {
      return c.json({ error: 'NotFound', message: '用户不存在' }, 404);
    }
    return c.json({
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
        createdAt: user.createdAt,
      },
    });
  });

  router.put('/password', requireAuth, async (c) => {
    const payload = c.get('user');
    const body = await c.req.json().catch(() => null);
    const parsed = changePasswordSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'ValidationError', details: parsed.error.flatten() }, 400);
    }

    const user = dbCtx.db.select().from(users).where(eq(users.id, payload.sub)).get();
    if (!user || !verifyPassword(parsed.data.currentPassword, user.passwordHash)) {
      return c.json({ error: 'InvalidCredentials', message: '当前密码不正确' }, 400);
    }

    const now = Date.now();
    dbCtx.sqlite.transaction(() => {
      dbCtx.db
        .update(users)
        .set({ passwordHash: hashPassword(parsed.data.newPassword), updatedAt: now })
        .where(eq(users.id, user.id))
        .run();
      dbCtx.db.delete(sessions).where(eq(sessions.userId, user.id)).run();
    })();

    return c.json({ ok: true });
  });

  return router;
}
