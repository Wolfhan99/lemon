import fs from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { ulid } from 'ulidx';
import type { ServerConfig } from '../config.js';
import type { DatabaseContext } from '../db/client.js';
import { attachments } from '../db/schema.js';

const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
};

export function createAttachmentRoutes(dbCtx: DatabaseContext, config: ServerConfig) {
  const router = new Hono();
  const resolvedUploadRoot = path.resolve(config.uploadDir);
  fs.mkdirSync(resolvedUploadRoot, { recursive: true });

  router.post('/', async (c) => {
    const body = await c.req.parseBody();
    const file = body.file;
    if (!(file instanceof File)) {
      return c.json({ error: 'ValidationError', message: '请上传图片文件 (field: file)' }, 400);
    }

    const ext = ALLOWED_MIME_EXT[file.type];
    if (!ext) {
      return c.json(
        { error: 'UnsupportedMediaType', message: '仅支持 JPG / PNG / WebP / GIF / AVIF 图片' },
        415,
      );
    }

    if (file.size === 0 || file.size > config.maxUploadBytes) {
      return c.json(
        {
          error: 'PayloadTooLarge',
          message: `图片大小需在 1B 到 ${Math.round(config.maxUploadBytes / 1024 / 1024)}MB 之间`,
        },
        413,
      );
    }

    const now = Date.now();
    const dt = new Date(now);
    const subdir = path.join(
      String(dt.getUTCFullYear()),
      String(dt.getUTCMonth() + 1).padStart(2, '0'),
    );
    const id = ulid();
    const relPath = path.join(subdir, `${id}.${ext}`);
    const absPath = path.join(resolvedUploadRoot, relPath);

    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    const bytes = Buffer.from(await file.arrayBuffer());
    fs.writeFileSync(absPath, bytes);

    dbCtx.db
      .insert(attachments)
      .values({
        id,
        memoId: null,
        filename: file.name || `${id}.${ext}`,
        storagePath: relPath.replace(/\\/g, '/'),
        mimeType: file.type,
        size: bytes.length,
        width: null,
        height: null,
        createdAt: now,
      })
      .run();

    return c.json(
      {
        attachment: {
          id,
          memoId: null,
          filename: file.name || `${id}.${ext}`,
          mimeType: file.type,
          size: bytes.length,
          width: null,
          height: null,
          url: `/api/v1/attachments/${id}/file`,
          createdAt: now,
        },
      },
      201,
    );
  });

  router.get('/:id/file', (c) => {
    const id = c.req.param('id');
    const row = dbCtx.db.select().from(attachments).where(eq(attachments.id, id)).get();
    if (!row) {
      return c.json({ error: 'NotFound', message: '附件不存在' }, 404);
    }

    const absPath = path.resolve(resolvedUploadRoot, row.storagePath);
    if (!absPath.startsWith(resolvedUploadRoot + path.sep) || !fs.existsSync(absPath)) {
      return c.json({ error: 'NotFound', message: '附件文件缺失' }, 404);
    }

    const data = fs.readFileSync(absPath);
    return new Response(data, {
      status: 200,
      headers: {
        'Content-Type': row.mimeType,
        'Content-Length': String(data.length),
        'Cache-Control': 'private, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  });

  router.delete('/:id', (c) => {
    const id = c.req.param('id');
    const row = dbCtx.db.select().from(attachments).where(eq(attachments.id, id)).get();
    if (!row) {
      return c.json({ error: 'NotFound', message: '附件不存在' }, 404);
    }

    dbCtx.db.delete(attachments).where(eq(attachments.id, id)).run();
    const absPath = path.resolve(resolvedUploadRoot, row.storagePath);
    if (absPath.startsWith(resolvedUploadRoot + path.sep) && fs.existsSync(absPath)) {
      try {
        fs.unlinkSync(absPath);
      } catch {
        // Ignore filesystem unlink race
      }
    }
    return c.json({ ok: true });
  });

  return router;
}
