import { addDays, localDateTimeToDate, parseIsoParts, todayIso } from './date';
import { occasionsOnDate } from './recurrence';
import { fillCopy, MAIN_COPY } from './themeWorld';
import type { Occasion, ReminderSoundChoice, ThemeId, Todo } from './types';

export interface ReminderCandidate {
  key: string;
  entityType: 'occasion' | 'todo';
  entityId: string;
  occurrenceDate: string;
  scheduledAt: string;
  scheduledMs: number;
  title: string;
  body: string;
  navigateDate: string;
  sound: ReminderSoundChoice | null;
}

const DAY_MS = 86_400_000;
/** 重启后最多补报最近七天的提醒，更早的就留在过去。 */
export const REMINDER_LOOKBACK_DAYS = 7;
const MAX_LEAD_DAYS = 31;

function parseClock(time: string): { hour: number; minute: number } {
  const [hour, minute] = time.split(':').map(Number);
  return { hour: Number.isFinite(hour) ? hour : 9, minute: Number.isFinite(minute) ? minute : 0 };
}

function atTime(iso: string, time: string): Date {
  const { hour, minute } = parseClock(time);
  return localDateTimeToDate(iso, `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`);
}

export function todoReminderBase(todo: Todo, allDayTime = '09:00'): { date: string; time: string } {
  return { date: todo.endDate, time: todo.allDay ? allDayTime : todo.endTime || allDayTime };
}

/** 只计算真正到点或已错过的候选；未来的提醒不在这里出现。 */
export function computeDueReminderCandidates(
  occasions: Occasion[],
  todos: Todo[],
  now: Date = new Date(),
  lookbackDays = REMINDER_LOOKBACK_DAYS,
  allDayTime = '09:00',
  theme: ThemeId = 'chinese'
): ReminderCandidate[] {
  const today = todayIso(now);
  const wording = MAIN_COPY[theme].reminder;
  const from = addDays(today, -lookbackDays - 1);
  const to = addDays(today, MAX_LEAD_DAYS + 2);
  const candidates = new Map<string, ReminderCandidate>();

  const occasionDates: string[] = [];
  for (let iso = addDays(today, -lookbackDays); iso <= addDays(today, MAX_LEAD_DAYS); iso = addDays(iso, 1)) {
    // 逐个日期检查比枚举公历/农历周年规则更不容易出错，窗口也只有四十多天。
    const matches = occasionsOnDate(
      occasions.filter((occasion) => occasion.reminderEnabled),
      iso
    );
    for (const match of matches) occasionDates.push(iso);
    for (const occasion of matches.map((item) => item.occasion)) {
      if (occasion.reminderOffsetDays > MAX_LEAD_DAYS) continue;
      const scheduledDate = addDays(iso, -occasion.reminderOffsetDays);
      if (scheduledDate < from || scheduledDate > to) continue;
      const [hour, minute] = occasion.reminderTime.split(':').map(Number);
      const scheduled = localDateTimeToDate(scheduledDate, `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`);
      if (scheduled.getTime() > now.getTime()) continue;
      const key = `occasion:${occasion.id}:${iso}`;
      const lead = occasion.reminderOffsetDays;
      candidates.set(key, {
        key,
        entityType: 'occasion',
        entityId: occasion.id,
        occurrenceDate: iso,
        scheduledAt: scheduled.toISOString(),
        scheduledMs: scheduled.getTime(),
        title: occasion.title,
        body: lead === 0
          ? fillCopy(wording.occasionToday, { title: occasion.title })
          : fillCopy(wording.occasionAhead, { title: occasion.title, n: lead }),
        navigateDate: lead === 0 ? iso : scheduledDate
        ,sound: occasion.reminderSound ?? null
      });
    }
  }

  for (const todo of todos) {
    if (!todo.reminderEnabled || todo.completed) continue;
    let scheduled: Date;
    let body: string;
    if (todo.reminderAt) {
      const [date, time] = todo.reminderAt.split('T');
      scheduled = atTime(date, time);
      body = fillCopy(wording.todoExact, { title: todo.title });
    } else {
      const base = todoReminderBase(todo, allDayTime);
      const baseDate = atTime(base.date, base.time);
      scheduled = new Date(baseDate.getTime() - todo.reminderLeadMinutes * 60_000);
      const minutes = todo.reminderLeadMinutes;
      if (minutes === 0) {
        body = fillCopy(todo.allDay ? wording.todoDueAllDay : wording.todoDueNow, { title: todo.title });
      } else if (minutes % 1440 === 0) {
        body = fillCopy(wording.todoDueDays, { title: todo.title, n: minutes / 1440 });
      } else if (minutes >= 60) {
        body = fillCopy(wording.todoDueHours, { title: todo.title, n: Math.round(minutes / 60) });
      } else {
        body = fillCopy(wording.todoDueMinutes, { title: todo.title, n: minutes });
      }
    }
    if (scheduled.getTime() > now.getTime()) continue;
    const scheduledDay = todayIso(scheduled);
    if (scheduledDay < addDays(today, -lookbackDays)) continue;
    const key = `todo:${todo.id}:${todo.endDate}`;
    candidates.set(key, {
      key,
      entityType: 'todo',
      entityId: todo.id,
      occurrenceDate: todo.endDate,
      scheduledAt: scheduled.toISOString(),
      scheduledMs: scheduled.getTime(),
      title: todo.title,
      body,
      navigateDate: todo.endDate
      ,sound: todo.reminderSound ?? null
    });
  }

  return [...candidates.values()].sort((a, b) => a.scheduledMs - b.scheduledMs);
}

/** 用来在测试里构造指定本地时刻，避免写死机器所在的时区。 */
export function localTime(iso: string, time: string): Date {
  const parts = parseIsoParts(iso);
  if (!parts) throw new Error(`无效日期：${iso}`);
  return atTime(iso, time);
}
