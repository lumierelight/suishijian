import {
  CALENDAR_MAX_YEAR,
  CALENDAR_MIN_YEAR,
  getLunarMonthDays,
  getLunarMonthsOfYear,
  isCalendarYearSupported
} from '../../shared/calendar';
import { compareIso, daysInSolarMonth, isValidIsoDate, parseIsoParts } from '../../shared/date';
import type { CareIconId, GroupInput, OccasionInput, OccasionLifeSource, PersonInput, RelationshipInput, ReminderSoundChoice, TodoInput, VirtueElement, VirtuePath } from '../../shared/types';
import { CARE_ICON_IDS, REMINDER_SOUND_IDS, UNGROUPED_ID, VIRTUE_ELEMENTS, VIRTUE_PATHS } from '../../shared/types';

export const LIMITS = {
  name: 60,
  groupName: 24,
  title: 120,
  note: 2000,
  occasionNote: 1000,
  status: 80,
  occupation: 100,
  location: 100,
  bio: 3000,
  relationLabel: 40,
  relationNote: 500,
  careLabel: 12
};

export function cleanText(value: unknown, field: string, max: number, required = false): string {
  if (typeof value !== 'string') throw new Error(`${field}格式不正确`);
  const text = value.replace(/\r\n/g, '\n').trim();
  if (required && !text) throw new Error(`请填写${field}`);
  if (text.length > max) throw new Error(`${field}不能超过 ${max} 个字`);
  return text;
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** 单项的特别关心名称/图标覆盖：留空即沿用默认（null），不改全局设置。 */
function cleanCareStyle(input: { careLabel?: unknown; careIcon?: unknown } | null | undefined): { careLabel: string | null; careIcon: CareIconId | null } {
  const rawLabel = input?.careLabel;
  const careLabel = rawLabel === null || rawLabel === undefined ? null : cleanText(rawLabel, '特别关心的名称', LIMITS.careLabel) || null;
  const rawIcon = input?.careIcon;
  let careIcon: CareIconId | null = null;
  if (rawIcon !== null && rawIcon !== undefined && rawIcon !== '') {
    if (typeof rawIcon !== 'string' || !CARE_ICON_IDS.includes(rawIcon as CareIconId)) throw new Error('特别关心的图标不正确');
    careIcon = rawIcon as CareIconId;
  }
  return { careLabel, careIcon };
}

/** 德性标签：类别与元素必须成对，情境词可选（为空时按场景取默认建议）。 */
function cleanVirtueFields(input: { virtuePath?: unknown; virtueElement?: unknown; virtueScene?: unknown } | null | undefined): { virtuePath: VirtuePath | null; virtueElement: VirtueElement | null; virtueScene: string | null } {
  const rawPath = input?.virtuePath;
  const rawElement = input?.virtueElement;
  const rawScene: unknown = input?.virtueScene;
  const pathEmpty = rawPath === null || rawPath === undefined || rawPath === '';
  const elementEmpty = rawElement === null || rawElement === undefined || rawElement === '';
  const sceneText = typeof rawScene === 'string' ? rawScene.trim() : rawScene === null || rawScene === undefined ? '' : String(rawScene).trim();
  if (pathEmpty && elementEmpty && !sceneText) return { virtuePath: null, virtueElement: null, virtueScene: null };
  if (pathEmpty || elementEmpty) throw new Error('德性标签需要同时选择类别与元素');
  if (typeof rawPath !== 'string' || !VIRTUE_PATHS.includes(rawPath as VirtuePath)) throw new Error('德性类别不正确');
  if (typeof rawElement !== 'string' || !VIRTUE_ELEMENTS.includes(rawElement as VirtueElement)) throw new Error('德性元素不正确');
  if (sceneText.length > 12) throw new Error('情境词不能超过 12 个字');
  if (/[<>"'&]/.test(sceneText)) throw new Error('情境词含有不支持的符号');
  return { virtuePath: rawPath as VirtuePath, virtueElement: rawElement as VirtueElement, virtueScene: sceneText || null };
}

function cleanOptionalTime(value: unknown, label: string): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string' || !TIME_RE.test(value)) {
    throw new Error(`${label}格式不正确，请使用 HH:mm（例如 08:30）`);
  }
  return value;
}

export function validateGroupInput(input: GroupInput): GroupInput {
  const name = cleanText(input?.name, '分组名称', LIMITS.groupName, true);
  if (typeof input.color !== 'string' || !HEX_COLOR.test(input.color)) throw new Error('请从色盘选择分组颜色');
  return { name, color: input.color.toLowerCase() };
}

export function validatePersonInput(input: PersonInput) {
  const groupId = cleanText(input?.groupId, '分组', 100, true) || UNGROUPED_ID;
  const rawGroupIds: unknown[] = Array.isArray(input?.groupIds) ? input.groupIds : [groupId];
  const groupIds = [...new Set(rawGroupIds.filter((value): value is string => typeof value === 'string' && Boolean(value)))];
  if (!groupIds.includes(groupId)) groupIds.unshift(groupId);
  if (groupIds.length > 30) throw new Error('一位人物最多可归入 30 个分组');
  const readYear = (value: unknown, label: string): number | null => {
    if (value === null || value === undefined || value === '') return null;
    const year = typeof value === 'number' ? value : Number(value);
    if (!Number.isInteger(year) || year === 0 || year < -5000 || year > 9999) {
      throw new Error(`${label}请填 -5000 至 9999 之间的整数（公元前写负数）`);
    }
    return year;
  };
  const birthYear = readYear(input?.birthYear, '出生年');
  const deathYear = readYear(input?.deathYear, '卒年');
  const readMonthDay = (
    monthValue: unknown,
    dayValue: unknown,
    year: number | null,
    label: '出生' | '去世'
  ): { month: number | null; day: number | null } => {
    const readPart = (value: unknown, part: 'month' | 'day'): number | null => {
      if (value === null || value === undefined || value === '') return null;
      const number = typeof value === 'number' ? value : Number(value);
      if (!Number.isInteger(number)) {
        throw new Error(part === 'month' ? `${label}月份需为整数` : `${label}日期需为整数`);
      }
      if (part === 'month' && (number < 1 || number > 12)) throw new Error(`${label}月份需在 1–12 之间`);
      if (part === 'day' && (number < 1 || number > 31)) throw new Error(`${label}日期不正确`);
      return number;
    };
    const month = readPart(monthValue, 'month');
    const day = readPart(dayValue, 'day');
    if ((month === null) !== (day === null)) throw new Error(`${label}月份和日期需要成对填写`);
    if (month === null || day === null) return { month: null, day: null };
    if (year === null) {
      throw new Error(label === '出生' ? '填写出生月份和日期前，请先填写出生年' : '填写去世月份和日期前，请先填写卒年');
    }
    const max = daysInSolarMonth(year, month);
    if (day > max) throw new Error(`${label}日期不正确：${year}年${month}月只有 ${max} 天`);
    return { month, day };
  };
  const birth = readMonthDay(input?.birthMonth, input?.birthDay, birthYear, '出生');
  const death = readMonthDay(input?.deathMonth, input?.deathDay, deathYear, '去世');
  const birthTime = cleanOptionalTime(input?.birthTime, '出生时刻');
  const deathTime = cleanOptionalTime(input?.deathTime, '去世时刻');
  const careStyle = cleanCareStyle(input);
  if (birthTime !== null && (birthYear === null || birth.month === null || birth.day === null)) {
    throw new Error('填写出生时刻前，请先填写完整的出生年、月、日');
  }
  if (deathTime !== null && (deathYear === null || death.month === null || death.day === null)) {
    throw new Error('填写去世时刻前，请先填写完整的卒年、月、日');
  }
  const birthComplete = birthYear !== null && birth.month !== null && birth.day !== null;
  const deathComplete = deathYear !== null && death.month !== null && death.day !== null;
  if (birthComplete && deathComplete) {
    const dateOrder = birthYear - deathYear || birth.month! - death.month! || birth.day! - death.day!;
    if (dateOrder > 0) throw new Error('卒日不能早于出生日期');
    if (dateOrder === 0 && birthTime !== null && deathTime !== null && deathTime < birthTime) {
      throw new Error('同一天去世时，卒时时刻不能早于出生时刻');
    }
  } else if (birthYear !== null && deathYear !== null && deathYear < birthYear) {
    throw new Error('卒年不能早于出生年');
  }
  return {
    name: cleanText(input?.name, '姓名', LIMITS.name, true),
    groupId,
    groupIds,
    birthYear,
    birthMonth: birth.month,
    birthDay: birth.day,
    birthTime,
    deathYear,
    deathMonth: death.month,
    deathDay: death.day,
    deathTime,
    note: cleanText(input?.note ?? '', '备注', LIMITS.note),
    status: cleanText(input?.status ?? '', '状态', LIMITS.status),
    occupation: cleanText(input?.occupation ?? '', '工作或学业', LIMITS.occupation),
    location: cleanText(input?.location ?? '', '城市', LIMITS.location),
    bio: cleanText(input?.bio ?? '', '小传', LIMITS.bio),
    cared: Boolean(input?.cared),
    ...careStyle
  };
}

export function validateRelationshipInput(input: RelationshipInput): RelationshipInput {
  const personAId = cleanText(input?.personAId, '甲', 100, true);
  const personBId = cleanText(input?.personBId, '乙', 100, true);
  if (personAId === personBId) throw new Error('关系的两端需要是两位不同的人');
  const aCallsB = cleanText(input?.aCallsB ?? '', '甲对乙的称呼', LIMITS.relationLabel);
  const bCallsA = cleanText(input?.bCallsA ?? '', '乙对甲的称呼', LIMITS.relationLabel);
  if (!aCallsB && !bCallsA) throw new Error('请至少写下一边的称呼');
  return {
    personAId,
    personBId,
    aCallsB,
    bCallsA,
    note: cleanText(input?.note ?? '', '关系小注', LIMITS.relationNote)
  };
}

const SOUND_CHOICES = new Set<string>([...REMINDER_SOUND_IDS, 'default', 'silent']);
export function cleanReminderSound(value: unknown): ReminderSoundChoice | null {
  return typeof value === 'string' && SOUND_CHOICES.has(value) ? value as ReminderSoundChoice : null;
}

const LOCAL_MINUTE_RE = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):[0-5]\d$/;

