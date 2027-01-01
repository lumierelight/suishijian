import type { Person } from './types';

export type LifeFields = Pick<Person, 'birthYear' | 'deathYear'> &
  Partial<Pick<Person, 'birthMonth' | 'birthDay' | 'birthTime' | 'deathMonth' | 'deathDay' | 'deathTime'>>;

export interface LifeMoment {
  year: number | null;
  month: number | null;
  day: number | null;
  time: string | null;
}

/** 公元前的年份在数据里记作负数，展示时写作「前 551 年」。 */
export function formatLifeYear(year: number | null | undefined): string {
  if (year === null || year === undefined || !Number.isFinite(year)) return '';
  const value = Math.trunc(year);
  return value < 0 ? `前 ${Math.abs(value)} 年` : `${value} 年`;
}

/** 生卒日期：有完整月日时写全公历日期，否则只写年份。 */
export function formatLifeDate(
  year: number | null | undefined,
  month?: number | null,
  day?: number | null
): string {
  const yearText = formatLifeYear(year);
  if (!yearText) return '';
  if (month === null || month === undefined || day === null || day === undefined) return yearText;
  return `${yearText} ${month} 月 ${day} 日`;
}

/** 生卒日期加可选时刻，例如「1996 年 4 月 12 日 · 08:30」。 */
export function formatLifeMoment(
  year: number | null | undefined,
  month?: number | null,
  day?: number | null,
  time?: string | null
): string {
  const dateText = formatLifeDate(year, month, day);
  if (!dateText) return '';
  if (month === null || month === undefined || day === null || day === undefined || !time) return dateText;
  return `${dateText} · ${time}`;
}

export function getLifeMoment(life: LifeFields, source: 'birth' | 'death'): LifeMoment {
  return source === 'birth'
    ? { year: life.birthYear, month: life.birthMonth ?? null, day: life.birthDay ?? null, time: life.birthTime ?? null }
    : { year: life.deathYear, month: life.deathMonth ?? null, day: life.deathDay ?? null, time: life.deathTime ?? null };
}

/** 生卒条：只写知道的部分，不把未知的生年误写成今年；有月日时写完整公历日期。 */
export function lifeDatesText(life: LifeFields): string {
  const { birthYear, deathYear } = life;
  if (birthYear === null && deathYear === null) return '';
  const birth = formatLifeMoment(birthYear, life.birthMonth, life.birthDay, life.birthTime);
  const death = formatLifeMoment(deathYear, life.deathMonth, life.deathDay, life.deathTime);
  if (birthYear !== null && deathYear !== null) return `${birth}—${death}`;
  if (birthYear !== null) return `生于 ${birth}`;
  return `卒于 ${death}`;
}

/**
 * 只精确到年份的年龄标注。活人按当前年份与现实年份的差，标「约」；
 * 已故者用卒年与生年的差，标「享年」。缺少年份时不推测。
 */
export function lifeAgeText(life: LifeFields, currentYear: number): string {
  const { birthYear, deathYear } = life;
  if (birthYear === null) return '';
  const age = (deathYear ?? currentYear) - birthYear;
  if (deathYear !== null) return age >= 0 ? `享年 ${age} 岁` : '';
  if (birthYear > currentYear) return '';
  return `约 ${Math.max(0, age)} 岁`;
}

/** 老版本只把生日年份放在「生日」纪念里。年龄读取优先用人物生卒年，再回落到旧数据。 */
export function lifeFromRecord(
  person: Pick<Person, 'birthYear' | 'deathYear'>,
  fallbackBirthYear?: number | null
): LifeFields {
  return {
    birthYear: person.birthYear ?? fallbackBirthYear ?? null,
    deathYear: person.deathYear ?? null
  };
}
