import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  username: text('username').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  displayName: text('display_name').notNull(),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    refreshTokenHash: text('refresh_token_hash').notNull().unique(),
    deviceName: text('device_name'),
    expiresAt: integer('expires_at').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [index('idx_sessions_user_id').on(table.userId)],
);

export const memos = sqliteTable(
  'memos',
  {
    id: text('id').primaryKey(),
    content: text('content').notNull(),
    isPinned: integer('is_pinned', { mode: 'boolean' }).notNull().default(false),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    deletedAt: integer('deleted_at'),
  },
  (table) => [
    index('idx_memos_created_at').on(table.createdAt),
    index('idx_memos_deleted_at').on(table.deletedAt),
  ],
);

export const tags = sqliteTable('tags', {
  id: text('id').primaryKey(),
  name: text('name').notNull().unique(),
  isPinned: integer('is_pinned', { mode: 'boolean' }).notNull().default(false),
  createdAt: integer('created_at').notNull(),
});

export const memoTags = sqliteTable(
  'memo_tags',
  {
    memoId: text('memo_id')
      .notNull()
      .references(() => memos.id, { onDelete: 'cascade' }),
    tagId: text('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.memoId, table.tagId] }),
    index('idx_memo_tags_tag_id').on(table.tagId),
  ],
);

export const attachments = sqliteTable(
  'attachments',
  {
    id: text('id').primaryKey(),
    memoId: text('memo_id').references(() => memos.id, { onDelete: 'set null' }),
    filename: text('filename').notNull(),
    storagePath: text('storage_path').notNull(),
    mimeType: text('mime_type').notNull(),
    size: integer('size').notNull(),
    width: integer('width'),
    height: integer('height'),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [index('idx_attachments_memo_id').on(table.memoId)],
);

export const memoLinks = sqliteTable(
  'memo_links',
  {
    id: text('id').primaryKey(),
    sourceMemoId: text('source_memo_id')
      .notNull()
      .references(() => memos.id, { onDelete: 'cascade' }),
    targetMemoId: text('target_memo_id')
      .notNull()
      .references(() => memos.id, { onDelete: 'cascade' }),
    linkType: text('link_type').notNull().default('reference'),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('uq_memo_links_triple').on(
      table.sourceMemoId,
      table.targetMemoId,
      table.linkType,
    ),
    index('idx_memo_links_source').on(table.sourceMemoId),
    index('idx_memo_links_target').on(table.targetMemoId),
  ],
);

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: integer('updated_at').notNull(),
});
