export interface DateParts {
  year: number;
  month: number;
  day: number;
}

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

export const WEEKDAY_NAMES = ['星期一', '星期二', '星期三', '星期四', '星期五', '星期六', '星期日'];
export const WEEKDAY_SHORT = ['一', '二', '三', '四', '五', '六', '日'];
const CHINESE_DIGITS = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

export function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInSolarMonth(year: number, month: number): number {
  return [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 0;
}

export function parseIsoParts(iso: string): DateParts | null {
  const match = ISO_RE.exec(iso);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > daysInSolarMonth(year, month)) return null;
  return { year, month, day };
}

export function isValidIsoDate(iso: string): boolean {
  return parseIsoParts(iso) !== null;
}

export function toIso(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
}

export function makeIso(parts: DateParts): string {
  return toIso(parts.year, parts.month, parts.day);
}

function fromUtcDate(date: Date): DateParts {
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

export function toUtcDate(iso: string): Date {
  const parts = parseIsoParts(iso);
  if (!parts) throw new Error(`无效日期：${iso}`);
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
}

export function addDays(iso: string, amount: number): string {
  const date = toUtcDate(iso);
  date.setUTCDate(date.getUTCDate() + amount);
  return makeIso(fromUtcDate(date));
}

export function daysBetween(fromIso: string, toIsoDate: string): number {
  return Math.round((toUtcDate(toIsoDate).getTime() - toUtcDate(fromIso).getTime()) / DAY_MS);
}

export function compareIso(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function compareMonthDay(aMonth: number, aDay: number, bMonth: number, bDay: number): number {
  return aMonth - bMonth || aDay - bDay;
}

/** 星期一为 0，星期日为 6。 */
export function weekdayIndex(iso: string): number {
  const day = toUtcDate(iso).getUTCDay();
  return (day + 6) % 7;
}

export function weekdayName(iso: string): string {
  return WEEKDAY_NAMES[weekdayIndex(iso)];
}

export function startOfMonth(year: number, month: number): string {
  return toIso(year, month, 1);
}

export function endOfMonth(year: number, month: number): string {
  return toIso(year, month, daysInSolarMonth(year, month));
}

export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const date = new Date(Date.UTC(year, month - 1 + delta, 1));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
}

/** 月历从周一开始，按实际需要返回 5 行或 6 行。 */
export function monthGrid(year: number, month: number): string[] {
  const first = startOfMonth(year, month);
  const total = daysInSolarMonth(year, month);
  const lead = weekdayIndex(first);
  const cellCount = Math.ceil((lead + total) / 7) * 7;
  const start = addDays(first, -lead);
  return Array.from({ length: cellCount }, (_, index) => addDays(start, index));
}

export function todayIso(now: Date = new Date()): string {
  return toIso(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function localDateTime(date: Date): string {
  return `${todayIso(date)} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/** 把本地的日期与时间合在一起，避免 UTC 解释带来的跨日偏移。 */
export function localDateTimeToDate(iso: string, time: string = '00:00'): Date {
  const parts = parseIsoParts(iso);
  if (!parts) throw new Error(`无效日期：${iso}`);
  const [hour, minute] = time.split(':').map(Number);
  return new Date(parts.year, parts.month - 1, parts.day, hour || 0, minute || 0, 0, 0);
}

export function chineseNumber(value: number): string {
  if (!Number.isFinite(value) || value < 0) return String(value);
  if (value === 0) return '〇';
  if (value < 10) return CHINESE_DIGITS[value];
  if (value < 20) return `十${value % 10 === 0 ? '' : CHINESE_DIGITS[value % 10]}`;
  if (value < 100) {
    return `${CHINESE_DIGITS[Math.floor(value / 10)]}十${value % 10 === 0 ? '' : CHINESE_DIGITS[value % 10]}`;
  }
  return String(value)
    .split('')
    .map((char) => CHINESE_DIGITS[Number(char)] ?? char)
    .join('');
}

export function chineseYear(year: number): string {
  return String(year)
    .split('')
    .map((char) => CHINESE_DIGITS[Number(char)] ?? char)
    .join('');
}

export function formatChineseDate(iso: string): string {
  const parts = parseIsoParts(iso);
  if (!parts) return iso;
  return `${chineseYear(parts.year)}年${chineseNumber(parts.month)}月${chineseNumber(parts.day)}日`;
}

export function formatMonthDay(year: number, month: number, day: number): string {
  return `${year}年${month}月${day}日`;
}

export function formatRelativeDay(fromIso: string, toIsoDate: string): string {
  const diff = daysBetween(fromIso, toIsoDate);
  if (diff === 0) return '今天';
  if (diff === 1) return '明天';
  if (diff === 2) return '后天';
  if (diff === -1) return '昨天';
  if (diff > 0) return `还有 ${diff} 天`;
  return `已过 ${Math.abs(diff)} 天`;
}

export function isoWeekdayName(iso: string): string {
  return WEEKDAY_NAMES[weekdayIndex(iso)];
}
