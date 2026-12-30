# 🍋 Lemon

自托管在自有 VPS 上的类 flomo 闪念卡片笔记（全栈 TypeScript：`Node.js + Hono + SQLite` · `React` · `Expo Android` · `Docker + Caddy`）。

## 项目结构

```text
lemon/
├── packages/
│   └── shared/       # 共享类型、Zod Schema、多级 #标签 解析与建树工具
└── apps/
    ├── server/       # Hono + SQLite (WAL + FTS5 trigram) + Drizzle ORM 后端服务
    ├── web/          # React + Vite 网页端（阶段 2）
    └── mobile/       # Expo Android App（阶段 4）
```

## 快速开发（阶段 1：后端 API）

```bash
cp .env.example .env
pnpm install
pnpm build
pnpm test
pnpm dev:server
```
