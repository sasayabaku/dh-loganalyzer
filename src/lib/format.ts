/** 表示はすべて日本時間（JST）で行う */
export const DISPLAY_TIME_ZONE = 'Asia/Tokyo';

const clockFormatter = new Intl.DateTimeFormat('ja-JP', {
  timeZone: DISPLAY_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const clockSecondsFormatter = new Intl.DateTimeFormat('ja-JP', {
  timeZone: DISPLAY_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

const datePartsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: DISPLAY_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'] as const;

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** ISO 時刻 → "HH:MM"（JST） */
export function formatClock(iso: string): string {
  return clockFormatter.format(new Date(iso));
}

/** ISO 時刻 → "HH:MM:SS"（JST） */
export function formatClockSeconds(iso: string): string {
  return clockSecondsFormatter.format(new Date(iso));
}

/** 秒数 → "4分12秒" / "22秒" */
export function formatDuration(totalSec: number): string {
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return min > 0 ? `${min}分${pad2(sec)}秒` : `${sec}秒`;
}

/** ISO 時刻 → JST の日付キー "YYYY-MM-DD" */
export function toDateKey(dateOrIso: Date | string): string {
  const d = typeof dateOrIso === 'string' ? new Date(dateOrIso) : dateOrIso;
  return datePartsFormatter.format(d);
}

/** 日付キーをタイムゾーンに依存しない UTC 0 時の Date に変換（日数計算用） */
export function dateKeyToUtc(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1));
}

/** 日付キー → "12月9日（水）" */
export function formatDateLabel(key: string): string {
  const d = dateKeyToUtc(key);
  return `${d.getUTCMonth() + 1}月${d.getUTCDate()}日（${WEEKDAYS[d.getUTCDay()]}）`;
}

/** 0〜1 の比率 → "33%"（分母 0 のときは "–"） */
export function formatPercent(numerator: number, denominator: number): string {
  if (denominator === 0) return '–';
  return `${Math.round((numerator / denominator) * 100)}%`;
}

/** ISO 時刻 → "12月9日（水） 10:59:26"（JST） */
export function formatDateTime(iso: string): string {
  return `${formatDateLabel(toDateKey(iso))} ${formatClockSeconds(iso)}`;
}