export function validateOccasionInput(
  input: OccasionInput
): Required<Pick<OccasionInput, 'personIds' | 'carePersonIds' | 'time' | 'lifeSource' | 'careLabel' | 'careIcon' | 'virtuePath' | 'virtueElement' | 'virtueScene'>> &
  Omit<OccasionInput, 'personIds' | 'carePersonIds' | 'time' | 'lifeSource' | 'careLabel' | 'careIcon' | 'virtuePath' | 'virtueElement' | 'virtueScene'> {
  if (!input || typeof input !== 'object') throw new Error('纪念日内容不完整');
  const title = cleanText(input.title, '纪念日名称', LIMITS.title, true);
  const kind = input.kind;
  if (!['birthday', 'memorial', 'other'].includes(kind)) throw new Error('请选择纪念日类型');
  const calendar = input.calendar;
  if (!['solar', 'lunar'].includes(calendar)) throw new Error('请选择历法');
  const recurrence = input.recurrence;
  if (!['yearly', 'once'].includes(recurrence)) throw new Error('请选择重复方式');
  let year: number | null = input.year === null || input.year === undefined ? null : Number(input.year);
  if (year !== null && (!Number.isInteger(year) || year < 1 || year > 9999)) throw new Error('年份不正确');
  if (recurrence === 'once' && year === null) throw new Error('请填写一次性事件的年份');
  if (recurrence === 'once' && (year! < CALENDAR_MIN_YEAR || year! > CALENDAR_MAX_YEAR)) {
    throw new Error(`年份需在 ${CALENDAR_MIN_YEAR}–${CALENDAR_MAX_YEAR} 之间`);
  }
  if (year !== null && calendar === 'lunar' && recurrence === 'yearly' && !isCalendarYearSupported(year)) {
    throw new Error(`农历年份需在 ${CALENDAR_MIN_YEAR}–${CALENDAR_MAX_YEAR} 之间`);
  }
  if (year !== null && calendar === 'lunar' && recurrence === 'yearly' && year < 1900) throw new Error('农历年份需在 1900 年之后');
  const month = Number(input.month);
  const day = Number(input.day);
  if (!Number.isInteger(month) || month < 1 || month > 12) throw new Error('月份需在 1–12 之间');
  if (!Number.isInteger(day) || day < 1 || day > 31) throw new Error('日期不正确');
  const lunarLeap = calendar === 'lunar' && Boolean(input.lunarLeap);
  const leapPolicy = input.leapPolicy === 'leap_only' ? 'leap_only' : 'regular';

  if (calendar === 'solar') {
    const max = daysInSolarMonth(year ?? 2000, month);
    if (day > max) throw new Error(`${year ?? 2000}年${month}月只有 ${max} 天`);
  } else {
    if (!lunarLeap && leapPolicy === 'leap_only') throw new Error('只有闰月生日才能选择“只在闰月庆祝”');
    if (year !== null) {
      if (!isCalendarYearSupported(year)) throw new Error(`农历年份需在 ${CALENDAR_MIN_YEAR}–${CALENDAR_MAX_YEAR} 之间`);
      const yearMonths = getLunarMonthsOfYear(year);
      const exists = yearMonths.some((item) => item.month === month && item.isLeap === lunarLeap);
      if (exists) {
        const days = getLunarMonthDays(year, month, lunarLeap);
        if (day > days) throw new Error(`${year}年${lunarLeap ? '闰' : ''}${month}月只有 ${days} 天`);
      } else if (recurrence === 'once') {
        throw new Error(`${year}年没有这个农历月份`);
      }
    } else if (day > 30) {
      throw new Error('农历日期不能超过三十');
    }
  }

  const reminderOffsetDays = Number(input.reminderOffsetDays);
  if (!Number.isInteger(reminderOffsetDays) || reminderOffsetDays < 0 || reminderOffsetDays > 31) {
    throw new Error('提前提醒天数需在 0–31 之间');
  }
  const reminderTime = input.reminderTime;
  if (typeof reminderTime !== 'string' || !TIME_RE.test(reminderTime)) throw new Error('提醒时间格式不正确');
  const time = cleanOptionalTime(input.time, '纪念日时刻');
  const rawLifeSource: unknown = input.lifeSource;
  let lifeSource: OccasionLifeSource | null = null;
  if (rawLifeSource !== null && rawLifeSource !== undefined && rawLifeSource !== '') {
    if (rawLifeSource !== 'birth' && rawLifeSource !== 'death') throw new Error('纪念日来源只能为 birth、death 或留空');
    lifeSource = rawLifeSource;
  }
  const rawIds: unknown[] = Array.isArray(input.personIds) ? [...input.personIds] : [input.personId];
  const personIds = [...new Set(rawIds.filter((value): value is string => typeof value === 'string' && Boolean(value)))];
  if (personIds.length > 2) throw new Error('一件纪念最多关联两个人');
  const rawCareIds: unknown[] = Array.isArray(input.carePersonIds) ? input.carePersonIds : [];
  const carePersonIds = [...new Set(rawCareIds.filter((value): value is string => typeof value === 'string' && Boolean(value)))];
  if (carePersonIds.some((id) => !personIds.includes(id))) throw new Error('特别关心只能从这件纪念已关联的人物里选');
  const personId = personIds[0] ?? null;
  const careStyle = cleanCareStyle(input);
  const virtue = cleanVirtueFields(input);
  return {
    title,
    kind,
    personId,
    personIds,
    carePersonIds,
    ...careStyle,
    ...virtue,
    calendar,
    recurrence,
    year,
    month,
    day,
    lunarLeap,
    leapPolicy: calendar === 'lunar' ? leapPolicy : 'regular',
    reminderEnabled: Boolean(input.reminderEnabled),
    reminderOffsetDays,
    reminderTime,
    reminderSound: cleanReminderSound(input.reminderSound),
    time,
    lifeSource,
    note: cleanText(input.note ?? '', '备注', LIMITS.occasionNote)
  };
}

