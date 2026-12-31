export function formatTimestamp(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatLocalDateOnly(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function relativeAgeLabel(ms: number): string {
  const todayStr = formatLocalDateOnly(Date.now());
  const dateStr = formatLocalDateOnly(ms);
  const diffDays = Math.max(
    0,
    Math.round(
      (new Date(`${todayStr}T00:00:00`).getTime() - new Date(`${dateStr}T00:00:00`).getTime()) /
        86_400_000,
    ),
  );
  if (diffDays === 0) return '今天';
  if (diffDays === 1) return '昨天';
  if (dateStr.slice(5) === todayStr.slice(5) && dateStr !== todayStr) {
    return `去年今日 · ${diffDays} 天前`;
  }
  if (diffDays < 30) return `${diffDays} 天前`;
  if (diffDays < 365) return `${Math.floor(diffDays / 30)} 个月前`;
  return `${Math.floor(diffDays / 365)} 年前`;
}

export function getLocalTzOffsetMinutes(): number {
  return -new Date().getTimezoneOffset();
}
