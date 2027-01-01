import test from 'node:test';
import assert from 'node:assert/strict';
import { getDayInfo, getLunarMonthsOfYear, lunarToSolar } from '../src/shared/calendar';
import { addDays, isValidIsoDate, monthGrid, parseIsoParts, shiftMonth } from '../src/shared/date';
import { occasionOnDate, occasionsOnDate, todosOnDate } from '../src/shared/recurrence';
import { computeDueReminderCandidates, localTime } from '../src/shared/reminders';
import type { Occasion, OccasionInput, Todo, TodoInput } from '../src/shared/types';
import { MAIN_COPY, fillCopy } from '../src/shared/themeWorld';

function occasionInput(patch: Partial<OccasionInput> = {}): OccasionInput {
  return {
    title: '小满的生日',
    kind: 'birthday',
    personId: null,
    calendar: 'solar',
    recurrence: 'yearly',
    year: 1996,
    month: 4,
    day: 12,
    lunarLeap: false,
    leapPolicy: 'regular',
    reminderEnabled: false,
    reminderOffsetDays: 0,
    reminderTime: '09:00',
    note: '',
    ...patch
  };
}

function occasion(patch: Partial<Occasion> = {}): Occasion {
  return {
    ...occasionInput(),
    id: 'occ-1',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...patch
  };
}

function todoInput(patch: Partial<TodoInput> = {}): TodoInput {
  return {
    title: '整理本周读书笔记',
    note: '',
    startDate: '2026-04-10',
    endDate: '2026-04-12',
    allDay: true,
    startTime: null,
    endTime: null,
    reminderEnabled: false,
    reminderLeadMinutes: 0,
    ...patch
  };
}

function todo(patch: Partial<Todo> = {}): Todo {
  return {
    ...todoInput(),
    id: 'todo-1',
    completed: false,
    completedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...patch
  };
}

test('日期：月历按周一起始、日期可逆、非法日期被拒绝', () => {
  const grid = monthGrid(2026, 12);
  assert.equal(grid.length % 7, 0);
  assert.equal(grid[0], '2026-11-30');
  assert.equal(grid[grid.length - 1], '2027-01-03');
  assert.ok(grid.includes('2026-12-31'));
  assert.equal(addDays('2024-02-28', 1), '2024-02-29');
  assert.equal(addDays('2024-02-29', 1), '2024-03-01');
  assert.equal(isValidIsoDate('2025-02-29'), false);
  assert.equal(isValidIsoDate('2026-13-01'), false);
  assert.equal(parseIsoParts('2024-02-29')?.day, 29);
  assert.deepEqual(shiftMonth(2026, 1, -1), { year: 2025, month: 12 });
  assert.deepEqual(shiftMonth(2026, 12, 1), { year: 2027, month: 1 });
});

test('农历与节气：春节、冬至和农历日期转换', () => {
  const spring = getDayInfo('2026-02-17');
  assert.ok(spring?.lunar);
  assert.equal(spring?.lunar?.month, 1);
  assert.equal(spring?.lunar?.day, 1);
  assert.equal(spring?.lunar?.zodiac, '马');
  assert.ok(spring?.isFestival || spring?.jieQi || spring?.lunarFestivals.length);
  const winter = getDayInfo('2026-12-22');
  assert.equal(winter?.jieQi, '冬至');
  assert.equal(getDayInfo('not-a-date'), null);
  for (const year of [1900, 2000, 2020, 2026, 2100]) {
    assert.ok(getLunarMonthsOfYear(year).length >= 12);
  }
  assert.equal(lunarToSolar(2026, 1, 1, false), '2026-02-17');
  assert.equal(lunarToSolar(2026, 1, 1, true), null);
});

test('公历周年：闰日常见处理、周岁、一次事件与起始年', () => {
  const leapBirthday = occasion({ year: 2024, month: 2, day: 29 });
  assert.equal(occasionOnDate(leapBirthday, '2024-02-29')?.adjusted, false);
  assert.equal(occasionOnDate(leapBirthday, '2025-02-28')?.adjusted, true);
  assert.equal(occasionOnDate(leapBirthday, '2025-02-28')?.age, 1);
  assert.equal(occasionOnDate(leapBirthday, '2025-03-01'), null);
  assert.equal(occasionOnDate(leapBirthday, '2028-02-29')?.adjusted, false);
  assert.equal(occasionOnDate(occasion({ year: 2020 }), '2019-04-12'), null);
  const once = occasion({ recurrence: 'once', year: 2026, month: 4, day: 12 });
  assert.equal(occasionOnDate(once, '2026-04-12')?.yearNumber, null);
  assert.equal(occasionOnDate(once, '2027-04-12'), null);
});

