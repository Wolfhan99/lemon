/**
 * Convert a Unix timestamp (ms) into a local YYYY-MM-DD string given tzOffsetMinutes
 * (east of UTC is positive, e.g. +480 for Asia/Shanghai, +540 for Asia/Tokyo).
 */
export function formatLocalDate(timestampMs: number, tzOffsetMinutes = 0): string {
  const shifted = new Date(timestampMs + tzOffsetMinutes * 60_000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Given a local YYYY-MM-DD date string and tzOffsetMinutes, return the [startMs, endMs) UTC interval.
 */
export function localDateRangeToUtc(
  dateStr: string,
  tzOffsetMinutes = 0,
): { startMs: number; endMs: number } {
  const [y, m, d] = dateStr.split('-').map(Number);
  const utcMidnight = Date.UTC(y, m - 1, d, 0, 0, 0, 0);
  const startMs = utcMidnight - tzOffsetMinutes * 60_000;
  return { startMs, endMs: startMs + 86_400_000 };
}

export function daysBetweenDates(dateA: string, dateB: string): number {
  const [ya, ma, da] = dateA.split('-').map(Number);
  const [yb, mb, db] = dateB.split('-').map(Number);
  const msA = Date.UTC(ya, ma - 1, da);
  const msB = Date.UTC(yb, mb - 1, db);
  return Math.abs(Math.round((msA - msB) / 86_400_000));
}
