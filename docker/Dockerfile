# Stage 1: Build shared, server, and web
FROM node:22-bookworm-slim AS builder

RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

RUN corepack enable && corepack prepare pnpm@12.21.0 --activate

WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/tsconfig.json ./packages/shared/
COPY apps/server/package.json apps/server/tsconfig.json ./apps/server/
COPY apps/web/package.json apps/web/tsconfig.json apps/web/vite.config.ts apps/web/index.html ./apps/web/

RUN pnpm install --frozen-lockfile --filter @lemon/shared --filter @lemon/server --filter @lemon/web

COPY packages/shared/src ./packages/shared/src
COPY apps/server/src ./apps/server/src
COPY apps/web/src ./apps/web/src

RUN pnpm --filter @lemon/shared build \
 && pnpm --filter @lemon/server build \
 && pnpm --filter @lemon/web build

# Prune devDependencies for minimal runtime image
RUN pnpm --filter @lemon/server --prod deploy /prod/server

# Stage 2: Minimal production runtime
FROM node:22-bookworm-slim AS runner

RUN apt-get update && apt-get install -y --no-install-recommends \
    sqlite3 ca-certificates curl \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    DATA_DIR=/data \
    DB_PATH=/data/db/lemon.db \
    UPLOAD_DIR=/data/uploads \
    WEB_DIST_DIR=/app/web-dist

COPY --from=builder /prod/server ./
COPY --from=builder /app/apps/web/dist ./web-dist

RUN mkdir -p /data/db /data/uploads && chown -R node:node /app /data

USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -fsS http://127.0.0.1:3000/api/v1/health || exit 1

CMD ["node", "dist/index.js"]
