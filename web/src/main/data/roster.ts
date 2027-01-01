import { getDayInfo, isCalendarYearSupported, lunarToSolar } from '../../shared/calendar';
import { isValidIsoDate, pad2 } from '../../shared/date';
import type { GroupInput, OccasionInput } from '../../shared/types';
import { csvCell, parseCsv, toCsv } from './csv';

export const ROSTER_HEADERS = ['姓名', '分组', '纪念类型', '历法', '日期', '重复', '备注'] as const;

export interface ParsedRosterRow {
  line: number;
  name: string;
  group: string;
  kind: 'birthday' | 'memorial' | 'other';
  calendar: 'solar' | 'lunar';
  calendarLabel: string;
  date: string;
  dateLabel: string;
  recurrence: 'yearly' | 'once';
  year: number | null;
  month: number;
  day: number;
  lunarLeap: boolean;
  leapPolicy: 'regular' | 'leap_only';
  note: string;
}

export interface ParsedRoster {
  valid: ParsedRosterRow[];
  invalid: { line: number; name: string; message: string }[];
}

const HEADER_ALIASES: Record<string, string[]> = {
  姓名: ['姓名', '名字', 'name'],
  分组: ['分组', '组别', 'group'],
  纪念类型: ['纪念类型', '类型', 'kind'],
  历法: ['历法', 'calendar'],
  日期: ['日期', '生日', '纪念日', 'date'],
  重复: ['重复', '重复方式', 'recurrence'],
  备注: ['备注', '说明', 'note']
};

function normalizeHeader(value: string): string {
  const cleaned = value.trim().toLowerCase();
  for (const [canonical, aliases] of Object.entries(HEADER_ALIASES)) {
    if (aliases.some((alias) => alias.toLowerCase() === cleaned)) return canonical;
  }
  return value.trim();
}

