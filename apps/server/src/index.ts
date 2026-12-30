import fs from 'node:fs';
import path from 'node:path';
import { serve } from '@hono/node-server';
import { createApp } from './app.js';

// Load .env from workspace root or server dir when present (Node 22 built-in)
const envCandidates = [
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), '../../.env'),
];
for (const envPath of envCandidates) {
  if (fs.existsSync(envPath)) {
    process.loadEnvFile(envPath);
    break;
  }
}

const instance = createApp();

serve(
  {
    fetch: instance.app.fetch,
    hostname: instance.config.host,
    port: instance.config.port,
  },
  (info) => {
    console.log(
      `🍋 Lemon server listening on http://${info.address}:${info.port} (FTS5 trigram: ${instance.dbCtx.ftsTrigramEnabled})`,
    );
  },
);

function shutdown() {
  instance.close();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
