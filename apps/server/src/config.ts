import path from 'node:path';

export interface ServerConfig {
  nodeEnv: string;
  port: number;
  host: string;
  dbPath: string;
  uploadDir: string;
  maxUploadBytes: number;
  adminUsername: string;
  adminPassword: string;
  adminDisplayName: string;
  jwtSecret: string;
  cookieSecure: boolean;
  corsOrigin: string;
  webDistDir: string | null;
}

export function loadConfig(overrides: Partial<ServerConfig> = {}): ServerConfig {
  const dataDir = process.env.DATA_DIR || path.resolve(process.cwd(), 'data');
  const maxUploadMb = Number(process.env.MAX_UPLOAD_MB || '10');

  return {
    nodeEnv: process.env.NODE_ENV || 'development',
    port: Number(process.env.PORT || '3000'),
    host: process.env.HOST || '0.0.0.0',
    dbPath: process.env.DB_PATH || path.join(dataDir, 'db', 'lemon.db'),
    uploadDir: process.env.UPLOAD_DIR || path.join(dataDir, 'uploads'),
    maxUploadBytes: Math.max(1, maxUploadMb) * 1024 * 1024,
    adminUsername: process.env.ADMIN_USERNAME || 'admin',
    adminPassword: process.env.ADMIN_PASSWORD || 'lemon123456',
    adminDisplayName: process.env.ADMIN_DISPLAY_NAME || 'Lemon',
    jwtSecret: process.env.JWT_SECRET || 'dev-only-insecure-secret-change-in-production',
    cookieSecure: process.env.COOKIE_SECURE === 'true',
    corsOrigin: process.env.CORS_ORIGIN || '*',
    webDistDir: process.env.WEB_DIST_DIR || null,
    ...overrides,
  };
}
