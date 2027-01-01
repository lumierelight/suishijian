import { Lunar, LunarMonth, LunarYear, Solar } from 'lunar-javascript';
import { isValidIsoDate, makeIso, parseIsoParts, weekdayIndex, weekdayName } from './date';

export const CALENDAR_MIN_YEAR = 1900;
export const CALENDAR_MAX_YEAR = 2100;

export interface LunarDayInfo {
  lunarYear: number;
  month: number;
  day: number;
  monthInChinese: string;
  dayInChinese: string;
  isLeapMonth: boolean;
  ganzhi: string;
  zodiac: string;
  text: string;
}

export interface DayInfo {
  iso: string;
  year: number;
  month: number;
  day: number;
  weekday: number;
  weekdayName: string;
  lunar: LunarDayInfo | null;
  solarFestivals: string[];
  lunarFestivals: string[];
  jieQi: string | null;
  /** 格子里那一枚小字：节日优先，其次节气，再是农历日或农历月首。 */
  label: string;
  isFestival: boolean;
}

const DISPLAY_OVERRIDES: Record<string, string> = {
  元旦节: '元旦'
};

function unique(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

export function isCalendarYearSupported(year: number): boolean {
  return Number.isInteger(year) && year >= CALENDAR_MIN_YEAR && year <= CALENDAR_MAX_YEAR;
}

export function getDayInfo(iso: string): DayInfo | null {
  if (!isValidIsoDate(iso)) return null;
  const parts = parseIsoParts(iso)!;
  let solarFestivals: string[] = [];
  let lunarFestivals: string[] = [];
  let jieQi: string | null = null;
  let lunar: LunarDayInfo | null = null;
  try {
    const solar = Solar.fromYmd(parts.year, parts.month, parts.day);
    solarFestivals = unique(solar.getFestivals().map((name) => DISPLAY_OVERRIDES[name] ?? name));
    if (isCalendarYearSupported(parts.year)) {
      const lunarObj: Lunar = solar.getLunar();
      lunarFestivals = unique(lunarObj.getFestivals().map((name) => DISPLAY_OVERRIDES[name] ?? name));
      jieQi = lunarObj.getJieQi() || null;
      const rawMonth = lunarObj.getMonth();
      const isLeapMonth = rawMonth < 0;
      lunar = {
        lunarYear: lunarObj.getYear(),
        month: Math.abs(rawMonth),
        day: lunarObj.getDay(),
        monthInChinese: lunarObj.getMonthInChinese(),
        dayInChinese: lunarObj.getDayInChinese(),
        isLeapMonth,
        ganzhi: lunarObj.getYearInGanZhi(),
        zodiac: lunarObj.getYearShengXiao(),
        text: `${lunarObj.getMonthInChinese()}月${lunarObj.getDayInChinese()}`
      };
    }
  } catch {
    // 库的边界之外仍保留公历信息，不向用户展示猜测的农历。
  }

  const labelCandidates = [...lunarFestivals, ...solarFestivals];
  let label = lunar?.dayInChinese ?? '';
  let isFestival = false;
  if (labelCandidates.length > 0) {
    label = labelCandidates[0];
    isFestival = true;
  } else if (jieQi) {
    label = jieQi;
  } else if (lunar && lunar.day === 1) {
    label = `${lunar.monthInChinese}月`;
  }

  return {
    iso,
    ...parts,
    weekday: weekdayIndex(iso),
    weekdayName: weekdayName(iso),
    lunar,
    solarFestivals,
    lunarFestivals,
    jieQi,
    label,
    isFestival
  };
}

export function getLunarMonthsOfYear(year: number): { month: number; isLeap: boolean; label: string }[] {
  if (!isCalendarYearSupported(year)) return [];
  const names = ['正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '冬', '腊'];
  let leap = 0;
  try {
    leap = LunarYear.fromYear(year).getLeapMonth();
  } catch {
    return [];
  }
  const result: { month: number; isLeap: boolean; label: string }[] = [];
  for (let month = 1; month <= 12; month++) {
    result.push({ month, isLeap: false, label: `${names[month - 1]}月` });
    if (leap === month) result.push({ month, isLeap: true, label: `闰${names[month - 1]}月` });
  }
  return result;
}

export function getLunarMonthDays(year: number, month: number, isLeap: boolean): number {
  if (!isCalendarYearSupported(year) || month < 1 || month > 12) return 0;
  try {
    const info = LunarMonth.fromYm(year, isLeap ? -month : month);
    return info ? info.getDayCount() : 0;
  } catch {
    return 0;
  }
}

export function lunarToSolar(year: number, month: number, day: number, isLeap: boolean): string | null {
  if (!isCalendarYearSupported(year) || month < 1 || month > 12 || day < 1) return null;
  if (isLeap) {
    try {
      if (LunarYear.fromYear(year).getLeapMonth() !== month) return null;
    } catch {
      return null;
    }
  }
  const days = getLunarMonthDays(year, month, isLeap);
  if (day > days) return null;
  try {
    const solar = Lunar.fromYmd(year, isLeap ? -month : month, day).getSolar();
    const iso = solar.toYmd();
    return isValidIsoDate(iso) ? iso : null;
  } catch {
    return null;
  }
}

export function solarToLunarParts(iso: string): { year: number; month: number; day: number; isLeap: boolean } | null {
  const parts = parseIsoParts(iso);
  if (!parts || !isCalendarYearSupported(parts.year)) return null;
  const info = getDayInfo(iso);
  if (!info?.lunar) return null;
  return {
    year: info.lunar.lunarYear,
    month: info.lunar.month,
    day: info.lunar.day,
    isLeap: info.lunar.isLeapMonth
  };
}

export function lunarYearForDate(iso: string): number | null {
  return getDayInfo(iso)?.lunar?.lunarYear ?? null;
}

export function getNextSolarTerm(fromIso: string, maxDays = 45): { iso: string; name: string } | null {
  for (let offset = 0; offset <= maxDays; offset++) {
    const parts = parseIsoParts(fromIso);
    if (!parts) return null;
    const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + offset));
    const iso = makeIso({ year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() });
    const info = getDayInfo(iso);
    if (info?.jieQi) return { iso, name: info.jieQi };
  }
  return null;
}
