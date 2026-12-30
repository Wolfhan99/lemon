export type MemoLinkType = 'comment' | 'reference';

export interface UserDto {
  id: string;
  username: string;
  displayName: string;
  createdAt: number;
}

export interface AttachmentDto {
  id: string;
  memoId: string | null;
  filename: string;
  mimeType: string;
  size: number;
  width: number | null;
  height: number | null;
  url: string;
  createdAt: number;
}

export interface LinkedMemoSummaryDto {
  id: string;
  linkType: MemoLinkType;
  memoId: string;
  snippet: string;
  createdAt: number;
}

export interface MemoDto {
  id: string;
  content: string;
  isPinned: boolean;
  tags: string[];
  attachments: AttachmentDto[];
  outgoingLinks: LinkedMemoSummaryDto[];
  incomingLinks: LinkedMemoSummaryDto[];
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export interface TagDto {
  id: string;
  name: string;
  isPinned: boolean;
  memoCount: number;
  createdAt: number;
}

export interface TagTreeNode {
  name: string;
  fullPath: string;
  id: string | null;
  isPinned: boolean;
  directCount: number;
  totalCount: number;
  children: TagTreeNode[];
}

export interface StatsOverviewDto {
  totalMemos: number;
  totalTags: number;
  activeDays: number;
  totalChars: number;
  firstMemoAt: number | null;
}

export interface HeatmapDayDto {
  date: string; // YYYY-MM-DD
  count: number;
}

export interface MonthlyStatsDto {
  month: string; // YYYY-MM
  memoCount: number;
  charCount: number;
  activeDays: number;
  dailyCounts: HeatmapDayDto[];
}

export type DailyReviewScope = 'all' | 'include_tag' | 'exclude_tag' | 'untagged';

export interface DailyReviewRulesDto {
  scope: DailyReviewScope;
  tag: string | null;
  rangeDays: number | null; // null means all time
  count: number;
}

export interface DailyReviewResponseDto {
  date: string; // YYYY-MM-DD
  rules: DailyReviewRulesDto;
  items: MemoDto[];
  currentIndex: number;
  completed: boolean;
}

export interface RandomWalkStepDto {
  memo: MemoDto;
  reason: string;
  isLeap: boolean;
  bridgeFromTag?: string | null;
  bridgeToTag?: string | null;
}

export interface RandomWalkPostcardDto {
  date: string;
  memoCount: number;
  spanDays: number;
  totalChars: number;
  leapStepIndex: number | null;
  leapFromTag: string | null;
  leapToTag: string | null;
  tagPath: string[];
}
