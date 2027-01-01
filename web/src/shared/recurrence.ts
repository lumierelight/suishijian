import { getDayInfo, getLunarMonthDays, lunarToSolar, lunarYearForDate, isCalendarYearSupported } from './calendar';
import { addDays, daysInSolarMonth, isValidIsoDate, parseIsoParts } from './date';
import type { Occasion, Todo } from './types';
import { LunarYear } from 'lunar-javascript';

export interface OccasionOccurrence {
  occasion: Occasion;
  occurrenceDate: string;
  adjusted: boolean;
  /** 生日时是周岁；其他纪念日时是自起始年起的第几年（首年为 1）。 */
  yearNumber: number | null;
  age: number | null;
}

function occurrenceFor(occasion: Occasion, iso: string): { adjusted: boolean; yearNumber: number | null; age: number | null } | null {
  if (!isValidIsoDate(iso)) return null;
  const date = parseIsoParts(iso)!;
  if (!isCalendarYearSupported(date.year)) return null;

  if (occasion.calendar === 'solar') {
    if (occasion.recurrence === 'once') {
      if (occasion.year === date.year && occasion.month === date.month && occasion.day === date.day) {
        return { adjusted: false, yearNumber: null, age: null };
      }
      return null;
    }
    if (occasion.month !== date.month) return null;
    const target = Math.min(occasion.day, daysInSolarMonth(date.year, date.month));
    if (date.day !== target) return null;
    if (occasion.year !== null && date.year < occasion.year) return null;
    const diff = occasion.year !== null ? date.year - occasion.year : null;
    return {
      adjusted: target !== occasion.day,
      yearNumber: diff !== null ? (occasion.kind === 'birthday' ? diff : diff + 1) : null,
      age: occasion.kind === 'birthday' ? diff : null
    };
  }

  // 农历
  if (occasion.recurrence === 'once') {
    if (occasion.year === null) return null;
    const occurrence = lunarToSolar(occasion.year, occasion.month, occasion.day, occasion.lunarLeap);
    return occurrence === iso ? { adjusted: false, yearNumber: null, age: null } : null;
  }
  const info = getDayInfo(iso);
  if (!info?.lunar) return null;
  const { lunar } = info;
  if (occasion.year !== null && lunar.lunarYear < occasion.year) return null;

  let shouldBeLeap = false;
  if (occasion.lunarLeap) {
    let hasLeap = false;
    try {
      hasLeap = LunarYear.fromYear(lunar.lunarYear).getLeapMonth() === occasion.month;
    } catch {
      return null;
    }
    // 生于闰月：选“只在有闰月时过”则平年不过；按“平年过前月”则平年落到同月。
    if (occasion.leapPolicy === 'leap_only' && !hasLeap) return null;
    shouldBeLeap = hasLeap;
  }
  if (lunar.month !== occasion.month || lunar.isLeapMonth !== shouldBeLeap) return null;
  const days = getLunarMonthDays(lunar.lunarYear, lunar.month, lunar.isLeapMonth);
  if (!days) return null;
  const targetDay = Math.min(occasion.day, days);
  if (lunar.day !== targetDay) return null;
  const diff = occasion.year !== null ? lunar.lunarYear - occasion.year : null;
  return {
    adjusted: targetDay !== occasion.day,
    yearNumber: diff !== null ? (occasion.kind === 'birthday' ? diff : diff + 1) : null,
    age: occasion.kind === 'birthday' ? diff : null
  };
}

export function occasionOnDate(occasion: Occasion, iso: string): OccasionOccurrence | null {
  const resolved = occurrenceFor(occasion, iso);
  if (!resolved) return null;
  return { occasion, occurrenceDate: iso, ...resolved };
}

export function occasionsOnDate(occasions: Occasion[], iso: string): OccasionOccurrence[] {
  if (!isValidIsoDate(iso)) return [];
  const date = parseIsoParts(iso)!;
  return occasions
    .map((occasion) => occasionOnDate(occasion, iso))
    .filter((value): value is OccasionOccurrence => value !== null)
    .sort((a, b) => {
      const kindRank = { birthday: 0, other: 1, memorial: 2 } as const;
      return kindRank[a.occasion.kind] - kindRank[b.occasion.kind];
    });
}

export function nextOccurrence(occasion: Occasion, fromIso: string, horizonDays = 366 * 12 + 3): OccasionOccurrence | null {
  for (let offset = 0; offset <= horizonDays; offset++) {
    const iso = addDays(fromIso, offset);
    const found = occasionOnDate(occasion, iso);
    if (found) return found;
  }
  return null;
}

export function nextOccurrencesForAll(occasions: Occasion[], fromIso: string): OccasionOccurrence[] {
  const result: OccasionOccurrence[] = [];
  for (const occasion of occasions) {
    const found = nextOccurrence(occasion, fromIso);
    if (found) result.push(found);
  }
  return result.sort((a, b) => a.occurrenceDate.localeCompare(b.occurrenceDate));
}

export interface TodoSpanState {
  kind: 'starts' | 'ends' | 'spans' | 'single';
  active: boolean;
}

export function todoRelevantOn(todo: Todo, iso: string): TodoSpanState | null {
  if (iso < todo.startDate || iso > todo.endDate) return null;
  if (todo.startDate === todo.endDate) return { kind: 'single', active: !todo.completed };
  if (iso === todo.startDate) return { kind: 'starts', active: !todo.completed };
  if (iso === todo.endDate) return { kind: 'ends', active: !todo.completed };
  return { kind: 'spans', active: !todo.completed };
}

export function todosOnDate(todos: Todo[], iso: string): Todo[] {
  return todos
    .filter((todo) => todoRelevantOn(todo, iso) !== null)
    .sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      return a.startDate.localeCompare(b.startDate) || a.createdAt.localeCompare(b.createdAt);
    });
}