test('农历周年：普通月、闰月和两种闰月策略', () => {
  const newYear = occasion({ calendar: 'lunar', year: 1990, month: 1, day: 1 });
  assert.ok(occasionOnDate(newYear, '2026-02-17'));
  assert.equal(occasionOnDate(newYear, '1990-01-27')?.age, 0);
  const lunar = getLunarMonthsOfYear(2020).find((item) => item.isLeap);
  assert.ok(lunar);
  const month = lunar!.month;
  const inLeap = lunarToSolar(2020, month, 10, true);
  assert.ok(inLeap);
  const leapBirthday = occasion({
    calendar: 'lunar',
    year: 2020,
    month,
    day: 10,
    lunarLeap: true,
    leapPolicy: 'leap_only'
  });
  assert.equal(occasionOnDate(leapBirthday, inLeap!)?.age, 0);
  assert.equal(occasionOnDate(leapBirthday, inLeap!)?.adjusted, false);
  assert.ok(occasionOnDate(occasion({ ...leapBirthday, year: null }), inLeap!));
  const nextRegular = lunarToSolar(2021, month, 10, false);
  assert.ok(nextRegular);
  assert.equal(occasionOnDate(occasion({ ...leapBirthday, year: null }), nextRegular!), null);
  assert.ok(occasionOnDate(occasion({ ...leapBirthday, year: null, leapPolicy: 'regular' }), nextRegular!));
});

test('待办：跨期待办在首尾与中间都可见，完成项延后排序', () => {
  const span = todo();
  const done = todo({ id: 'todo-2', title: '已了之事', completed: true });
  assert.equal(todosOnDate([span], '2026-04-09').length, 0);
  assert.equal(todosOnDate([span], '2026-04-10').length, 1);
  assert.equal(todosOnDate([span], '2026-04-11').length, 1);
  assert.equal(todosOnDate([span], '2026-04-12').length, 1);
  assert.equal(todosOnDate([span], '2026-04-13').length, 0);
  assert.deepEqual(todosOnDate([done, span], '2026-04-11').map((item) => item.id), ['todo-1', 'todo-2']);
});

test('提醒：到点才成为候选、提前量正确、已完成待办不提醒', () => {
  const birthday = occasion({
    reminderEnabled: true,
    reminderOffsetDays: 1,
    reminderTime: '09:00'
  });
  const before = computeDueReminderCandidates([birthday], [], localTime('2026-04-11', '08:59'), 7);
  assert.equal(before.length, 0);
  const due = computeDueReminderCandidates([birthday], [], localTime('2026-04-11', '09:00'), 7);
  assert.equal(due.length, 1);
  assert.equal(due[0].key, 'occasion:occ-1:2026-04-12');
  assert.equal(
    due[0].body,
    fillCopy(MAIN_COPY.chinese.reminder.occasionAhead, { n: 1, title: '小满的生日' })
  );
  assert.equal(due[0].navigateDate, '2026-04-11');
  const eventDay = computeDueReminderCandidates([birthday], [], localTime('2026-04-12', '10:00'), 7);
  assert.equal(eventDay.length, 1);
  assert.equal(eventDay[0].key, due[0].key);

  const task = todo({ reminderEnabled: true, reminderLeadMinutes: 1440 });
  assert.equal(
    computeDueReminderCandidates([], [task], localTime('2026-04-11', '08:59'), 7).length,
    0
  );
  const taskDue = computeDueReminderCandidates([], [task], localTime('2026-04-11', '09:00'), 7);
  assert.equal(taskDue.length, 1);
  assert.equal(taskDue[0].key, 'todo:todo-1:2026-04-12');
  assert.equal(
    taskDue[0].body,
    fillCopy(MAIN_COPY.chinese.reminder.todoDueDays, { n: 1, title: '整理本周读书笔记' })
  );
  const greekDue = computeDueReminderCandidates(
    [birthday], [], localTime('2026-04-11', '09:00'), 7, '09:00', 'greek'
  );
  assert.equal(
    greekDue[0].body,
    fillCopy(MAIN_COPY.greek.reminder.occasionAhead, { n: 1, title: '小满的生日' })
  );
  assert.equal(
    computeDueReminderCandidates([], [todo({ ...task, completed: true })], localTime('2026-04-12', '09:00'), 7).length,
    0
  );
});

test('同一天多件纪念按生日、事件、忌日排序', () => {
  const list = [
    occasion({ id: 'c', kind: 'memorial' }),
    occasion({ id: 'b', kind: 'other' }),
    occasion({ id: 'a', kind: 'birthday' })
  ];
  assert.deepEqual(occasionsOnDate(list, '2026-04-12').map((item) => item.occasion.id), ['a', 'b', 'c']);
});