export function parseRosterCsv(text: string): ParsedRoster {
  const raw = parseCsv(text);
  if (raw.length < 2) throw new Error('名单至少需要表头和一行联系人');
  const headers = raw[0].map(normalizeHeader);
  for (const required of ['姓名', '日期']) {
    if (!headers.includes(required)) throw new Error(`名单缺少「${required}」列，请使用模板核对表头`);
  }
  const column = (name: string): number => headers.indexOf(name);
  const valid: ParsedRosterRow[] = [];
  const invalid: ParsedRoster['invalid'] = [];
  const seen = new Set<string>();

  for (let r = 1; r < raw.length; r++) {
    const cells = raw[r];
    const line = r + 1;
    const cell = (name: string): string => (column(name) >= 0 ? (cells[column(name)] ?? '').trim() : '');
    const name = cell('姓名');
    const group = cell('分组') || '未分组';
    const kindRaw = cell('纪念类型') || '生日';
    const calendarRaw = cell('历法') || '公历';
    const dateRaw = cell('日期');
    const recurrenceRaw = cell('重复') || '每年';
    const note = cell('备注');
    try {
      if (!name) throw new Error('姓名不能为空');
      if (name.length > 60) throw new Error('姓名不能超过 60 个字');
      if (group.length > 24) throw new Error('分组名称不能超过 24 个字');
      if (note.length > 1000) throw new Error('备注不能超过 1000 个字');
      let kind: 'birthday' | 'memorial' | 'other';
      if (/^(生日|诞辰|birthday)$/i.test(kindRaw)) kind = 'birthday';
      else if (/^(忌日|逝世纪念|memorial)$/i.test(kindRaw)) kind = 'memorial';
      else if (/^(其他|其它|纪念|事件|other)$/i.test(kindRaw)) kind = 'other';
      else throw new Error('纪念类型应填写：生日、忌日或其他');
      let recurrence: 'yearly' | 'once';
      if (/^(每年|每年一次|yearly)$/i.test(recurrenceRaw)) recurrence = 'yearly';
      else if (/^(一次|仅一次|不重复|once)$/i.test(recurrenceRaw)) recurrence = 'once';
      else throw new Error('重复方式应填写：每年或一次');
      let calendar: 'solar' | 'lunar';
      if (/^(公历|阳历|solar|gregorian)$/i.test(calendarRaw)) calendar = 'solar';
      else if (/^(农历|阴历|lunar)$/i.test(calendarRaw)) calendar = 'lunar';
      else throw new Error('历法应填写：公历或农历');

      let sourceDate = dateRaw.replace(/[年月]/g, '-').replace(/日/g, '').replace(/[./]/g, '-').trim();
      let lunarLeap = false;
      if (calendar === 'lunar') sourceDate = sourceDate.replace(/^闰\s*/, (match) => {
        lunarLeap = true;
        return '';
      });
      const pieces = sourceDate.split('-').filter(Boolean).map((piece) => Number(piece));
      let year: number | null = null;
      let month: number;
      let day: number;
      if (pieces.length === 3) [year, month, day] = pieces;
      else if (pieces.length === 2) [month, day] = pieces;
      else throw new Error('日期格式应为 YYYY-MM-DD 或 MM-DD');
      if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(day) || day < 1) {
        throw new Error('日期不正确');
      }
      if (year !== null && (!Number.isInteger(year) || year < 1900 || year > 2100)) {
        throw new Error('年份需在 1900–2100 之间');
      }
      if (recurrence === 'once' && year === null) throw new Error('只发生一次的事件需要填写完整年份');
      if (calendar === 'solar') {
        if (day > 31) throw new Error('公历日期不正确');
        if (year !== null && !isValidIsoDate(`${year}-${pad2(month)}-${pad2(day)}`)) {
          throw new Error(`${year}年没有 ${month}月${day}日`);
        }
        if (year === null && !isValidIsoDate(`2000-${pad2(month)}-${pad2(day)}`)) {
          throw new Error(`公历没有 ${month}月${day}日`);
        }
      } else {
        if (day > 30) throw new Error('农历日期不能超过三十');
        if (!lunarLeap && month === 12 && day > 30) throw new Error('农历日期不正确');
        if (lunarLeap && month === 12 && day > 30) throw new Error('农历日期不正确');
        if (year !== null) {
          if (!isCalendarYearSupported(year)) throw new Error('年份超出农历支持范围');
          const iso = lunarToSolar(year, month, day, lunarLeap);
          if (iso === null) {
            const info = lunarLeap ? `农历${year}年没有闰${month}月这个日期` : `农历${year}年${month}月没有 ${day} 日`;
            throw new Error(info);
          }
        } else if (lunarLeap && month === 12) {
          // 农历十二月不会出现闰月；其他月份由常见历法范围兜底。
          throw new Error('农历腊月没有闰月');
        }
      }
      const duplicateKey = `${name}|${group}|${kind}|${calendar}|${recurrence}|${year ?? ''}-${month}-${day}|${lunarLeap}`;
      if (seen.has(duplicateKey)) {
        invalid.push({ line, name, message: '与前一行完全重复，将跳过' });
        continue;
      }
      seen.add(duplicateKey);
      const info = calendar === 'solar' && year !== null ? getDayInfo(`${year}-${pad2(month)}-${pad2(day)}`) : null;
      const dateLabel = `${calendar === 'lunar' ? '农历' : '公历'}${lunarLeap ? '闰' : ''}${year !== null ? `${year}年` : ''}${month}月${day}日${info?.lunar ? `（${info.lunar.ganzhi}${info.lunar.zodiac}）` : ''}`;
      valid.push({
        line,
        name,
        group,
        kind,
        calendar,
        calendarLabel: calendar === 'lunar' ? '农历' : '公历',
        date: dateRaw,
        dateLabel,
        recurrence,
        year,
        month,
        day,
        lunarLeap,
        leapPolicy: lunarLeap ? 'regular' : 'regular',
        note
      });
    } catch (error) {
      invalid.push({ line, name, message: error instanceof Error ? error.message : '这一行无法读取' });
    }
  }
  return { valid, invalid };
}

