/**
 * The zodiac is deliberately kept out of the main calendar.
 * It belongs to the quiet star chart in Settings: a slow, seasonal sky-wheel,
 * never a badge, a forecast, or a judgement about a person.
 */

export type ZodiacSignId =
  | 'aries' | 'taurus' | 'gemini'
  | 'cancer' | 'leo' | 'virgo'
  | 'libra' | 'scorpio' | 'sagittarius'
  | 'capricorn' | 'aquarius' | 'pisces';

export type ZodiacSeasonId = 'spring' | 'summer' | 'autumn' | 'winter';

export interface ZodiacSign {
  id: ZodiacSignId;
  name: string;
  /** The first degree of the house, counted clockwise from the spring equinox. */
  startDegree: number;
  season: ZodiacSeasonId;
}

export interface ZodiacSeasonGroup {
  id: ZodiacSeasonId;
  name: string;
  beginsAt: string;
  degree: number;
}

export const ZODIAC_SIGNS: readonly ZodiacSign[] = [
  { id: 'aries', name: '白羊', startDegree: 0, season: 'spring' },
  { id: 'taurus', name: '金牛', startDegree: 30, season: 'spring' },
  { id: 'gemini', name: '双子', startDegree: 60, season: 'spring' },
  { id: 'cancer', name: '巨蟹', startDegree: 90, season: 'summer' },
  { id: 'leo', name: '狮子', startDegree: 120, season: 'summer' },
  { id: 'virgo', name: '处女', startDegree: 150, season: 'summer' },
  { id: 'libra', name: '天秤', startDegree: 180, season: 'autumn' },
  { id: 'scorpio', name: '天蝎', startDegree: 210, season: 'autumn' },
  { id: 'sagittarius', name: '射手', startDegree: 240, season: 'autumn' },
  { id: 'capricorn', name: '摩羯', startDegree: 270, season: 'winter' },
  { id: 'aquarius', name: '水瓶', startDegree: 300, season: 'winter' },
  { id: 'pisces', name: '双鱼', startDegree: 330, season: 'winter' }
];

export const ZODIAC_SEASONS: readonly ZodiacSeasonGroup[] = [
  { id: 'spring', name: '春', beginsAt: '春分', degree: 0 },
  { id: 'summer', name: '夏', beginsAt: '夏至', degree: 90 },
  { id: 'autumn', name: '秋', beginsAt: '秋分', degree: 180 },
  { id: 'winter', name: '冬', beginsAt: '冬至', degree: 270 }
];

export const ZODIAC_COPY = {
  eyebrow: '星盘 · 一岁行天',
  title: '黄道十二宫',
  lede: '黄道是太阳一年间在群星之间行过的路径。自春分起，均分十二宫，每宫三十度。',
  centerTop: '黄道',
  centerBottom: '十二宫',
  note: '它只作天时与节令的观照：由春分起白羊，经夏至、秋分、冬至而还。这里不占吉凶，也不据生日替人论断。',
  seasonSuffix: '分'
} as const;