export function validateTodoInput(input: TodoInput): TodoInput & { reminderAt: string | null; reminderSound: ReminderSoundChoice | null; carePersonIds: string[]; careLabel: string | null; careIcon: CareIconId | null; virtuePath: VirtuePath | null; virtueElement: VirtueElement | null; virtueScene: string | null } {
  if (!input || typeof input !== 'object') throw new Error('待办内容不完整');
  const title = cleanText(input.title, '待办事项', LIMITS.title, true);
  if (!isValidIsoDate(input.startDate) || !isValidIsoDate(input.endDate)) throw new Error('请选择有效日期');
  if (compareIso(input.startDate, input.endDate) > 0) throw new Error('结束日期不能早于开始日期');
  const [sy] = input.startDate.split('-').map(Number);
  const [ey] = input.endDate.split('-').map(Number);
  if (sy < CALENDAR_MIN_YEAR || sy > CALENDAR_MAX_YEAR || ey < CALENDAR_MIN_YEAR || ey > CALENDAR_MAX_YEAR) {
    throw new Error(`日期需在 ${CALENDAR_MIN_YEAR}–${CALENDAR_MAX_YEAR} 之间`);
  }
  const allDay = Boolean(input.allDay);
  let startTime: string | null = null;
  let endTime: string | null = null;
  if (!allDay) {
    if (typeof input.startTime !== 'string' || !TIME_RE.test(input.startTime)) throw new Error('请填写开始时间');
    if (typeof input.endTime !== 'string' || !TIME_RE.test(input.endTime)) throw new Error('请填写结束时间');
    if (input.startDate === input.endDate && input.startTime > input.endTime) throw new Error('结束时间不能早于开始时间');
    startTime = input.startTime;
    endTime = input.endTime;
  }
  const reminderLeadMinutes = Number(input.reminderLeadMinutes);
  if (!Number.isInteger(reminderLeadMinutes) || reminderLeadMinutes < 0 || reminderLeadMinutes > 10080) {
    throw new Error('提前提醒时间需在七天以内');
  }
  let reminderAt: string | null = null;
  if (input.reminderAt !== undefined && input.reminderAt !== null && input.reminderAt !== '') {
    if (typeof input.reminderAt !== 'string' || !LOCAL_MINUTE_RE.test(input.reminderAt)) throw new Error('指定提醒时刻格式不正确');
    const [date, time] = input.reminderAt.split('T');
    if (!isValidIsoDate(date)) throw new Error('指定提醒日期无效');
    if (compareIso(date, input.endDate) > 0) throw new Error('指定提醒不能晚于待办结束日期');
    if (date === input.endDate && !allDay && endTime && time > endTime) throw new Error('指定提醒不能晚于待办结束时间');
    reminderAt = input.reminderAt;
  }
  const rawCareIds: unknown[] = Array.isArray(input.carePersonIds) ? input.carePersonIds : [];
  const carePersonIds = [...new Set(rawCareIds.filter((value): value is string => typeof value === 'string' && Boolean(value)))];
  if (carePersonIds.length > 2) throw new Error('一件待办最多关联两位特别关心的人');
  const careStyle = cleanCareStyle(input);
  const virtue = cleanVirtueFields(input);
  return {
    title,
    note: cleanText(input.note ?? '', '备注', LIMITS.note),
    startDate: input.startDate,
    endDate: input.endDate,
    allDay,
    startTime,
    endTime,
    reminderEnabled: Boolean(input.reminderEnabled),
    reminderLeadMinutes,
    reminderAt,
    reminderSound: cleanReminderSound(input.reminderSound),
    cared: Boolean(input.cared),
    carePersonIds,
    ...careStyle,
    ...virtue
  };
}

export function ensureCalendarYear(year: number): void {
  if (!Number.isInteger(year) || !isCalendarYearSupported(year)) {
    throw new Error(`支持的年份为 ${CALENDAR_MIN_YEAR}–${CALENDAR_MAX_YEAR}`);
  }
}

export function yearFromDate(iso: string): number {
  const parts = parseIsoParts(iso);
  if (!parts) throw new Error('无效日期');
  return parts.year;
}