export function rosterTemplateCsv(): string {
  return toCsv([
    [...ROSTER_HEADERS],
    ['林清和', '同学', '生日', '公历', '1996-04-12', '每年', '每年这一天记得问候'],
    ['周晚晴', '同学', '生日', '农历', '1998-08-15', '每年', '中秋前后的生日；日期按农历填写'],
    ['外婆', '亲人', '忌日', '农历', '2020-03-12', '每年', '忌日从这一年开始计算；年份可省略'],
    ['与阿棠初识', '故友', '纪念', '公历', '2023-09-01', '每年', '具有纪念意义的日子，年份可省略'],
    ['还书给沈老师', '故友', '其他', '公历', '2027-01-10', '一次', '只发生一次，需要填写完整日期']
  ]);
}

export function rosterImportInputs(
  row: ParsedRosterRow,
  groupId: string,
  personId: string
): { occasion: OccasionInput } {
  return {
    occasion: {
      title: row.kind === 'birthday' ? `${row.name}的生日` : row.kind === 'memorial' ? `${row.name}的忌日` : row.name,
      kind: row.kind,
      personId,
      calendar: row.calendar,
      recurrence: row.recurrence,
      year: row.year,
      month: row.month,
      day: row.day,
      lunarLeap: row.lunarLeap,
      leapPolicy: row.leapPolicy,
      reminderEnabled: row.kind === 'birthday',
      reminderOffsetDays: 0,
      reminderTime: '09:00',
      note: row.note
    }
  };
}

export function csvEscapedName(name: string): string {
  return csvCell(name);
}

/** 也接受 JSON 名单：数组对象，键名与 CSV 表头一致（也支持 name/group 等英文键）。 */
export function rosterJsonToCsv(text: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('这不是有效的 JSON 名单');
  }
  const list = Array.isArray(parsed) ? parsed : Array.isArray((parsed as { rows?: unknown })?.rows) ? (parsed as { rows: unknown[] }).rows : null;
  if (!list) throw new Error('JSON 名单应为一个数组，或包含 rows 数组');
  const maps: Record<string, string>[] = [];
  for (const [index, item] of list.entries()) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error(`JSON 名单第 ${index + 1} 项不是对象`);
    const value = item as Record<string, unknown>;
    const pick = (...keys: string[]): string => {
      for (const key of keys) {
        const found = value[key];
        if (found !== undefined && found !== null) return String(found);
      }
      return '';
    };
    const leapRaw = pick('闰月', 'lunarLeap');
    const date = pick('日期', '生日', '纪念日', 'date');
    const recurrenceRaw = pick('重复', '重复方式', 'recurrence');
    let recurrence = recurrenceRaw;
    if (/^(yearly|year|annual|annually)$/i.test(recurrenceRaw)) recurrence = '每年';
    if (/^(once|one-time|oneoff)$/i.test(recurrenceRaw)) recurrence = '一次';
    const kindRaw = pick('纪念类型', '类型', 'kind');
    let kind = kindRaw;
    if (/^(birthday|birth)$/i.test(kindRaw)) kind = '生日';
    if (/^(memorial|remembrance)$/i.test(kindRaw)) kind = '忌日';
    if (/^(other|event|anniversary)$/i.test(kindRaw)) kind = '纪念';
    let calendar = pick('历法', 'calendar');
    if (/^(solar|gregorian)$/i.test(calendar)) calendar = '公历';
    if (/^(lunar|chinese)$/i.test(calendar)) calendar = '农历';
    const isLeap = /^(true|1|是|闰)$/i.test(leapRaw);
    const dateText = isLeap && calendar === '农历' && !date.startsWith('闰') ? `闰${date}` : date;
    maps.push({
      姓名: pick('姓名', '名字', 'name'),
      分组: pick('分组', '组别', 'group'),
      纪念类型: kind,
      历法: calendar,
      日期: dateText,
      重复: recurrence,
      备注: pick('备注', '说明', 'note')
    });
  }
  return '\uFEFF' + toCsv([[...ROSTER_HEADERS], ...maps.map((row) => ROSTER_HEADERS.map((header) => row[header]))]).replace(/^\uFEFF/, '');
}
