import { z } from 'zod';

export const loginSchema = z.object({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(128),
  mode: z.enum(['cookie', 'token']).default('cookie'),
  deviceName: z.string().trim().max(100).optional(),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1).optional(),
  mode: z.enum(['cookie', 'token']).default('cookie'),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(6).max(128),
});

export const memoLinkInputSchema = z.object({
  targetMemoId: z.string().min(1),
  linkType: z.enum(['comment', 'reference']).default('reference'),
});

export const createMemoSchema = z.object({
  content: z.string().max(30000),
  isPinned: z.boolean().optional(),
  attachmentIds: z.array(z.string().min(1)).max(20).optional(),
  links: z.array(memoLinkInputSchema).max(50).optional(),
  createdAt: z.number().int().positive().optional(),
});

export const updateMemoSchema = z.object({
  content: z.string().max(30000).optional(),
  isPinned: z.boolean().optional(),
  attachmentIds: z.array(z.string().min(1)).max(20).optional(),
  links: z.array(memoLinkInputSchema).max(50).optional(),
  createdAt: z.number().int().positive().optional(),
});

export const listMemosQuerySchema = z.object({
  q: z.string().max(200).optional(),
  tag: z.string().max(200).optional(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  tzOffsetMinutes: z.coerce.number().int().min(-840).max(840).default(0),
  fromDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  toDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  hasImages: z.enum(['true', 'false']).optional(),
  hasLinks: z.enum(['true', 'false']).optional(),
  pinnedOnly: z.enum(['true', 'false']).optional(),
  untaggedOnly: z.enum(['true', 'false']).optional(),
  onThisDay: z.enum(['true', 'false']).optional(),
  trashed: z.enum(['true', 'false']).optional(),
  sort: z.enum(['desc', 'asc']).default('desc'),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  offset: z.coerce.number().int().min(0).default(0),
});

export const updateTagSchema = z.object({
  isPinned: z.boolean().optional(),
  newName: z.string().trim().min(1).max(200).optional(),
});

export const deleteTagQuerySchema = z.object({
  mode: z.enum(['remove_tag_only', 'trash_memos']).default('remove_tag_only'),
  includeChildren: z.enum(['true', 'false']).default('false'),
});

export const dailyReviewRulesSchema = z.object({
  scope: z.enum(['all', 'include_tag', 'exclude_tag', 'untagged']),
  tag: z.string().trim().max(200).nullable().optional(),
  rangeDays: z.number().int().positive().max(3650).nullable(),
  count: z.number().int().refine((n) => [4, 8, 12, 16, 20, 24].includes(n), {
    message: 'count must be one of 4, 8, 12, 16, 20, 24',
  }),
});

export const dailyReviewProgressSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  currentIndex: z.number().int().min(0),
  completed: z.boolean().default(false),
});

export const randomWalkNextSchema = z.object({
  currentMemoId: z.string().min(1).optional(),
  visitedMemoIds: z.array(z.string().min(1)).max(500).default([]),
  stepCount: z.number().int().min(0).default(0),
});

export const randomWalkPostcardSchema = z.object({
  memoIds: z.array(z.string().min(1)).min(1).max(500),
  leapStepIndex: z.number().int().min(0).nullable().optional(),
  leapFromTag: z.string().nullable().optional(),
  leapToTag: z.string().nullable().optional(),
  tzOffsetMinutes: z.number().int().min(-840).max(840).default(0),
});
