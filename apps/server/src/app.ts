import fs from 'node:fs';
import path from 'node:path';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { loadConfig, type ServerConfig } from './config.js';
import { createDatabase, type DatabaseContext } from './db/client.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { createAttachmentRoutes } from './routes/attachments.js';
import { createAuthRoutes } from './routes/auth.js';
import { createMemoRoutes } from './routes/memos.js';
import { createReviewRoutes } from './routes/review.js';
import { createStatsRoutes } from './routes/stats.js';
import { createTagRoutes } from './routes/tags.js';
import { ensureAdminUser } from './services/bootstrap.js';

export interface LemonAppInstance {
  app: Hono;
  config: ServerConfig;
  dbCtx: DatabaseContext;
  close: () => void;
}

const STATIC_MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
};

export function createApp(overrides: Partial<ServerConfig> = {}): LemonAppInstance {
  const config = loadConfig(overrides);
  const dbCtx = createDatabase(config.dbPath);
  ensureAdminUser(dbCtx, config);

  const app = new Hono();

  app.use(
    '/api/*',
    cors({
      origin: (origin) => {
        if (config.corsOrigin === '*') return origin || '*';
        const allowed = config.corsOrigin.split(',').map((s) => s.trim());
        return origin && allowed.includes(origin) ? origin : allowed[0];
      },
      credentials: true,
      allowHeaders: ['Content-Type', 'Authorization'],
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    }),
  );

  // Public health check
  app.get('/api/v1/health', (c) =>
    c.json({
      status: 'ok',
      service: 'lemon-server',
      ftsTrigram: dbCtx.ftsTrigramEnabled,
      timestamp: Date.now(),
    }),
  );

  // Auth routes (login/refresh/logout are public; me/password apply requireAuth internally)
  app.route('/api/v1/auth', createAuthRoutes(dbCtx, config));

  // Protected API routes
  const requireAuth = createAuthMiddleware(config.jwtSecret);
  app.use('/api/v1/memos/*', requireAuth);
  app.use('/api/v1/memos', requireAuth);
  app.use('/api/v1/tags/*', requireAuth);
  app.use('/api/v1/tags', requireAuth);
  app.use('/api/v1/attachments/*', requireAuth);
  app.use('/api/v1/attachments', requireAuth);
  app.use('/api/v1/stats/*', requireAuth);
  app.use('/api/v1/review/*', requireAuth);

  app.route('/api/v1/memos', createMemoRoutes(dbCtx));
  app.route('/api/v1/tags', createTagRoutes(dbCtx));
  app.route('/api/v1/attachments', createAttachmentRoutes(dbCtx, config));
  app.route('/api/v1/stats', createStatsRoutes(dbCtx));
  app.route('/api/v1/review', createReviewRoutes(dbCtx));

  // Optional static SPA hosting for single-container production deployment
  if (config.webDistDir && fs.existsSync(config.webDistDir)) {
    const webRoot = path.resolve(config.webDistDir);
    app.get('*', (c) => {
      if (c.req.path.startsWith('/api/')) {
        return c.json({ error: 'NotFound', message: 'API route not found' }, 404);
      }
      const reqPath = c.req.path === '/' ? 'index.html' : c.req.path.replace(/^\/+/, '');
      let filePath = path.resolve(webRoot, reqPath);
      if (!filePath.startsWith(webRoot) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(webRoot, 'index.html');
      }
      const ext = path.extname(filePath).toLowerCase();
      const body = fs.readFileSync(filePath);
      return new Response(body, {
        status: 200,
        headers: {
          'Content-Type': STATIC_MIME[ext] || 'application/octet-stream',
          'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
        },
      });
    });
  }

  app.onError((err, c) => {
    console.error('[lemon-server error]', err);
    return c.json({ error: 'InternalServerError', message: '服务器内部错误' }, 500);
  });

  return {
    app,
    config,
    dbCtx,
    close: () => dbCtx.close(),
  };
}
