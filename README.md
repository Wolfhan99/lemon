# 🍋 Lemon

自托管在自有 VPS 上的类 flomo 闪念卡片笔记（全栈 TypeScript Monorepo：**Node.js + Hono + SQLite** · **React Web** · **Expo Android** · **Docker + Caddy 自动 HTTPS**）。

## 核心功能（v1 已完成）

- **记录**：flomo 风格常驻输入框（「现在的想法是...」）、本地草稿防丢失、轻量格式化（加粗 / 下划线 / 荧光高亮 / 列表）、禅定模式、图片点击/粘贴/拖拽/拍照上传、**批注**与 **`@` 双向引用**。
- **整理**：`#多级/标签` 自动解析与嵌套标签树、置顶标签、标签重命名（同步重写卡片与搜索索引）、顶部实时搜索 + **`⌘K` 高级组合搜索**（SQLite FTS5 `trigram` + 1–2 字中文 `LIKE` 降级）、筛选（有图片 / 有引用 / 已置顶 / 无标签 / **去年今日**）、回收站（软删 / 恢复 / 清空）。
- **回顾**：侧栏 12×7 按周列排热力图（点击绿格按日筛选）、月度记录统计弹窗、**每日回顾**（单卡沉浸翻页、键盘 `←/→`、规则配置、进度持久化）、**随机漫步**（本地图谱关联游走 + 灵感大跨越 + **漫步结束明信片**）。
- **双端与外观**：Web 端 + Expo Android App，均支持浅色 / 深色模式即时切换。

---

## 目录结构

```text
lemon/
├── packages/
│   └── shared/              # 共享 DTO 类型、Zod Schema、#多级标签解析与建树工具
├── apps/
│   ├── server/              # Hono + Drizzle ORM + SQLite (WAL + FTS5) + 图片本地存储
│   ├── web/                 # React 19 + Vite 6 + Tailwind v4（像素级 flomo 2.0 界面）
│   └── mobile/              # Expo SDK 53 + React Native Android App（支持 EAS 打包 APK）
├── docker/
│   ├── Dockerfile           # 多阶段构建：单容器托管 API + Web 静态产物
│   └── Caddyfile            # 自动申请/续签 Let's Encrypt HTTPS 证书
├── scripts/
│   ├── backup.sh            # SQLite 在线热备份 + 图片打包轮转脚本
│   └── restore.sh           # 一键恢复脚本
├── docker-compose.yml       # VPS 一键编排（app + caddy）
└── .env.example             # 环境变量模板
```

---

## 1. VPS 一键部署（Docker Compose + Caddy 自动 HTTPS）

前置条件：准备一台 Linux VPS，安装 Docker 与 Docker Compose，将你的域名（如 `lemon.yourdomain.com`）DNS `A` 记录解析到 VPS 公网 IP，放行 `80` 和 `443` 端口。

```bash
# 1. 进入项目目录并配置环境变量
cp .env.example .env

# 生成 64 位随机 JWT_SECRET
openssl rand -hex 32
```

编辑 `.env`（至少修改 `DOMAIN`、`CADDY_EMAIL`、`ADMIN_PASSWORD`、`JWT_SECRET`）：

```env
DOMAIN=lemon.yourdomain.com
CADDY_EMAIL=you@example.com
ADMIN_USERNAME=admin
ADMIN_PASSWORD=your-strong-password
JWT_SECRET=<粘贴上面生成的 64 位随机串>
COOKIE_SECURE=true
```

启动服务：

```bash
docker compose up -d --build
```

等待约 15–30 秒，Caddy 自动签发 SSL 证书后即可访问 `https://lemon.yourdomain.com`。所有数据库与图片持久化在宿主机 `./data/` 目录。

### 定时备份与恢复

```bash
# 手动执行一次安全热备份（默认保留最近 14 份）
./scripts/backup.sh ./data ./backups 14

# 加入 crontab 每天凌晨 03:30 自动备份
# 30 3 * * * /path/to/lemon/scripts/backup.sh /path/to/lemon/data /path/to/lemon/backups 14

# 恢复备份
docker compose down
./scripts/restore.sh ./backups/lemon-backup-YYYYMMDD-HHMMSS.tar.gz ./data
docker compose up -d
```

---

## 2. 本地开发运行

```bash
cp .env.example .env
# 本地开发可将 .env 中的 COOKIE_SECURE 设为 false
pnpm install
pnpm build
pnpm test

# 终端 1：启动后端（默认 http://localhost:3000）
pnpm dev:server

# 终端 2：启动 Web 端（默认 http://localhost:5173，已代理 /api 到 3000）
pnpm dev:web

# 终端 3（可选）：启动 Expo 移动端（手机安装 Expo Go 扫码即用）
pnpm dev:mobile
```

---

## 3. Android App 打包安装（APK）

`apps/mobile` 已内置 [eas.json](apps/mobile/eas.json)（配置 `buildType: "apk"`）与 Monorepo Metro 配置：

### 方式 A：Expo EAS 云端一键出 APK（最省心，无需本地安装 Android Studio）

```bash
npm install -g eas-cli
eas login
cd apps/mobile
eas build --platform android --profile preview
```

构建完成后直接扫码下载 `.apk` 安装到 Android 手机，首次打开输入你的 VPS 域名（`https://lemon.yourdomain.com`）与账号密码即可同步使用。

### 方式 B：局域网内即时体验（Expo Go）

```bash
pnpm dev:mobile
```

用手机上的 **Expo Go** 扫码即可运行并连接你的 VPS。
