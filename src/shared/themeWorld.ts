import { getDayInfo } from './calendar';
import type { ThemeId } from './types';

/**
 * 岁时笺的「主题即世界观」底座。
 *
 * 这里只放纯数据与纯函数：Electron 主进程、渲染进程和测试都从这一份取
 * 岁时、元素、仪式与操作语汇。没有第二个“希腊补丁”词表。
 */

export type ElementKey = 'wood' | 'fire' | 'earth' | 'metal' | 'water' | 'air';
export type SeasonKey = 'spring' | 'summer' | 'autumn' | 'winter';
export type WorldRole =
  | 'person'
  | 'birthday'
  | 'memorial'
  | 'occasion'
  | 'care'
  | 'todo'
  | 'diary'
  | 'relation'
  | 'common'
  | 'memory'
  | 'settings';

export interface PhaseInfo {
  key: ElementKey;
  mark: string;
  name: string;
  greekName?: string;
  roman?: string;
  season: SeasonKey | 'all';
  seasonName: string;
  motto: string;
  note: string;
  /** 四根/五行相配之德或生活面向（编辑性对应，不是古人的统一教义）。 */
  companion: string;
  tone: string;
}

export interface RoleMeaning {
  role: WorldRole;
  label: string;
  elements: ElementKey[];
  /** 例如「水 / 智」「气 / 言谈与筹思」。 */
  caption: string;
  line: string;
}

export interface ThemeWorld {
  id: ThemeId;
  name: string;
  greekName: string;
  subtitle: string;
  kicker: string;
  hero: {
    themeTitle: string;
    quote: string;
    original: string;
    source: string;
    gloss?: string;
    /** 定场句旁的小铭。 */
    seal: string;
  };
  scene: {
    timeFigure: string;
    timeFigureGreek?: string;
    seasonFigures: Record<SeasonKey, string>;
    note: string;
    /** 希腊时序圆盘上三种时间之名（中文在前）。 */
    arc?: { chronos: string; kairos: string; aion: string; horae: string };
  };
  friendship: {
    title: string;
    greek: string;
    intro: string;
    lines: string[];
    source: string;
    names: [string, string, string];
  };
  elements: ElementKey[];
  roles: Record<WorldRole, RoleMeaning>;
  ringName: string;
  phaseNote: string;
  thresholdRule: string;
  footer: { center: string; source: string; original: string; offline: string };
  seasonLabel: Record<SeasonKey, string>;
  seasonRule: Record<SeasonKey, string>;
}

const CHINESE_PHASES: Record<string, PhaseInfo> = {
  wood: {
    key: 'wood', mark: '木', name: '木', season: 'spring', seasonName: '春 · 生',
    motto: '生', companion: '仁', tone: '青',
    note: '春气在木。草木抽芽，条达而上；《易》以生为天地之大德。木配仁，是把别人的生长也放在心上。今日不妨问一句：要让什么慢慢生长，又愿为谁留出一寸土？'
  },
  fire: {
    key: 'fire', mark: '火', name: '火', season: 'summer', seasonName: '夏 · 长',
    motto: '长', companion: '礼', tone: '赤',
    note: '夏气在火。光热外放，万物繁茂；礼让盛长有节，不至焦灼。火配礼，是让热忱有分寸地照亮彼此。今日尽情去做，也记得留一点清凉：这份热，所为何来？'
  },
  earth: {
    key: 'earth', mark: '土', name: '土', season: 'all', seasonName: '季末 · 载',
    motto: '载', companion: '信', tone: '黄',
    note: '土寄旺于四时之末。《素问》说「四时各寄治十八日」；它承上启下，不争先，却是四时得以交接的厚实。土配信，是说过的话、担过的事都落到实处。今日可问：有什么正等着我来承接？'
  },
  metal: {
    key: 'metal', mark: '金', name: '金', season: 'autumn', seasonName: '秋 · 收',
    motto: '收', companion: '义', tone: '白',
    note: '秋气在金。果实收敛，叶落归根；有所收束，才显出轮廓与分寸。金配义，是舍得放下枝头不必再留的叶，也守住该守的界限。今日检点所得，可问：何者当留，何者当舍？'
  },
  water: {
    key: 'water', mark: '水', name: '水', season: 'winter', seasonName: '冬 · 藏',
    motto: '藏', companion: '智', tone: '玄',
    note: '冬气在水。水面沉静，根须向深处；留白与蓄藏，也是生长的一部分。水配智，是在静处照见自己，不急于表态。今日慢一点，把力量收回心里，可问：此时最该看清的是什么？'
  }
};

const GREEK_PHASES: Record<string, PhaseInfo> = {
  fire: {
    key: 'fire', mark: '火', name: '火', greekName: 'πῦρ', roman: 'pyr', season: 'summer', seasonName: '夏 · 火',
    motto: '照', companion: '热望与行动', tone: '赭',
    note: '火是日光、炉火与生命的热。它向上、照亮，也会耗尽；恩培多克勒把它列为万物四根之一。火配热望与行动，是向所信之事迈出的一步。今日所向，是否值得这束光？'
  },
  air: {
    key: 'air', mark: '气', name: '气', greekName: 'ἀήρ', roman: 'aēr', season: 'spring', seasonName: '春 · 气',
    motto: '息', companion: '言谈与筹思', tone: '银',
    note: '气是天空、呼吸与风，是可见世界之间流动的余地。它让火不窒、水不滞、土不僵；也让思与言得以发生。气配言谈与筹思，是先把话说清，再把路想明。今日可问：哪些话该说，哪些念头值得慢慢养？'
  },
  water: {
    key: 'water', mark: '水', name: '水', greekName: 'ὕδωρ', roman: 'hydōr', season: 'winter', seasonName: '冬 · 水',
    motto: '流', companion: '情绪与省察', tone: '靛',
    note: '水是海潮、雨水与情绪的流动。它没有固定的形状，却能穿石载舟；赫拉克利特借河流说：万物在变，莫执着于一瞬。水配情绪与省察，是看见心里的潮汐而不被它卷走。今日可问：此刻的波澜，想告诉我什么？'
  },
  earth: {
    key: 'earth', mark: '土', name: '土', greekName: 'γαῖα', roman: 'gaîa', season: 'autumn', seasonName: '秋 · 土',
    motto: '实', companion: '记忆与扎根', tone: '金',
    note: '土是大地、石头与身体的坚实。大理石承住神庙，双脚承住每一步；变化之中，总要有可感、可靠的一处落脚。土配记忆与扎根，是把值得的人和事安放在日常里。今日可问：我正在何处落稳脚跟，又把谁记在心上？'
  }
};

export const CHINESE_RING: ElementKey[] = ['wood', 'fire', 'earth', 'metal', 'water'];
export const GREEK_RING: ElementKey[] = ['fire', 'air', 'water', 'earth'];

const CHINESE_BOUNDARIES: Record<string, ElementKey> = {
  立春: 'wood', 立夏: 'fire', 立秋: 'metal', 立冬: 'water'
};
const CHINESE_SEASON_BY_ELEMENT: Partial<Record<ElementKey, SeasonKey>> = {
  wood: 'spring', fire: 'summer', metal: 'autumn', water: 'winter'
};
/** 爱琴海按二分二至分季：春分、夏至、秋分、冬至。 */
const GREEK_SEASON_BY_BOUNDARY: Record<string, SeasonKey> = {
  春分: 'spring', 夏至: 'summer', 秋分: 'autumn', 冬至: 'winter'
};
const GREEK_ELEMENT_BY_SEASON: Record<SeasonKey, ElementKey> = {
  spring: 'air', summer: 'fire', autumn: 'earth', winter: 'water'
};

export interface SeasonalContext {
  theme: ThemeId;
  year: number;
  month: number;
  day: number;
  /** 四时中的季：听竹按四立划分，爱琴海按二分二至划分；季末土旺不改变时令季节。 */
  season: SeasonKey;
  seasonElement: ElementKey;
  phaseKey: ElementKey;
  phase: PhaseInfo;
  phases: PhaseInfo[];
  /** 上一次换季的节气：听竹为四立，爱琴海为二分二至。 */
  boundaryTerm: string;
  nextBoundaryTerm: string;
  boundaryDate: string;
  daysToBoundary: number;
  /** 中文主题：每季最后十八日由土主令。 */
  lateSeasonEarth: boolean;
  boundaryRule: string;
  tagline: string;
}

function isoToUtc(iso: string): number {
  const [year, month, day] = iso.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

function shiftIso(iso: string, delta: number): string {
  const date = new Date(isoToUtc(iso) + delta * 86_400_000);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

function boundaryAt(iso: string, theme: ThemeId): { term: string; season: SeasonKey; element: ElementKey } | null {
  const term = getDayInfo(iso)?.jieQi;
  if (!term) return null;
  if (theme === 'greek') {
    const season = GREEK_SEASON_BY_BOUNDARY[term];
    if (!season) return null;
    return { term, season, element: GREEK_ELEMENT_BY_SEASON[season] };
  }
  const element = CHINESE_BOUNDARIES[term];
  if (!element) return null;
  return { term, season: CHINESE_SEASON_BY_ELEMENT[element] ?? 'winter', element };
}

const seasonalCache = new Map<string, SeasonalContext>();

/**
 * 岁时由日期与主题实时推导，不存数据库字段。
 * - 听竹按四立分季（立春、立夏、立秋、立冬），每季最后十八日归土。
 * - 爱琴海按二分二至分季（春分、夏至、秋分、冬至），四时直接配四根。
 * 两套主题各有纪年口径，同看一本册、各说各的岁时。
 * 这些是观物与自省的编辑性文化阅读，不是运势或性格判断。
 */
export function seasonalContextFor(dateIso: string, theme: ThemeId): SeasonalContext {
  const cacheKey = `${theme}:${dateIso}`;
  const cached = seasonalCache.get(cacheKey);
  if (cached) return cached;
  const [year, month, day] = dateIso.split('-').map(Number);

  let previous: { term: string; season: SeasonKey; element: ElementKey; date: string } | null = null;
  let next: { term: string; season: SeasonKey; element: ElementKey; date: string } | null = null;
  for (let offset = 0; offset <= 200; offset += 1) {
    const iso = shiftIso(dateIso, -offset);
    const found = boundaryAt(iso, theme);
    if (found) { previous = { ...found, date: iso }; break; }
  }
  for (let offset = 1; offset <= 220; offset += 1) {
    const iso = shiftIso(dateIso, offset);
    const found = boundaryAt(iso, theme);
    if (found) { next = { ...found, date: iso }; break; }
  }

  if (!previous) {
    previous = theme === 'greek'
      ? { term: '冬至', season: 'winter', element: 'water', date: `${year - 1}-12-21` }
      : { term: '立冬', season: 'winter', element: 'water', date: `${year - 1}-11-07` };
  }
  if (!next) {
    next = theme === 'greek'
      ? { term: '春分', season: 'spring', element: 'air', date: `${year + 1}-03-20` }
      : { term: '立春', season: 'spring', element: 'wood', date: `${year + 1}-02-04` };
  }

  const season = previous.season;
  const seasonElement = previous.element;
  const nextDays = Math.round((isoToUtc(next.date) - isoToUtc(dateIso)) / 86_400_000);
  const lateSeasonEarth = theme === 'chinese' && nextDays >= 1 && nextDays <= 18;
  const phaseKey: ElementKey = lateSeasonEarth ? 'earth' : seasonElement;
  const phases = (theme === 'greek' ? GREEK_RING : CHINESE_RING)
    .map((key) => (theme === 'greek' ? GREEK_PHASES[key] : CHINESE_PHASES[key]));
  const phase = phases.find((item) => item.key === phaseKey) ?? phases[0];
  const context: SeasonalContext = {
    theme, year, month, day, season, seasonElement, phaseKey, phase, phases,
    boundaryTerm: previous.term, nextBoundaryTerm: next.term,
    boundaryDate: next.date, daysToBoundary: nextDays, lateSeasonEarth,
    boundaryRule: theme === 'greek' ? '二分二至分季，四时配四根' : '四立分季，季末十八日归土',
    tagline: theme === 'greek' ? '四时有度，各自成章' : '四时行焉，百物生焉'
  };
  seasonalCache.set(cacheKey, context);
  return context;
}

export const SEASON_LABEL: Record<SeasonKey, string> = { spring: '春', summer: '夏', autumn: '秋', winter: '冬' };

export const ELEMENT_LABEL: Record<ElementKey, string> = {
  wood: '木', fire: '火', earth: '土', metal: '金', water: '水', air: '气'
};

export const ELEMENT_VIRTUE: Record<ThemeId, Partial<Record<ElementKey, string>>> = {
  chinese: { wood: '仁', fire: '礼', earth: '信', metal: '义', water: '智' },
  greek: { fire: '热望与行动', air: '言谈与筹思', water: '情绪与省察', earth: '记忆与扎根' }
};

const chineseRoles: Record<WorldRole, RoleMeaning> = {
  person: { role: 'person', label: '人物 · 友爱', elements: ['wood'], caption: '木 / 仁', line: '木主生发，仁者爱人。人与人的相与，是让彼此慢慢长成。' },
  birthday: { role: 'birthday', label: '初度', elements: ['fire'], caption: '火 / 礼', line: '火主光与礼。初度是生命被郑重记起、向光而长的一天。' },
  memorial: { role: 'memorial', label: '追远', elements: ['fire'], caption: '火 / 礼', line: '追远不是停留在过去，而是让曾照见我们的那点火，继续照进今天。' },
  occasion: { role: 'occasion', label: '纪念', elements: ['fire'], caption: '火 / 礼', line: '以礼记之，以心念之；不让值得的日子随风散去。' },
  care: { role: 'care', label: '牵挂', elements: ['earth'], caption: '土 / 信', line: '土主承载，信主不渝。特别关心，是把一个人放进心里厚实的地方。' },
  todo: { role: 'todo', label: '日课', elements: ['metal'], caption: '金 / 义', line: '金主收束，义主合宜。日课不是把生活排满，而是分清何为当行。' },
  diary: { role: 'diary', label: '日省', elements: ['water'], caption: '水 / 智', line: '水主澄澈，智在自知。写日记，是让纷乱的心绪慢慢沉定下来。' },
  relation: { role: 'relation', label: '友道', elements: ['wood'], caption: '木 / 仁', line: '友直、友谅、友多闻；以仁相与，让关系彼此滋养。' },
  common: { role: 'common', label: '共念', elements: ['wood'], caption: '木 / 仁', line: '共同的记忆是一起长出的枝叶，不拿来计算，只拿来珍惜。' },
  memory: { role: 'memory', label: '追忆', elements: ['fire'], caption: '火 / 礼', line: '记忆如灯，不是把人留在昨天，而是把光带进今日。' },
  settings: { role: 'settings', label: '藏册', elements: ['earth'], caption: '土 / 信', line: '把册页安放稳妥，是对记忆的一点信义。' }
};

const greekRoles: Record<WorldRole, RoleMeaning> = {
  person: { role: 'person', label: '同行者', elements: ['fire', 'air', 'water', 'earth'], caption: '四根俱在', line: '一个人身上有热望，也有言谈、情绪与身体。四根不互相排斥，才构成完整的人。' },
  birthday: { role: 'birthday', label: '诞辰', elements: ['fire'], caption: '火 · 热望', line: '诞辰是生命之火被世界接住的一天；又得一日，去实践你愿成为的人。' },
  memorial: { role: 'memorial', label: '追念', elements: ['earth'], caption: '土 · 记忆', line: '追念不是紧握，而是把曾同行的人安放在记忆里，让他继续参与我们的选择。' },
  occasion: { role: 'occasion', label: '所记之事', elements: ['earth'], caption: '土 · 记忆', line: '把发生过的事记下，是对时间的一种回答。' },
  care: { role: 'care', label: '系念', elements: ['earth'], caption: '土 · 信守', line: '系念不是占有，而是在远处也愿对方好好生活。' },
  todo: { role: 'todo', label: '当行之事', elements: ['air'], caption: '气 · 筹思', line: '气是言谈与筹思。先辨明何为当行，再把话变成行动。' },
  diary: { role: 'diary', label: '心迹', elements: ['water'], caption: '水 · 情绪', line: '水是情绪与记忆的流动。写下来，不是评判它，而是看清它要说什么。' },
  relation: { role: 'relation', label: '友爱', elements: ['air'], caption: '气 · 言谈', line: '友爱在言谈与共同生活中生长；朋友是另一个自我。' },
  common: { role: 'common', label: '共忆', elements: ['earth'], caption: '土 · 同行', line: '共同走过的路，留在彼此的记忆里，不能由一张图来计量。' },
  memory: { role: 'memory', label: '记忆', elements: ['earth'], caption: '土 · 扎根', line: '记忆让有限的生命有了根，也让此刻变得可贵。' },
  settings: { role: 'settings', label: '册页', elements: ['earth'], caption: '土 · 安放', line: '把字句安放妥当，是为记忆留一处可靠的居所。' }
};

export const WORLD_ROLES: Record<ThemeId, Record<WorldRole, RoleMeaning>> = {
  chinese: chineseRoles,
  greek: greekRoles
};

export const TIME_KEEPERS: Record<ThemeId, { primary: string; secondary: string[] }> = {
  chinese: {
    primary: '羲和驭日 · 句芒、祝融、蓐收、玄冥四时守位',
    secondary: ['日晷', '圭表', '二十四节气']
  },
  greek: {
    primary: '永恒时间 · 时间之神，立在四时之环中',
    secondary: ['恰好的此刻', '四时', '天地的秩序']
  }
};

export const WORLD: Record<ThemeId, ThemeWorld> = {
  chinese: {
    id: 'chinese',
    name: '听竹',
    greekName: '',
    subtitle: '四时行焉，百物生焉',
    kicker: '听竹',
    hero: {
      themeTitle: '四时行焉，百物生焉',
      quote: '逝者如斯夫，不舍昼夜。',
      original: '',
      source: '《论语·子罕》',
      gloss: '流去的时间就像这条河，昼夜不曾停歇。',
      seal: '子在川上'
    },
    scene: {
      timeFigure: '羲和驭日 · 四时神轮',
      seasonFigures: { spring: '句芒', summer: '祝融', autumn: '蓐收', winter: '玄冥' },
      note: '日轮有度，四时成岁。'
    },
    friendship: {
      title: '友道 · 相与以仁',
      greek: '',
      intro: '三个人影，不分姓名，不问身份，只是彼此转过身来，伸手相与。',
      lines: [
        '「有朋自远方来，不亦乐乎？」——《论语·学而》',
        '「益者三友，损者三友。友直，友谅，友多闻，益矣。」——《论语·季氏》',
        '「君子和而不同。」——《论语·子路》'
      ],
      source: '《论语》',
      names: ['友直', '友谅', '友多闻']
    },
    elements: CHINESE_RING,
    roles: chineseRoles,
    ringName: '五行 · 五常',
    phaseNote: '四立分季，季末十八日由土主令；五行不测运，不为人打分。',
    thresholdRule: '春木、夏火、秋金、冬水；每季末十八日归土。',
    footer: { center: '时止则止，时行则行。', source: '《周易·艮·彖》', original: '', offline: '离线手帖 · 册页只在此机' },
    seasonLabel: { spring: '春 · 木仁', summer: '夏 · 火礼', autumn: '秋 · 金义', winter: '冬 · 水智' },
    seasonRule: { spring: '春生 · 木', summer: '夏长 · 火', autumn: '秋收 · 金', winter: '冬藏 · 水' }
  },
  greek: {
    id: 'greek',
    name: '爱琴海',
    greekName: '',
    subtitle: '四时有度，省察自身',
    kicker: '爱琴海',
    hero: {
      themeTitle: '万物皆流逝',
      quote: '万物皆流逝，无物可常驻。',
      original: 'Πάντα ῥεῖ καὶ οὐδὲν μένει.',
      source: '赫拉克利特 Ἡράκλειτος · 后世概述',
      gloss: '',
      seal: '时间之流'
    },
    scene: {
      timeFigure: '永恒时间 · 黄道时序中的时间之神',
      seasonFigures: { spring: '春气', summer: '夏火', autumn: '秋土', winter: '冬水' },
      note: '永恒时间立在黄道四时之环中；恰好的此刻，只是此刻的小印。',
      arc: { chronos: '时间之河', kairos: '恰好的此刻', aion: '永恒', horae: '四时' }
    },
    friendship: {
      title: '友爱 · 一起成为自己',
      greek: 'Φιλία',
      intro: '三个无名的轮廓彼此转身、伸手相连；友爱不是把谁供上神坛，而是愿对方因其自身而好。',
      lines: [
        '「朋友是另一个自我。」——亚里士多德《尼各马可伦理学》IX.4，1166a31–32',
        '「愿朋友好，是为朋友自身，而不是为了自己。」——亚里士多德《尼各马可伦理学》VIII.3',
        '《吕西斯》追问：我们为何爱一个人？不是占有，而是在彼此身上认出可共同追求的善。'
      ],
      source: '亚里士多德 · 柏拉图',
      names: ['愿其好', '另一个自我', '同行']
    },
    elements: GREEK_RING,
    roles: greekRoles,
    ringName: '四根 ῥιζώματα · 德性 ἀρετή',
    phaseNote: '二分二至分季：春分气、夏至火、秋分土、冬至水；四根是观物与自省的框架，不测运，不给人打分。',
    thresholdRule: '春分气、夏至火、秋分土、冬至水。',
    footer: { center: '成为你所能成为者。', source: '品达 ·《皮托竞技颂》2.72', original: 'γένοιο οἷος ἐσσὶ μαθών', offline: '离线手帖 · 册页只在此机' },
    seasonLabel: { spring: '春 · 气', summer: '夏 · 火', autumn: '秋 · 土', winter: '冬 · 水' },
    seasonRule: { spring: '春分 · 气', summer: '夏至 · 火', autumn: '秋分 · 土', winter: '冬至 · 水' }
  }
};

export function worldOf(theme: ThemeId): ThemeWorld {
  return WORLD[theme];
}

export function roleOf(theme: ThemeId, role: WorldRole): RoleMeaning {
  return WORLD_ROLES[theme][role];
}

/** 角色对应的第一元素，供色条、纹章和「此页」罗盘共用。 */
export function roleElement(theme: ThemeId, role: WorldRole): ElementKey {
  return WORLD_ROLES[theme][role].elements[0];
}

export function elementPhase(theme: ThemeId, key: ElementKey): PhaseInfo {
  const table = theme === 'greek' ? GREEK_PHASES : CHINESE_PHASES;
  return table[key] ?? (theme === 'greek' ? GREEK_PHASES.earth : CHINESE_PHASES.earth);
}

export function elementCaption(theme: ThemeId, key: ElementKey): string {
  const phase = elementPhase(theme, key);
  if (theme === 'chinese') return `${phase.name} / ${phase.companion}`;
  return `${phase.name} · ${phase.companion}`;
}

/** 供非 React 的 main 进程和纯函数使用的小替换器：{name}、{n}。 */
export function fillCopy(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));
}

export interface ThemeVoice {
  header: {
    subtitle: string;
    today: string;
    diary: string;
    people: string;
    settings: string;
    inbox: string;
    switchTheme: string;
    reminderCount: string;
    diaryTitle: string;
    peopleTitle: string;
    settingsTitle: string;
    occasions: string;
    todos: string;
    occasionsTitle: string;
    todosTitle: string;
  };
  footer: { center: string; source: string; original: string; offline: string };
  calendar: {
    eyebrow: string;
    previous: string;
    next: string;
    yearMonth: string;
    monthPicker: string;
    monthPrev: string;
    monthNext: string;
    today: string;
    diary: string;
    legendDiary: string;
    legendTodo: string;
    expand: string;
    phaseAria: string;
    dayAria: string;
  };
  day: {
    heroWeekdayPrefix: string;
    todaySeal: string;
    thisDaySentence: string;
    diaryWrite: string;
    diaryExisting: string;
    occasionHeading: string;
    occasionEmptySub: string;
    occasionSub: string;
    todoHeading: string;
    todoQuietSub: string;
    todoSub: string;
    addOccasion: string;
    addTodo: string;
    emptyOccasionTitle: string;
    emptyOccasionHint: string;
    emptyTodoTitle: string;
    emptyTodoHint: string;
    statusOpen: string;
    statusDone: string;
    statusOverdue: string;
    startMark: string;
    middleMark: string;
    endMark: string;
    relatedTo: string;
    editOccasion: string;
    editTodo: string;
    detailEyebrow: string;
    detailTitle: string;
    reminderPrefix: string;
    noReminder: string;
    allDay: string;
    countdown: string;
    annual: string;
    once: string;
    lunar: string;
    solar: string;
  };
  kinds: { birthday: string; memorial: string; other: string; birthdayMark: string; memorialMark: string; otherMark: string };
  confirm: { eyebrow: string; cancel: string; confirm: string; closeToast: string; };
  occasion: {
    eyebrow: string;
    addTitle: string;
    editTitle: string;
    nameLabel: string;
    namePlaceholder: string;
    kindLabel: string;
    calendarLabel: string;
    repeatLabel: string;
    lunar: string;
    solar: string;
    oneOff: string;
    yearly: string;
    leapTitle: string;
    leapNormal: string;
    leapExact: string;
    dateLabel: string;
    yearLabel: string;
    monthLabel: string;
    dayLabel: string;
    relatedLabel: string;
    careLegend: string;
    noteLabel: string;
    notePlaceholder: string;
    reminderLabel: string;
    reminderEnable: string;
    reminderEnableHint: string;
    reminderOffset: string;
    reminderAt: string;
    reminderSound: string;
    reminderSoundDefault: string;
    reminderHint: string;
    save: string;
    saveEdit: string;
    saving: string;
    cancel: string;
    footerNote: string;
    toastSaved: string;
    toastUpdated: string;
    deleteTitle: string;
    deleteConfirm: string;
    deleteCancel: string;
    validationName: string;
    timeLabel: string;
  };
  todo: {
    eyebrow: string;
    addTitle: string;
    editTitle: string;
    titleLabel: string;
    titlePlaceholder: string;
    careToggle: string;
    careHint: string;
    relatedLabel: string;
    relatedHint: string;
    scheduleLabel: string;
    startLabel: string;
    endLabel: string;
    daysUnits: string;
    quickOne: string;
    quickTomorrow: string;
    quickWeek: string;
    allDay: string;
    timed: string;
    startTime: string;
    endTime: string;
    timeError: string;
    reminderLabel: string;
    reminderEnable: string;
    reminderEnableHint: string;
    leadLabel: string;
    leadHint: string;
    soundLabel: string;
    soundDefault: string;
    soundSilent: string;
    noteLabel: string;
    notePlaceholder: string;
    save: string;
    saveEdit: string;
    saving: string;
    cancel: string;
    footerNote: string;
    toastSaved: string;
    toastUpdated: string;
    toastDeleted: string;
    deleteTitle: string;
    deleteBody: string;
    deleteConfirm: string;
    careFallback: string;
  };
  diary: {
    title: string;
    mark: string;
    subtitle: string;
    todayButton: string;
    writtenDays: string;
    emptyList: string;
    emptyListHint: string;
    photosUnit: string;
    photoOnly: string;
    untitled: string;
    localNote: string;
    previous: string;
    next: string;
    focus: string;
    back: string;
    close: string;
    delete: string;
    titlePlaceholder: string;
    ribbon: string;
    photoHeading: string;
    photoUnit: string;
    notePhoto: string;
    imagePlaceholder: string;
    captionPlaceholder: string;
    photoAdd: string;
    photoDelete: string;
    save: string;
    saving: string;
    savedAt: string;
    dirty: string;
    newPage: string;
    charCount: string;
    copy: string;
    saveFirst: string;
    deleteTitle: string;
    deleteBody: string;
    deleteCancel: string;
    deleteConfirm: string;
    toolLabel: string;
    noTopic: string;
    writeSomething: string;
    wordLabel: string;
    insertPhoto: string;
    quoteLabel: string;
    saveHint: string;
  };
  people: {
    modalTitle: string;
    modalEyebrow: string;
    groups: string;
    allPeople: string;
    specialCare: string;
    newGroup: string;
    careNameLabel: string;
    careNameDefault: string;
    careIconLabel: string;
    careHint: string;
    groupColorAria: string;
    groupNameLabel: string;
    groupPlaceholder: string;
    saveGroup: string;
    cancelGroup: string;
    groupTip: string;
    groupCount: string;
    peopleCount: string;
    addPerson: string;
    emptyAll: string;
    emptyGroup: string;
    emptyHint: string;
    emptyAdd: string;
    groupsCol: string;
    addPersonTitle: string;
    editPersonTitle: string;
    addPersonEyebrow: string;
    nameLabel: string;
    namePlaceholder: string;
    groupLabel: string;
    groupHint: string;
    statusLabel: string;
    statusPlaceholder: string;
    occupationLabel: string;
    occupationPlaceholder: string;
    locationLabel: string;
    locationPlaceholder: string;
    bioLabel: string;
    bioPlaceholder: string;
    shortBioLabel: string;
    shortBioPlaceholder: string;
    savePerson: string;
    saveEditPerson: string;
    saving: string;
    skipPerson: string;
    ageApprox: string;
    relationSection: string;
    relationCount: string;
    relationEmpty: string;
    addRelation: string;
    commonSection: string;
    commonHint: string;
    commonCount: string;
    linkedTodoSection: string;
    linkedTodoHint: string;
    linkedTodoCount: string;
    birthdayCount: string;
    momentsCount: string;
    detailsSection: string;
    linkedOnlyEmpty: string;
    relationAddTitle: string;
    relationEditTitle: string;
    relationNameA: string;
    relationNameB: string;
    relationAtoB: string;
    relationBtoA: string;
    relationNote: string;
    relationSave: string;
    deleteConfirmTitle: string;
    deleteConfirmEyebrow: string;
    deleteOnly: string;
    deleteWithOccasions: string;
    deleteCancel: string;
    deleteButton: string;
  };
  inbox: {
    title: string;
    eyebrow: string;
    unread: string;
    markAll: string;
    emptyTitle: string;
    emptyHint: string;
    open: string;
    close: string;
    markRead: string;
    kindOccasion: string;
    kindTodo: string;
  };
  data: {
    title: string;
    eyebrow: string;
    close: string;
    bookSection: string;
    bookName: string;
    currentVault: string;
    openFolder: string;
    counts: string;
    appearanceTitle: string;
    appearanceHint: string;
    currentTheme: string;
    switchThemeDescription: string;
    quoteHint: string;
    backupTitle: string;
    backupHint: string;
    exportButton: string;
    exportDescription: string;
    importButton: string;
    importDescription: string;
    importTitle: string;
    importEyebrow: string;
    importSummary: string;
    importConfirm: string;
    importCancel: string;
    importMerge: string;
    importReplace: string;
    importCurrent: string;
    importIncoming: string;
    importReview: string;
    importNoData: string;
    namesTitle: string;
    namesHint: string;
    chooseNames: string;
    saveTemplate: string;
    namesTitleHint: string;
    remindersTitle: string;
    soundToggle: string;
    soundToggleHint: string;
    soundDefault: string;
    soundVolume: string;
    allDayTime: string;
    tryListen: string;
    soundName: string;
    soundHint: string;
    trayToggle: string;
    trayHint: string;
    autoStartToggle: string;
    autoStartHint: string;
    widgetTitle: string;
    widgetHint: string;
    widgetToggle: string;
    widgetToggleHint: string;
    widgetPinnedToggle: string;
    widgetPinnedHint: string;
    footer: string;
    exportSuccess: string;
    templateSuccess: string;
  };
  widget: {
    brand: string;
    kicker: string;
    today: string;
    diary: string;
    cared: string;
    emptyTitle: string;
    emptyBody: string;
    diaryExists: string;
    fallbackCare: string;
    footer: string;
    open: string;
    prev: string;
    next: string;
    pin: string;
    close: string;
    aria: string;
  };
  system: {
    notificationTitle: string;
    appLabel: string;
    question: string;
    prev: string;
    next: string;
  };
  toast: {
    switchedToGreek: string;
    switchedToChinese: string;
    demoOpened: string;
    blankOpened: string;
    vaultOpened: string;
    confirmEyebrow: string;
    cancel: string;
    confirm: string;
    close: string;
  };
}

export const VOICE: Record<ThemeId, ThemeVoice> = {
  chinese: {
    header: {
      subtitle: '岁时有序，念念不忘', today: '回到今朝', diary: '日省', people: '人物与友爱', settings: '藏册与设置',
      inbox: '时音信箱', switchTheme: '去爱琴海', reminderCount: '{n} 条未读提醒', diaryTitle: '翻开日省',
      peopleTitle: '人物与友爱', settingsTitle: '藏册与设置',
      occasions: '纪念总览', todos: '待办总览', occasionsTitle: '翻阅所有念念不忘的日子', todosTitle: '翻阅正在做与已做完的事'
    },
    footer: { center: '时止则止，时行则行。', source: '《周易·艮·彖》', original: '', offline: '离线手帖 · 册页只在此机' },
    calendar: {
      eyebrow: '月历 · 小表盘', previous: '上个月', next: '下个月', yearMonth: '{year} 年 {month} 月',
      monthPicker: '行至何年？', monthPrev: '上一个月', monthNext: '下一个月', today: '今',
      diary: '记', legendDiary: '日省', legendTodo: '日课', expand: '细读此日', phaseAria: '当令',
      dayAria: '{date}，{lunar}，当令{element}，{occasions} 件纪念，{todos} 项日课，{care}，{diary}'
    },
    day: {
      heroWeekdayPrefix: '此日', todaySeal: '今', thisDaySentence: '岁在此刻，且惜今朝',
      diaryWrite: '在这一天写一篇日省', diaryExisting: '已有一页：{title}',
      occasionHeading: '此日纪念', occasionEmptySub: '此日留白，安静如常。', occasionSub: '{n} 件念念不忘', todoHeading: '此日待办', todoQuietSub: '留白，也是一种从容', todoSub: '{open} 件未竟 · {done} 件已了',
      addOccasion: '添一件', addTodo: '记一件', emptyOccasionTitle: '此日尚无纪念。', emptyOccasionHint: '把一件值得记住的事写在这里',
      emptyTodoTitle: '此日无事，且听风吟。', emptyTodoHint: '安放一件想做的事', statusOpen: '未了', statusDone: '已了', statusOverdue: '已逾期',
      startMark: '始', middleMark: '续', endMark: '终', relatedTo: '与 {names} 相关', editOccasion: '编辑纪念', editTodo: '编辑待办',
      detailEyebrow: '细读此日', detailTitle: '一日之笺', reminderPrefix: '提醒', noReminder: '不另响铃', allDay: '全天',
      countdown: '还有 {n} 天', annual: '每年', once: '仅一次', lunar: '农历', solar: '公历'
    },
    kinds: { birthday: '初度', memorial: '追远', other: '纪念', birthdayMark: '生', memorialMark: '念', otherMark: '纪' },
    confirm: { eyebrow: '请确认', cancel: '再想想', confirm: '确认', closeToast: '关闭提示' },
    occasion: {
      eyebrow: '岁时之记', addTitle: '记一件纪念', editTitle: '修订一件纪念', nameLabel: '所记何事', namePlaceholder: '例如：母亲的生日、与友人初识的日子',
      kindLabel: '是哪一种日子', calendarLabel: '依哪种历法', repeatLabel: '这份记挂如何重复', lunar: '农历', solar: '公历', oneOff: '只此一次', yearly: '年年相记',
      leapTitle: '遇上农历闰月时', leapNormal: '按平常月记', leapExact: '有闰月才记', dateLabel: '落在哪一天', yearLabel: '年', monthLabel: '月', dayLabel: '日',
      relatedLabel: '与谁有关', careLegend: '特别关心', noteLabel: '想留下的话', notePlaceholder: '记下缘由、愿望，或一句想对那一天说的话……',
      reminderLabel: '是否提前提醒', reminderEnable: '到日前提醒我', reminderEnableHint: '可提前数日提醒；提醒只在本机，安静、不联网。',
      reminderOffset: '提前天数', reminderAt: '提醒时刻', reminderSound: '提示音', reminderSoundDefault: '跟随设置', reminderHint: '错过或当时未开程序，会补入「时音信箱」。',
      save: '记入此日', saveEdit: '保存修订', saving: '落笔中…', cancel: '暂不记', footerNote: '念念不忘，必有回响。',
      toastSaved: '这一日已记入册中', toastUpdated: '这件纪念已修订', deleteTitle: '要抹去这件纪念吗？', deleteConfirm: '抹去', deleteCancel: '留住', validationName: '请写下所记之事。', timeLabel: '提醒时刻'
    },
    todo: {
      eyebrow: '日课小笺', addTitle: '记一件日课', editTitle: '修订一件日课', titleLabel: '要做的事', titlePlaceholder: '例如：整理本月读书笔记',
      careToggle: '郑重以待，标为特别关心', careHint: '设为牵挂的一件，会在月历整格淡淡着色，也提醒自己别忘却。',
      relatedLabel: '也记在谁的名下？', relatedHint: '关联后，这件事会出现在 TA 的人物页；不选则只记此日。',
      scheduleLabel: '安排在何时', startLabel: '开始', endLabel: '结束', daysUnits: '共 {n} 日', quickOne: '只此一日', quickTomorrow: '到明日', quickWeek: '七日内',
      allDay: '全天', timed: '定时', startTime: '开始时刻', endTime: '结束时刻', timeError: '结束时刻不能早于开始时刻。',
      reminderLabel: '是否到时应我', reminderEnable: '到时提醒我', reminderEnableHint: '到时由本机通知；未开程序时，下次会补入「时音信箱」。',
      leadLabel: '提前量', leadHint: '天 / 小时 / 分钟前', soundLabel: '提示音', soundDefault: '跟随设置', soundSilent: '静音，只入信箱',
      noteLabel: '边注', notePlaceholder: '需要带上的东西、做到哪一步算完成……', save: '记入此日', saveEdit: '保存修订', saving: '落笔中…', cancel: '暂不记',
      footerNote: '事有轻重缓急，也有来日方长。', toastSaved: '已记下这件事', toastUpdated: '已修订这件事', toastDeleted: '这件事已抹去',
      deleteTitle: '要抹去这件事吗？', deleteBody: '抹去后不再提醒，也不能恢复。', deleteConfirm: '抹去此条', careFallback: '特别关心'
    },
    diary: {
      title: '日省', mark: '记', subtitle: '一日一页，心事有处安放', todayButton: '回到今日这一页', writtenDays: '写过的日子', emptyList: '还没有日省', emptyListHint: '从某个想记住的日子开始吧',
      photosUnit: '{n} 图', photoOnly: '（这一页只放了照片）', untitled: '无题', localNote: '所有日省与照片只保存在这本册的 SQLite 里，不经过网络。',
      previous: '前一天', next: '后一天', focus: '静心书写', back: '回到册页', close: '合上日省', delete: '删去这一页', titlePlaceholder: '给这一天起个题目…',
      ribbon: '日新其德 · 知行合一',
      photoHeading: '这一天的影像', photoUnit: '张', notePhoto: '夹入照片', imagePlaceholder: '照片', captionPlaceholder: '为这张照片题一句话…', photoAdd: '夹入照片',
      photoDelete: '取下照片', save: '保存这一页', saving: '保存中…', savedAt: '已收好', dirty: '尚有改动未保存', newPage: '新的一页', charCount: '{n} 字', copy: '留一页空白',
      saveFirst: '先保存这一页，再夹入照片。', deleteTitle: '删去这一页日省？', deleteBody: '正文与照片会一并删去，不能恢复。', deleteCancel: '留住这页', deleteConfirm: '删去此页',
      toolLabel: '书写工具', noTopic: '（未题）', writeSomething: '在这一天写一篇日省……',
      wordLabel: '文字', insertPhoto: '夹入照片', quoteLabel: '题签', saveHint: 'Ctrl + S 保存'
    },
    people: {
      modalTitle: '人物与友爱', modalEyebrow: '人物册', groups: '分组', allPeople: '全部人物', specialCare: '特别关心', newGroup: '新分组',
      careNameLabel: '特别关心的名称', careNameDefault: '特别关心', careIconLabel: '特别关心的图标', careHint: '这里是册页的默认名称与图标；每个人物、纪念或待办可在各自的编辑页单独覆盖。改动后点“定下”。',
      groupColorAria: '分组颜色', groupNameLabel: '分组名', groupPlaceholder: '如：同事、书友、家人', saveGroup: '保存分组', cancelGroup: '作罢',
      groupTip: '每一组颜色都会成为他们在月历上的那枚圆点。分组只是归置，不必拘泥。', groupCount: '{n} 人', peopleCount: '{n} 位人物', addPerson: '添一位人物',
      emptyAll: '人物册还空着', emptyGroup: '这一组还没有人', emptyHint: '先请一位朋友入册，再把属于他/她的日子轻轻放在月历上。', emptyAdd: '添第一位人物 →', groupsCol: '分组',
      addPersonTitle: '添一位人物', editPersonTitle: '修订人物小传', addPersonEyebrow: '人物小传', nameLabel: '名字或称呼', namePlaceholder: '例如：母亲、林清和、阿棠', groupLabel: '归入哪一组', groupHint: '组色会出现在人物圆点、纪念色条与月历上。',
      statusLabel: '此刻的近况', statusPlaceholder: '例如：在杭州读书、刚换了工作、一切都好', occupationLabel: '在做的事', occupationPlaceholder: '学生 / 建筑师…', locationLabel: '所在', locationPlaceholder: '城市或远方',
      bioLabel: '人物小传', bioPlaceholder: '他/她是个怎样的人，你们怎样相识……', shortBioLabel: '几句小传', shortBioPlaceholder: '你们如何相识，或你最想记住的关于他/她的小事……', savePerson: '请入册中', saveEditPerson: '保存修订', saving: '落笔中…', skipPerson: '暂不添',
      ageApprox: '约 {n} 岁', relationSection: '彼此之间', relationCount: '{n} 段记下的关系', relationEmpty: '关系独立成笺', addRelation: '记一段关系', commonSection: '与他人的共同纪念', commonHint: '只作交集，不参与连线', commonCount: '{n} 件', linkedTodoSection: '与 {name} 有关的日课', linkedTodoHint: '{n} 件 · 从日课的关联里收来', linkedTodoCount: '{n} 件', birthdayCount: '属于 {name} 的纪念', momentsCount: '{n} 件与时日有关的纪念', detailsSection: '人物页', linkedOnlyEmpty: '眼下还没有单独属于 TA 的纪念。', relationAddTitle: '记一段关系', relationEditTitle: '修订关系', relationNameA: '甲', relationNameB: '乙', relationAtoB: '甲如何称呼乙', relationBtoA: '乙如何称呼甲', relationNote: '这段关系的小笺', relationSave: '记入册中',
      deleteConfirmTitle: '要移去“{name}”吗？', deleteConfirmEyebrow: '人物册', deleteOnly: '只移去人物', deleteWithOccasions: '连同相关纪念一并移除', deleteCancel: '再想想', deleteButton: '移去人物'
    },
    inbox: { title: '时音信箱', eyebrow: '提醒', unread: '{n} 条未读', markAll: '都看过了', emptyTitle: '信箱里很安静。', emptyHint: '到点的提醒，如果当时没有看见，会在这里等你。', open: '去看看', close: '合上信箱', markRead: '知道了', kindOccasion: '纪念提醒', kindTodo: '日课提醒' },
    data: {
      title: '藏册与设置', eyebrow: '册页安放之处', close: '合上设置', bookSection: '这本册', bookName: '岁时笺', currentVault: '当前册页', openFolder: '在文件夹中查看', counts: '{people} 位人物 · {occasions} 件纪念 · {todos} 件待办 · {groups} 组',
      appearanceTitle: '外观与气质', appearanceHint: '同一本册，两种安放方式。切换只换衣装，不改动人物、纪念、日课与日省。', currentTheme: '当前', switchThemeDescription: '切换至{name}', quoteHint: '每页一句，取自当前主题；轻点心形可收入所爱，再点下一句逐日翻读。',
      backupTitle: '备份与迁移', backupHint: '备份是一个可读的 JSON 文件，只包含这本册里的个人数据，不包含程序。', exportButton: '导出备份', exportDescription: '把现在整本册页收成一个 JSON 文件。', importButton: '从备份合入', importDescription: '先看清数量，确认之后才写入，不会悄悄覆盖。', importTitle: '合入这份备份', importEyebrow: '备份预览', importSummary: '备份里有这些内容', importConfirm: '确认合入', importCancel: '暂不合入', importMerge: '保留两边，合成一本', importReplace: '只留备份里的', importCurrent: '本册已有', importIncoming: '备份另有', importReview: '先预览，后写入。', importNoData: '这份备份里没有可合入的内容。',
      namesTitle: '从名单请人', namesHint: '用一张 CSV 或 JSON 名单，一次请入多位朋友与他们的生日。已有的人不会重复添入。', chooseNames: '选择名单并预览', saveTemplate: '保存 CSV 模板', namesTitleHint: '表头约定身份：姓名、分组、纪念类型、历法、日期、重复、备注；只有姓名、日期必填。',
      remindersTitle: '提醒与常驻', soundToggle: '到时轻响一声', soundToggleHint: '系统通知之外再播一段本机合成的小音；不需要音频文件，也不会联网。', soundDefault: '默认提示音', soundVolume: '音量', allDayTime: '全天事项提醒时刻', tryListen: '试听', soundName: '提示音名称', soundHint: '提示音说明',
      trayToggle: '关闭窗口后留在托盘', trayHint: '这样即使窗口关上，到了纪念日与待办时间仍能提醒。从托盘菜单可以真正退出。', autoStartToggle: '随 Windows 登录自动启动', autoStartHint: '开机后安静地待在托盘里，不会抢走你的注意力。',
      widgetTitle: '桌面小表盘', widgetHint: '把一张轻巧的月历留在桌面一角，随时看见今日与那些被点亮的日子。', widgetToggle: '在桌面悬浮小表盘', widgetToggleHint: '开启后另开一扇小窗；关掉主窗口它也仍在桌面陪伴。', widgetPinnedToggle: '小表盘始终置顶', widgetPinnedHint: '让它留在所有窗口上方；开启后仍可用顶栏的图钉随时放开。', footer: '岁时笺 · 版本 {version} · 离线运行 · 本地保存 · 无需 API Key', exportSuccess: '备份已导出', templateSuccess: 'CSV 模板已保存'
    },
    widget: { brand: '岁时笺', kicker: '案头小表盘', today: '今', diary: '记', cared: '牵挂', emptyTitle: '此日静好。', emptyBody: '没有要紧的纪念与日课，也不妨写一笔。', diaryExists: '这页写有日省', fallbackCare: '特别关心', footer: '愿你从容，也珍惜此刻', open: '翻开这一页', prev: '上个月', next: '下个月', pin: '置顶小表盘', close: '合上小表盘', aria: '岁时笺桌面小表盘' },
    system: { notificationTitle: '岁时笺', appLabel: '岁时笺', question: '今天，有什么想留下来的？', prev: '上个月', next: '下个月' },
    toast: { switchedToGreek: '已来到爱琴海：四时有度，四根各安其时', switchedToChinese: '已回到听竹：四时行焉，百物生焉', demoOpened: '示例册已翻开，四处看看罢', blankOpened: '空白册已起笔', vaultOpened: '已打开这本册', confirmEyebrow: '请确认', cancel: '再想想', confirm: '确认', close: '关闭提示' }
  },
  greek: {
    header: {
      subtitle: '四时有度，省察自身', today: '回到此刻', diary: '心迹', people: '友爱与人物', settings: '册页与设置',
      inbox: '时音信箱', switchTheme: '回听竹', reminderCount: '{n} 条未读提醒', diaryTitle: '翻开省察之页',
      peopleTitle: '友爱与人物', settingsTitle: '册页与设置',
      occasions: '记忆总览', todos: '当行总览', occasionsTitle: '翻阅所有被记住的日子', todosTitle: '翻阅正在行与已经行完的事'
    },
    footer: { center: '成为你所能成为者。', source: '品达 ·《皮托竞技颂》2.72', original: '愿你成为你所能成为的人。', offline: '离线手帖 · 册页只在此机' },
    calendar: {
      eyebrow: '月轮 · 时序之盘', previous: '上一月', next: '下一月', yearMonth: '{year} 年 {month} 月',
      monthPicker: '行至何年？', monthPrev: '上一月', monthNext: '下一月', today: '今',
      diary: '记', legendDiary: '心迹', legendTodo: '当行', expand: '细读此日', phaseAria: '四根当令',
      dayAria: '{date}，{lunar}，当令{element}，{occasions} 件所记，{todos} 件当行，{care}，{diary}'
    },
    day: {
      heroWeekdayPrefix: '此日', todaySeal: '今', thisDaySentence: '又得一日，去实践一生',
      diaryWrite: '在这一天写下心迹', diaryExisting: '已有一篇：{title}',
      occasionHeading: '此日所记', occasionEmptySub: '此日仍空着，等一段记忆落笔。', occasionSub: '{n} 件生命中的记忆', todoHeading: '当行之事', todoQuietSub: '留白，也是对时间的信任', todoSub: '{open} 件未行 · {done} 件已行',
      addOccasion: '记一件', addTodo: '添一事', emptyOccasionTitle: '此日尚无所记。', emptyOccasionHint: '为这一天留一项诞辰、追念或共忆',
      emptyTodoTitle: '今日没有当行之事。', emptyTodoHint: '留一点闲暇，也是一种尺度', statusOpen: '未行', statusDone: '已行', statusOverdue: '已过时',
      startMark: '始', middleMark: '续', endMark: '终', relatedTo: '与 {names} 同行', editOccasion: '修订这项所记', editTodo: '修订当行之事',
      detailEyebrow: '细读此日', detailTitle: '一日之思', reminderPrefix: '提醒', noReminder: '不另响铃', allDay: '全日',
      countdown: '还有 {n} 日', annual: '年年', once: '仅此一次', lunar: '农历', solar: '公历'
    },
    kinds: { birthday: '诞辰', memorial: '追念', other: '所记', birthdayMark: '诞', memorialMark: '念', otherMark: '记' },
    confirm: { eyebrow: '请确认', cancel: '再想想', confirm: '确认', closeToast: '关闭提示' },
    occasion: {
      eyebrow: '生命所记', addTitle: '记一件所记之事', editTitle: '修订这件所记', nameLabel: '所记何事', namePlaceholder: '例如：一位朋友的诞辰、一段值得记住的相遇',
      kindLabel: '是哪一种日子', calendarLabel: '依哪种历法', repeatLabel: '这份记念如何重复', lunar: '农历', solar: '公历', oneOff: '只此一次', yearly: '年年记起',
      leapTitle: '遇上农历闰月时', leapNormal: '按平常月记', leapExact: '有闰月才记', dateLabel: '落在哪一天', yearLabel: '年', monthLabel: '月', dayLabel: '日',
      relatedLabel: '与谁同行', careLegend: '系念', noteLabel: '想留下的话', notePlaceholder: '记下缘由、感谢，或想对这一日说的心事……',
      reminderLabel: '是否提前提醒', reminderEnable: '到日前提醒我', reminderEnableHint: '可提前提醒；只在本机安静地响，不联网、不送走你的记忆。',
      reminderOffset: '提前天数', reminderAt: '提醒时刻', reminderSound: '提示音', reminderSoundDefault: '跟随设置', reminderHint: '错过或当时未开程序，会补入「时音信箱」。',
      save: '记入此日', saveEdit: '保存修订', saving: '落笔中…', cancel: '暂不记', footerNote: '记住，是为了更好地活在今天。',
      toastSaved: '这一日已收入册中', toastUpdated: '这件所记已修订', deleteTitle: '要抹去这件所记吗？', deleteConfirm: '抹去', deleteCancel: '留住', validationName: '请写下所记之事。', timeLabel: '提醒时刻'
    },
    todo: {
      eyebrow: '当行之事', addTitle: '记一件当行之事', editTitle: '修订当行之事', titleLabel: '什么值得去做', titlePlaceholder: '例如：整理这一段阅读笔记',
      careToggle: '郑重以待，设为系念之事', careHint: '设为时时记挂的一件，会在月轮上被轻轻标亮。',
      relatedLabel: '也与谁同行？', relatedHint: '关联后，这件事会出现在 TA 的人物页；不选则只留在此日。',
      scheduleLabel: '何时去做', startLabel: '开始', endLabel: '结束', daysUnits: '共 {n} 日', quickOne: '只此一日', quickTomorrow: '到明日', quickWeek: '七日内',
      allDay: '全日', timed: '定时', startTime: '开始时刻', endTime: '结束时刻', timeError: '结束时刻不能早于开始时刻。',
      reminderLabel: '是否到时提醒', reminderEnable: '到时提醒我', reminderEnableHint: '到点由本机通知；未开程序时，下次会补入「时音信箱」。',
      leadLabel: '提前量', leadHint: '天 / 小时 / 分钟前', soundLabel: '提示音', soundDefault: '跟随设置', soundSilent: '静音，只入信箱',
      noteLabel: '边注', notePlaceholder: '需要准备什么、做到哪一步算完成……', save: '记入此日', saveEdit: '保存修订', saving: '落笔中…', cancel: '暂不记',
      footerNote: '我们由反复做合宜的事而成为合宜的人。', toastSaved: '这件当行之事已记下', toastUpdated: '已修订这件当行之事', toastDeleted: '这件当行之事已抹去',
      deleteTitle: '要抹去这件当行之事吗？', deleteBody: '抹去后不再提醒，也不能恢复。', deleteConfirm: '抹去此条', careFallback: '系念'
    },
    diary: {
      title: '心迹', mark: '省', subtitle: '省察之页，认识你自己', todayButton: '回到今日这一页', writtenDays: '留下的心迹', emptyList: '还没有写下心迹', emptyListHint: '从某个想省察的日子开始',
      photosUnit: '{n} 图', photoOnly: '（这一页只留下了影像）', untitled: '无题', localNote: '所有心迹与照片只保存在这本册的 SQLite 里，不经过网络。',
      previous: '前一日', next: '后一日', focus: '静心省察', back: '回到卷册', close: '合上心迹', delete: '删去这一页', titlePlaceholder: '给这一天一个题目…',
      ribbon: '认识你自己 · 未经省察的人生不值得过',
      photoHeading: '这一天的影像', photoUnit: '张', notePhoto: '添一张影像', imagePlaceholder: '影像', captionPlaceholder: '为这张影像写一句记忆…', photoAdd: '添一张影像',
      photoDelete: '取下影像', save: '留存这一页', saving: '留存中…', savedAt: '已留存', dirty: '尚有改动未留存', newPage: '新的一页', charCount: '{n} 字', copy: '留一页空白',
      saveFirst: '先留存这一页，再添影像。', deleteTitle: '删去这一页心迹？', deleteBody: '文字与影像会一并删去，不能恢复。', deleteCancel: '留住此页', deleteConfirm: '删去此页',
      toolLabel: '书写工具', noTopic: '（未题）', writeSomething: '在这一天写下心迹……',
      wordLabel: '文字', insertPhoto: '添一张影像', quoteLabel: '省察', saveHint: 'Ctrl + S 留存'
    },
    people: {
      modalTitle: '友爱与人物', modalEyebrow: '人物册', groups: '同行者', allPeople: '所有同行者', specialCare: '系念', newGroup: '新的一类',
      careNameLabel: '系念的名称', careNameDefault: '系念', careIconLabel: '系念的图标', careHint: '这里是全册的默认名称与图标；每个人物、纪念或待办可在各自的编辑页单独覆盖。改动后点“定下”。',
      groupColorAria: '分组颜色', groupNameLabel: '这一类叫什么', groupPlaceholder: '如：同学、同路人、旧友', saveGroup: '保存分组', cancelGroup: '暂作罢',
      groupTip: '每一组的颜色都会成为他们在月轮上的那枚圆点。分组只是相遇的缘起，不必拘泥。', groupCount: '{n} 人', peopleCount: '{n} 位同行者', addPerson: '添一位同行者',
      emptyAll: '还空着这一册同行者', emptyGroup: '这一类还没有人', emptyHint: '先记下一位同行者，再把与之相关的日子轻轻放在时序上。', emptyAdd: '添第一位同行者 →', groupsCol: '分组',
      addPersonTitle: '添一位同行者', editPersonTitle: '修订这位同行者', addPersonEyebrow: '友爱小传', nameLabel: '名字或称呼', namePlaceholder: '例如：母亲、林清和、阿棠', groupLabel: '归入哪一类', groupHint: '组色会出现在人物圆点、所记色条与月轮上。',
      statusLabel: '此刻的近况', statusPlaceholder: '例如：在苏州读书、正在写诗、一切都好', occupationLabel: '所行之事', occupationPlaceholder: '学生 / 写作者 / 建筑师…', locationLabel: '所在', locationPlaceholder: '城市或远方',
      bioLabel: '友爱小传', bioPlaceholder: '他/她是怎样的人，你们如何相遇……', shortBioLabel: '几句小传', shortBioPlaceholder: '你们如何相遇，或你最想记住的关于他/她的小事……', savePerson: '记入人物册', saveEditPerson: '保存修订', saving: '落笔中…', skipPerson: '暂不添',
      ageApprox: '约 {n} 岁', relationSection: '彼此之间', relationCount: '{n} 段系念', relationEmpty: '关系独立成笺', addRelation: '记一段关系', commonSection: '共同的记忆', commonHint: '只作交集，不参与连线', commonCount: '{n} 件', linkedTodoSection: '与 {name} 有关的当行之事', linkedTodoHint: '{n} 件 · 从当行之事里收来', linkedTodoCount: '{n} 件', birthdayCount: '属于 {name} 的所记', momentsCount: '{n} 件与时日有关', detailsSection: '同行者小传', linkedOnlyEmpty: '眼下还没有单独属于 TA 的所记。', relationAddTitle: '记一段关系', relationEditTitle: '修订关系', relationNameA: '甲', relationNameB: '乙', relationAtoB: '甲如何称呼乙', relationBtoA: '乙如何称呼甲', relationNote: '这段关系的小笺', relationSave: '记入册中',
      deleteConfirmTitle: '要移去“{name}”吗？', deleteConfirmEyebrow: '人物册', deleteOnly: '只移去人物', deleteWithOccasions: '连同相关纪念一并移除', deleteCancel: '再想想', deleteButton: '移去人物'
    },
    inbox: { title: '时音信箱', eyebrow: '提醒', unread: '{n} 条未读', markAll: '都看过了', emptyTitle: '信箱里很安静。', emptyHint: '到点的提醒，如果当时没有看见，会在这里等你。', open: '去看看', close: '合上信箱', markRead: '知道了', kindOccasion: '所记提醒', kindTodo: '当行提醒' },
    data: {
      title: '册页与设置', eyebrow: '安放这本册页', close: '合上设置', bookSection: '这本册', bookName: '岁时笺', currentVault: '当前册页', openFolder: '在文件夹中查看', counts: '{people} 位同行者 · {occasions} 件所记 · {todos} 件当行 · {groups} 类',
      appearanceTitle: '外观与气质', appearanceHint: '同一本册，两种观看世界的方式。切换只换衣装，不改动人物、所记、当行之事与心迹。', currentTheme: '此刻', switchThemeDescription: '切换至{name}', quoteHint: '每页一句，取自当前主题；轻点心形可收入所爱，再点下一句逐日翻读。',
      backupTitle: '备份与迁移', backupHint: '备份是一个可读的 JSON 文件，只包含这本册里的个人数据，不包含程序。', exportButton: '导出备份', exportDescription: '把现在整本册页收成一个 JSON 文件。', importButton: '从备份合入', importDescription: '先看清数量，确认之后才写入，不会悄悄覆盖。', importTitle: '合入这份备份', importEyebrow: '备份预览', importSummary: '备份里有这些内容', importConfirm: '确认合入', importCancel: '暂不合入', importMerge: '保留两边，合成一本', importReplace: '只留备份里的', importCurrent: '本册已有', importIncoming: '备份另有', importReview: '先预览，后写入。', importNoData: '这份备份里没有可合入的内容。',
      namesTitle: '从名单请人', namesHint: '用一张 CSV 或 JSON 名单，一次请入多位同行者与他们的诞辰。已有的人不会重复添入。', chooseNames: '选择名单并预览', saveTemplate: '保存 CSV 模板', namesTitleHint: '表头约定身份：姓名、分组、纪念类型、历法、日期、重复、备注；只有姓名、日期必填。',
      remindersTitle: '提醒与常驻', soundToggle: '到时轻响一声', soundToggleHint: '系统通知之外再播一段本机合成的小音；不需要音频文件，也不会联网。', soundDefault: '默认提示音', soundVolume: '音量', allDayTime: '全日事项提醒时刻', tryListen: '试听', soundName: '提示音名称', soundHint: '提示音说明',
      trayToggle: '关闭窗口后留在托盘', trayHint: '这样即使窗口关上，到了所记之日与当行时刻仍能提醒。从托盘菜单可以真正退出。', autoStartToggle: '随 Windows 登录自动启动', autoStartHint: '开机后安静地待在托盘里，不会抢走你的注意力。',
      widgetTitle: '桌面小表盘', widgetHint: '把一张轻巧的月轮留在桌面一角，随时看见今日与那些被点亮的日子。', widgetToggle: '在桌面悬浮小表盘', widgetToggleHint: '开启后另开一扇小窗；关掉主窗口它也仍在桌面陪伴。', widgetPinnedToggle: '小表盘始终置顶', widgetPinnedHint: '让它留在所有窗口上方；开启后仍可用顶栏的图钉随时放开。', footer: '岁时笺 · 版本 {version} · 离线运行 · 本地保存 · 无需 API Key', exportSuccess: '备份已导出', templateSuccess: 'CSV 模板已保存'
    },
    widget: { brand: '岁时笺', kicker: '案头 · 恰好的此刻', today: '今', diary: '迹', cared: '系念', emptyTitle: '此日尚静。', emptyBody: '没有要紧的所记与当行，也不妨写一笔。', diaryExists: '这页写有心迹', fallbackCare: '特别关心', footer: '又得一日，去实践一生', open: '展开此页', prev: '上一月', next: '下一月', pin: '置顶小窗', close: '合上小窗', aria: '岁时笺桌面小表盘' },
    system: { notificationTitle: '岁时笺', appLabel: '岁时笺', question: '今天，有什么想留下来的？', prev: '上一月', next: '下一月' },
    toast: { switchedToGreek: '已来到爱琴海：四时有度，四根各安其时', switchedToChinese: '已回到听竹：四时行焉，百物生焉', demoOpened: '示例册已展开，四处看看罢', blankOpened: '空册已起笔', vaultOpened: '已打开这本册', confirmEyebrow: '请确认', cancel: '再想想', confirm: '确认', close: '关闭提示' }
  }
};

export const OCCASION_TONES: Record<ThemeId, Record<'birthday' | 'memorial', string[]>> = {
  chinese: {
    birthday: [
      '「苟日新，日日新，又日新。」——《礼记·大学》',
      '初度不是又添一岁，而是又得一日去日新其德。',
      '愿新的一岁，心有清风，行有分寸，从容有常。'
    ],
    memorial: [
      '「慎终追远，民德归厚矣。」——《论语·学而》',
      '追远不是停在昨日，而是让曾照见我们的那点光，继续照进今天。',
      '记着来处，也把此刻活成值得被记起的样子。'
    ]
  },
  greek: {
    birthday: [
      '「幸福是灵魂合乎德性的活动。」——亚里士多德《尼各马可伦理学》I.7，1098a16–17',
      '诞辰不是又添一岁，而是又得一日去实践你愿成为的人。',
      '愿你在有限的日子里，把值得的事做惯，让生命成为一场真实的实践。'
    ],
    memorial: [
      '「朋友是另一个自我。」——亚里士多德《尼各马可伦理学》IX.4，1166a31–32',
      '追念不是把人留在昨日，而是让曾经同行的人继续参与今日的选择。',
      '因为终有一日要告别，此刻的同在才不是理所当然。'
    ]
  }
};

export const PEOPLE_MOTTOS: Record<ThemeId, { title: string; lines: string[] }> = {
  chinese: {
    title: WORLD.chinese.friendship.title,
    lines: WORLD.chinese.friendship.lines
  },
  greek: {
    title: WORLD.greek.friendship.title,
    lines: WORLD.greek.friendship.lines
  }
};

export const WORK_TONES: Record<ThemeId, { label: string; lines: string[] }> = {
  chinese: {
    label: '日课 · 日新其德',
    lines: [
      '「苟日新，日日新，又日新。」——《礼记·大学》',
      '「知是行之始，行是知之成。」——王阳明《传习录》',
      '日课不在做得多，而在分辨何为当行，并把写下的一小步走实。'
    ]
  },
  greek: {
    label: '当行之事 · 德性由习惯养成',
    lines: [
      '「我们由反复做合宜的事而成为合宜的人。」——亚里士多德《尼各马可伦理学》II.1',
      '实践不是把每一刻排满，而是在具体处境中辨明什么值得做。',
      '「幸福是灵魂合乎德性的活动。」——亚里士多德《尼各马可伦理学》I.7'
    ]
  }
};

export const DIARY_SEAL: Record<ThemeId, { title: string; subtitle: string; hint: string }> = {
  chinese: {
    title: '日省 · 一日一页',
    subtitle: '「吾日三省吾身。」——曾子《论语·学而》',
    hint: '春生、夏长、秋收、冬藏；此页只是你的，不必写成文章。'
  },
  greek: {
    title: '心迹 · 一日一卷',
    subtitle: '「幸福是灵魂合乎德性的活动，而且是在完整的一生中。」——亚里士多德《尼各马可伦理学》I.7，1098a15–18',
    hint: '水记情绪，气记思，火记热望，土记所行；此页只属于你，不必写成文章。'
  }
};

export const THEME_FOOTER: Record<ThemeId, { center: string; note: string }> = {
  chinese: { center: WORLD.chinese.footer.center, note: WORLD.chinese.footer.source },
  greek: { center: WORLD.greek.footer.center, note: `${WORLD.greek.footer.original} ${WORLD.greek.footer.source}` }
};

/* ------------------------------------------------------------------
 * 次级面板的语汇。主界面在 VOICE，这里收拢“进入一条关系、核对导入、
 * 补写心迹、案头小表盘”等场面，保证换主题时不是只换颜色。
 * ------------------------------------------------------------------ */

export const INBOX_EXTRA: Record<ThemeId, {
  allReadDone: string; count: string; emptying: string; intro: string; reading: string;
}> = {
  chinese: {
    allReadDone: '提醒信箱已读', count: '共 {n} 条未曾读过的提醒', emptying: '收拾中…',
    intro: '这些提醒在到点时，程序恰好没有开着。现在补给你。', reading: '读过了'
  },
  greek: {
    allReadDone: '时音已收入册中', count: '尚有 {n} 声未曾应答', emptying: '正在受理…',
    intro: '这些声音到来时，册页恰未翻开。现在把它们归还给你。', reading: '已听见'
  }
};

export const RELATIONSHIP_COPY: Record<ThemeId, {
  titleAdd: string; titleEdit: string; eyebrow: string; removeAction: string; footerNote: string;
  cancel: string; saving: string; saveNew: string; saveEdit: string;
  needTwo: string; intro: string; firstLabel: string; secondLabel: string; choose: string;
  firstAria: string; secondAria: string; swap: string; calls: string; callsAria: string; callsAriaB: string;
  placeholderA: string; placeholderB: string; copyPrev: string; suggestions: string; fill: string;
  target: string; fillOne: string; suggestHint: string; noteLabel: string; optional: string;
  noteAria: string; notePlaceholder: string; hint: string; footerNoteLong: string;
  errPeople: string; errSame: string; errNeed: string; errLong: string; errNote: string;
  savedNew: string; savedEdit: string; removed: string; confirmTitle: string; confirmBody: string;
  confirmRemove: string; fallbackA: string; fallbackB: string; ungrouped: string;
  groups: { title: string; items: string[] }[];
}> = {
  chinese: {
    titleAdd: '记一段关系', titleEdit: '修订这段关系', eyebrow: '人物册 · 彼此之间',
    removeAction: '拆去这段关系', footerNote: '关系只连两个人；共同纪念会另列一处。',
    cancel: '暂不记', saving: '落笔中…', saveNew: '记下这段关系', saveEdit: '保存修订',
    needTwo: '至少要有两位人物，才能记下彼此之间的关系。',
    intro: '写下两个人如何称呼彼此。这里的关系是一段独立的话，不会因为一起过过某个纪念日就自动生成；反过来，拆掉关系也不会影响共同纪念。',
    firstLabel: '甲 · 先定一个人', secondLabel: '乙 · 再定一个人', choose: '请选择…',
    firstAria: '关系中的第一位', secondAria: '关系中的第二位', swap: '交换甲乙与称呼',
    calls: '{a} 如何称呼 {b}', callsAria: '第一位对第二位的称呼', callsAriaB: '第二位对第一位的称呼',
    placeholderA: '例如：同窗、老师、表姐', placeholderB: '可以相同，也可以是另一种称呼',
    copyPrev: '沿用上一栏', suggestions: '称谓建议', fill: '填入：', target: '{a}对{b}',
    fillOne: '把“{item}”填入所选称呼', suggestHint: '点一个常见称谓填入上面，填入后仍可自由改写。',
    noteLabel: '关系小注', optional: '可留空', noteAria: '关系小注',
    notePlaceholder: '比如：大学同窗，后来一起做古籍修复；她总叫你“老陈”。',
    hint: '两个方向可以各写各的称呼。若只写一边，月历和关系小笺会只显示你写下的那一个。',
    footerNoteLong: '关系只连两个人；共同纪念会另列一处。',
    errPeople: '请选择关系两端的两位人物。', errSame: '关系的两端需要是两位不同的人。',
    errNeed: '请至少写下一边的称呼，例如“同窗”或“老师”。', errLong: '每边的称呼请勿超过 40 字。',
    errNote: '关系小注请勿超过 500 字。', savedNew: '这段关系已记入人物册', savedEdit: '这段关系已修订',
    removed: '这段关系已拆去', confirmTitle: '拆去这段关系？',
    confirmBody: '只会移除彼此之间的称呼、关系小注和连线；两位人物、各自的纪念以及共同纪念都留在册里。',
    confirmRemove: '拆去关系', fallbackA: '甲', fallbackB: '乙', ungrouped: '未分组',
    groups: [
      { title: '亲缘', items: ['父亲', '母亲', '爸爸', '妈妈', '哥哥', '姐姐', '弟弟', '妹妹', '外公', '外婆'] },
      { title: '同窗', items: ['同窗', '同学', '同桌', '学兄', '学姐', '师弟', '师妹'] },
      { title: '同事', items: ['同事', '同僚', '搭档', '上司', '下属'] },
      { title: '师生', items: ['老师', '恩师', '学生', '弟子'] }
    ]
  },
  greek: {
    titleAdd: '记下一段友爱', titleEdit: '修订这段友爱', eyebrow: '友爱册 · 彼此之间',
    removeAction: '拆去这段友爱', footerNote: '友爱只连起两个人；共同纪念另列一处。',
    cancel: '暂不记', saving: '落笔中…', saveNew: '记下这段友爱', saveEdit: '保存修订',
    needTwo: '至少要有两位同行者，才谈得上彼此之间的友爱。',
    intro: '写下两个人如何相称。友爱在言谈与共同生活中生长，不会因为一起经历过某个日子就自动生成；拆去一段关系，也不会抹去共同纪念。',
    firstLabel: '其一 · 先选一人', secondLabel: '其二 · 再选一人', choose: '请选择…',
    firstAria: '友爱中的第一位', secondAria: '友爱中的第二位', swap: '交换彼此与称呼',
    calls: '{a} 如何称 {b}', callsAria: '前一位对后一位的称呼', callsAriaB: '后一位对前一位的称呼',
    placeholderA: '例如：挚友、师者、同行者', placeholderB: '可以相称，也可以各有各的叫法',
    copyPrev: '沿用上一栏', suggestions: '称谓的线索', fill: '填入：', target: '{a}对{b}',
    fillOne: '把“{item}”填入所选称呼', suggestHint: '点一个称谓填入上面；它只是起点，仍可按你们自己的话改写。',
    noteLabel: '友爱小注', optional: '可留空', noteAria: '友爱小注',
    notePlaceholder: '比如：大学同窗，曾一起整理旧书；她总叫你“老陈”。',
    hint: '两个方向可以各写各的称呼。只写一边时，月历与关系小笺也只写下你们愿意留下的那一个。',
    footerNoteLong: '友爱只连起两个人；共同纪念另列一处。',
    errPeople: '请先选定友爱的两端。', errSame: '需要两位不同的同行者。',
    errNeed: '至少写下一方的称呼，例如“挚友”或“师者”。', errLong: '每边的称呼请勿超过 40 字。',
    errNote: '友爱小注请勿超过 500 字。', savedNew: '这段友爱已记入册中', savedEdit: '这段友爱已修订',
    removed: '这段友爱已拆去', confirmTitle: '拆去这段友爱？',
    confirmBody: '只会移除彼此的称呼、小注和连线；两位同行者、各自所记与共同纪念都留在册里。',
    confirmRemove: '拆去友爱', fallbackA: '其一', fallbackB: '其二', ungrouped: '未归类',
    groups: [
      { title: '亲缘', items: ['父亲', '母亲', '兄弟', '姐妹', '祖辈', '亲人'] },
      { title: '友爱', items: ['挚友', '朋友', '同伴', '知己', '故交', '同行者'] },
      { title: '同窗', items: ['同窗', '学友', '同门', '学姐', '学弟', '学妹'] },
      { title: '师者', items: ['老师', '恩师', '师者', '学生', '弟子', '引路人'] }
    ]
  }
};

export const IMPORT_COPY: Record<ThemeId, {
  labels: Record<string, string>; exportedAt: string; newCount: string; already: string;
  mergeBefore: string; mergeStrong: string; mergeAfter: string; mergeDup: string;
  rosterLines: string; newRows: string; duplicateRows: string; invalidRows: string;
  cols: string[]; added: string; duplicate: string; skipped: string; foot: string;
  backupDone: string; backupEmpty: string; rosterDone: string;
  backupTitle: string; rosterTitle: string; eyebrow: string; cancel: string; working: string;
  confirmBackup: string; none: string; importRows: string;
}> = {
  chinese: {
    labels: { groups: '分组', people: '人物', occasions: '纪念', relationships: '关系', todos: '待办', reminderDeliveries: '提醒记录', diaries: '日记', diaryImages: '日记图片' },
    exportedAt: '导出于 {date}', newCount: '新增 {n}', already: '本册已有',
    mergeBefore: '备份采用', mergeStrong: '合并', mergeAfter: '方式：本册没有的内容会添入；编号相同的条目会以备份中的版本为准。不会因为导入而删除本册现有的人物、纪念与待办。',
    mergeDup: '其中 {n} 条与现有记录编号相同，将被更新。',
    rosterLines: '共读到 {n} 行，逐行核对如下', newRows: '可添入', duplicateRows: '已有，不重复', invalidRows: '有误，会略过',
    cols: ['行', '姓名', '分组', '生日 / 纪念日', '历法', '结果'], added: '添入', duplicate: '已有', skipped: '略过',
    foot: '只添入标为“可添入”的行；已有记录与有误行都不会被改动。',
    backupDone: '已合并备份，添入 {n} 条记录', backupEmpty: '备份已核对，没有需要添入的新记录',
    rosterDone: '已请入 {people} 位人物、{occasions} 件纪念，新添 {groups} 个分组',
    backupTitle: '核对备份后再相合', rosterTitle: '核对名单后再请入', eyebrow: '导入预览',
    cancel: '先不导入', working: '整理册页中…', confirmBackup: '确认合入这些记录', none: '没有可添入的行', importRows: '请入 {n} 行'
  },
  greek: {
    labels: { groups: '类别', people: '同行者', occasions: '所记', relationships: '友爱', todos: '当行', reminderDeliveries: '时音', diaries: '心迹', diaryImages: '心迹影像' },
    exportedAt: '写于 {date}', newCount: '可添 {n}', already: '此册已有',
    mergeBefore: '这次相合采用', mergeStrong: '合入', mergeAfter: '之法：此册没有的会收入；编号相同者以备份为准。不会因导入而删去此册已有的人与事。',
    mergeDup: '其中 {n} 条与此册旧记同号，将被新记取代。',
    rosterLines: '共读到 {n} 行，逐行省察如下', newRows: '可添入', duplicateRows: '已有，不重复', invalidRows: '有误，会略过',
    cols: ['行', '姓名', '类别', '诞辰 / 所记之日', '历法', '结果'], added: '添入', duplicate: '已有', skipped: '略过',
    foot: '只请入标为“可添入”的行；已有与有误的行，都不擅动。',
    backupDone: '旧页已合入，添 {n} 条记录', backupEmpty: '旧页已核对，没有新的记录可添',
    rosterDone: '已请入 {people} 位同行者、{occasions} 件所记，新添 {groups} 个类别',
    backupTitle: '核对旧卷，再相合入', rosterTitle: '核对名册，再请入', eyebrow: '合入之前',
    cancel: '暂不合入', working: '正在整理册页…', confirmBackup: '确认合入这些记录', none: '没有可添入的行', importRows: '请入 {n} 行'
  }
};

export const WIDGET_EXTRA: Record<ThemeId, {
  months: string[]; loading: string; noVault: string; openApp: string; backToday: string;
  monthLabel: string; detailTitle: string; dayAria: string; hereTitle: string; unpin: string; diaryBadge: string;
}> = {
  chinese: {
    months: ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'],
    loading: '正在翻开册页…', noVault: '还没有打开的册页。', openApp: '打开岁时笺', backToday: '回到今天',
    monthLabel: '{year} 年 · {month}', detailTitle: '此日', dayAria: '{date}，{festival}，{care}',
    hereTitle: '这页写有日课', unpin: '取消置顶', diaryBadge: '有记'
  },
  greek: {
    months: ['一月 · Ianuarius', '二月 · Februarius', '三月 · Martius', '四月 · Aprilis', '五月 · Maius', '六月 · Iunius',
      '七月 · Iulius', '八月 · Augustus', '九月 · September', '十月 · October', '十一月 · November', '十二月 · December'],
    loading: '正在展开卷册…', noVault: '还没有展开的册页。', openApp: '展开岁时笺', backToday: '回到此刻',
    monthLabel: '{year} · {month}', detailTitle: '此在', dayAria: '{date}，{festival}，{care}',
    hereTitle: '这页写有心迹', unpin: '放开置顶', diaryBadge: '有迹'
  }
};

export const TODO_EXTRA = {
  chinese: {
    leadLabels: ['准时提醒', '提前 10 分钟', '提前 30 分钟', '提前 1 小时', '提前 2 小时', '提前 1 天', '提前 2 天', '提前 7 天'],
    errTitle: '请先写下这件待办的名字。', errLong: '待办名字请勿超过 120 字。',
    errDates: '请选择开始和结束的日期。', errOrder: '结束日期不能在开始日期之前。',
    errRange: '日期应在 1900 至 2100 年之间。', errTime: '请填写开始和结束的时间。',
    errTimeOrder: '结束时间应晚于开始时间。', errReminderAt: '请写下具体要在哪一天、哪一刻提醒。',
    removeBody: '“{title}”将从册中移除，相关提醒也会一并消失，且不能撤销。',
    relatedHintShort: '可选多人；不选则只亮这一日', relatedAria: '把待办与特别关心的人关联',
    relatePrefix: '把待办与', relateSuffix: '关联', start: '开始', end: '结束', dash: '至',
    period: '时段', periodAria: '时段类型', timeFrom: '自', timeTo: '到',
    crossDay: '跨日的事会自动出现在每一天的格子里，并在首尾两日分别标上“{start}”与“{end}”。',
    calm: '本机通知，安静而不打扰。', modeAria: '提醒时刻的计算方式', modeRelative: '按提前量',
    modeExact: '指定时刻', leadLabel: '何时提醒', exactLabel: '在此时提醒', soundLabel: '提示音',
    silent: '静音，只入信箱', optional: '可留空'
  },
  greek: {
    leadLabels: ['恰在其时', '早十分', '早半时', '早一时辰', '早两时辰', '早一日', '早两日', '早七日'],
    errTitle: '先写下这件当行之事的名目。', errLong: '当行之事的名目请勿超过 120 字。',
    errDates: '请选定开始与结束的日子。', errOrder: '结束之日不能在开始之前。',
    errRange: '日子应落在 1900 至 2100 年之间。', errTime: '请写下开始与结束的时刻。',
    errTimeOrder: '结束时刻应晚于开始时刻。', errReminderAt: '请写下要在哪一天、哪一刻相告。',
    removeBody: '“{title}”将从册中抹去，相关的时音也会散去，且不能恢复。',
    relatedHintShort: '可选多人；不选，就只管这一日', relatedAria: '把当行之事与所念的人关联',
    relatePrefix: '把此事与', relateSuffix: '相连', start: '始', end: '终', dash: '至',
    period: '时辰', periodAria: '时辰的方式', timeFrom: '自', timeTo: '至',
    crossDay: '跨日的事会出现在每一日的格子里，并在一始一终标上“{start}”与“{end}”。',
    calm: '本机轻声相告，不扰人，也不外传。', modeAria: '提醒时刻的计算方式', modeRelative: '依提前量',
    modeExact: '定一个时刻', leadLabel: '何时相告', exactLabel: '在此时相告', soundLabel: '时音',
    silent: '静音，只收入时音信箱', optional: '并非必须'
  }
} as const;

/** 左栏题签里的操作细字，也属于主题的口吻。 */
export const QUOTE_RAIL_COPY: Record<ThemeId, {
  asideAria: string; tipSwap: string; cycle: string; like: string; liked: string;
  likeTitle: string; likedTitle: string; likeToast: string; unlikeToast: string; likeError: string;
  elementGroupAria: string; practiceAria: string; end: string;
}> = {
  chinese: {
    asideAria: '题签', tipSwap: '每页可换一句', cycle: '换一句', like: '收藏', liked: '已藏',
    likeTitle: '收入心语笺', likedTitle: '从心语笺取下',
    likeToast: '这一句已收入心语笺；想常看时，它会优先出现', unlikeToast: '这一句已从心语笺取下', likeError: '心语笺未能收好',
    elementGroupAria: '点击查看今日一根', practiceAria: '{name}所应之事', end: '岁时笺 · 一岁一礼'
  },
  greek: {
    asideAria: '题签', tipSwap: '每转一次，另见一句', cycle: '换一签', like: '存念', liked: '已存念',
    likeTitle: '将此语存进心笺', likedTitle: '将此语从心笺移去',
    likeToast: '这一句已存进心笺；愿它在你需要时先浮现', unlikeToast: '这一句已从心笺移去', likeError: '这一句暂未存进心笺',
    elementGroupAria: '点选一根，读它在一天里的位置', practiceAria: '{name}所司之事', end: '时间之外，还有记得'
  }
};

/** 心迹/日省操作间的细字。希腊主题把它当作一次自我省察，而不只是换皮。 */
export const DIARY_EXTRA = {
  chinese: {
    errImageType: '请选择图片文件（JPG、PNG、WebP 等）',
    errImageSize: '原图超过 30 MB，请先在别处压缩后再存入日记',
    errImageContext: '这台电脑暂时无法处理图片',
    errImageCompressed: '压缩后的图片仍超过 5 MB，请换一张稍小的图片',
    photoAlt: '日记里的照片', photoLoading: '正在展开照片…', captionPlaceholder: '给这张照片写一句题注…',
    captionAria: '照片题注', removePhotoTitle: '取下这张照片', removePhotoAria: '取下照片', editorAria: '日记正文',
    switchTitle: '先去另一页吗？', switchBody: '这一页有还没落笔的改动。换页之前，要先把它存好吗？',
    switchConfirm: '先存好再换页', switchCancel: '留在此页',
    closeTitle: '还有未保存的改动', closeBody: '要舍弃这一页尚未保存的改动，还是回到日记继续写？',
    closeDiscard: '舍弃改动并合上', closeStay: '继续写',
    toastPhotoOnly: '这一页薄薄的，只收了几张照片',
    blankTitle: '这一页还是空白', blankBody: '什么都还没写下。要移除这一天的日记吗？',
    blankConfirm: '移除空白日记', toastBlankRemoved: '空白页已收起',
    toastSavedNew: '这一页已经妥帖收进日记册', toastSavedAgain: '这一页已经保存',
    photoAddedOne: '照片已妥善夹进这一天的日记', photoAddedMany: '{n} 张照片已夹进日记', addPhotoToastTitle: '照片已夹入',
    photoRemoveTitle: '取下这张照片？', photoRemoveBody: '照片与它的题注会从这一天的日记中移除，不能找回。',
    photoRemoveConfirm: '取下照片', toastPhotoRemoved: '照片已取下', toastCaptionSaved: '题注已写好',
    diaryRemoveTitle: '要撕去这一天的日记吗？', diaryRemoveBody: '连同标题、正文与 {n} 张照片，都会从册中移除，不能找回。',
    diaryRemoveConfirm: '撕去这一天', toastDiaryRemoved: '这一页已从日记册中移除',
    loadingPage: '正在翻到这一页…', dateAria: '选择日记日期', openCalendar: '看日历中的此日', openCalendarTitle: '合上日记，在日历里细读这一天',
    toolbarBlocksAria: '段落样式', groupBlocks: '段落', para: '正文', heading2: '标题', heading3: '小标题', quote: '引文',
    paraTitle: '正文', heading2Title: '标题（Ctrl+Alt+2）', heading3Title: '小标题（Ctrl+Alt+3）', quoteTitle: '引文',
    toolbarFormsAria: '文字格式', groupWords: '文字', bold: '加粗', italic: '斜体', code: '行内代码',
    ordered: '有序列表', bullet: '无序列表', hr: '分隔线', clear: '清除格式', undo: '撤销', redo: '重做',
    boldTitle: '加粗（Ctrl+B）', italicTitle: '斜体（Ctrl+I）', codeTitle: '行内代码（Ctrl+E）',
    orderedTitle: '有序列表（Ctrl+Shift+7）', bulletTitle: '无序列表（Ctrl+Shift+8）',
    hrTitle: '分隔线', clearTitle: '清除格式', undoTitle: '撤销（Ctrl+Z）', redoTitle: '重做（Ctrl+Shift+Z）',
    photoCaptionSavedTitle: '题注已写好'
  },
  greek: {
    errImageType: '请选一件影像（JPG、PNG、WebP 等）。',
    errImageSize: '原图超过 30 MB；请先在别处减轻它的重量，再收入心迹。',
    errImageContext: '此刻这台机器还不能展开影像。',
    errImageCompressed: '留下之后仍逾 5 MB；请换一张稍轻的影像。',
    photoAlt: '心迹里的影像', photoLoading: '正在展开影像…', captionPlaceholder: '为这张影像写一句记忆…',
    captionAria: '影像题辞', removePhotoTitle: '取下这张影像', removePhotoAria: '取下影像', editorAria: '心迹正文',
    switchTitle: '要转向另一日吗？', switchBody: '这一页还有未落笔的思与情。转向别日以前，先把它留存好吗？',
    switchConfirm: '先留存，再转向', switchCancel: '留在此页',
    closeTitle: '还有未留存的改动', closeBody: '要舍去这一页尚未留存的改动，还是回到省察，继续写下去？',
    closeDiscard: '舍去改动，合上', closeStay: '继续省察',
    toastPhotoOnly: '这一页只留下了影像，也很好。',
    blankTitle: '这一页尚未落字', blankBody: '若什么都未写下，就让这一天仍保持空白吗？',
    blankConfirm: '收起空白页', toastBlankRemoved: '未落字的一页，已轻轻收起',
    toastSavedNew: '这一页心迹已经留存；愿省察使你更接近你自己。',
    toastSavedAgain: '这一页心迹已留存，成为你可以回望的一日。',
    photoAddedOne: '这一张影像已添入这一日的心迹', photoAddedMany: '{n} 张影像已添入这一日的心迹', addPhotoToastTitle: '影像已添入',
    photoRemoveTitle: '要取下这张影像吗？', photoRemoveBody: '影像与它的题辞会从这一日的心迹中移去，不能复得。',
    photoRemoveConfirm: '取下影像', toastPhotoRemoved: '影像已取下；记忆仍在文字里。', toastCaptionSaved: '为影像写下的字，已留存',
    diaryRemoveTitle: '要抹去这一日的心迹吗？', diaryRemoveBody: '连同题目、文字与 {n} 张影像，都会从卷册中抹去，不能复得。',
    diaryRemoveConfirm: '抹去这一页', toastDiaryRemoved: '这一页心迹已从卷册中抹去',
    loadingPage: '正在翻开这一页心迹…', dateAria: '选择省察日期', openCalendar: '看日历中的此日', openCalendarTitle: '合上心迹，在日历里细读这一天',
    toolbarBlocksAria: '行文次第', groupBlocks: '章法', para: '行文', heading2: '章题', heading3: '节题', quote: '引语',
    paraTitle: '行文，如日常言语', heading2Title: '章题（Ctrl+Alt+2）', heading3Title: '节题（Ctrl+Alt+3）', quoteTitle: '引语，借前贤之声',
    toolbarFormsAria: '炼字与修辞', groupWords: '辞采', bold: '着重', italic: '斜意', code: '文码',
    ordered: '次第', bullet: '列点', hr: '分界', clear: '还素', undo: '回笔', redo: '复笔',
    boldTitle: '着重（Ctrl+B）', italicTitle: '斜意（Ctrl+I）', codeTitle: '文码（Ctrl+E）',
    orderedTitle: '次第排列（Ctrl+Shift+7）', bulletTitle: '并列列点（Ctrl+Shift+8）',
    hrTitle: '画一道分界', clearTitle: '还素，只留下文字', undoTitle: '回笔（Ctrl+Z）', redoTitle: '复笔（Ctrl+Shift+Z）',
    photoCaptionSavedTitle: '影像题辞已留存'
  }
} as const;

/**
 * 主进程也会看见的字：通知、托盘、系统对话框与错误。
 * 渲染层不直接 import Electron，主进程也不该另写一套主题 if。
 */
export interface MainCopy {
  reminder: {
    occasionToday: string;
    occasionAhead: string;
    todoExact: string;
    todoDueAllDay: string;
    todoDueNow: string;
    todoDueDays: string;
    todoDueHours: string;
    todoDueMinutes: string;
  };
  tray: {
    tooltip: string;
    open: string;
    today: string;
    widget: string;
    quit: string;
  };
  dialog: {
    chooseVault: string;
    openVault: string;
    openVaultFilter: string;
    exportBackup: string;
    exportBackupName: string;
    exportBackupFilter: string;
    chooseBackup: string;
    backupFilter: string;
    chooseRoster: string;
    rosterFilter: string;
    saveRosterTemplate: string;
    rosterTemplateName: string;
    rosterTemplateFilter: string;
  };
  window: {
    background: string;
    overlay: string;
    symbols: string;
    widgetTitle: string;
  };
  error: {
    noVault: string;
    vaultOccupied: string;
    cannotOpen: string;
    readFailed: string;
    staleBackupImport: string;
    staleRosterImport: string;
    missingVault: string;
  };
}

export const MAIN_COPY: Record<ThemeId, MainCopy> = {
  chinese: {
    reminder: {
      occasionToday: '今日是「{title}」，宜记于心。',
      occasionAhead: '还有 {n} 日，便是「{title}」；且先把这一日放在心上。',
      todoExact: '「{title}」到了你指定的时刻。',
      todoDueAllDay: '「{title}」今日应当了结。',
      todoDueNow: '「{title}」到时辰了。',
      todoDueDays: '「{title}」还有 {n} 日到期。',
      todoDueHours: '「{title}」将在 {n} 小时后到期。',
      todoDueMinutes: '「{title}」将在 {n} 分钟后到期。'
    },
    tray: {
      tooltip: '岁时笺 · 岁时有序',
      open: '展开岁时笺',
      today: '回到今朝',
      widget: '案头小表盘',
      quit: '合上岁时笺'
    },
    dialog: {
      chooseVault: '选择册页安放之处',
      openVault: '翻起已有的册',
      openVaultFilter: '岁时笺册页',
      exportBackup: '收存备份',
      exportBackupName: '岁时笺备份-{date}.json',
      exportBackupFilter: '岁时笺 JSON 备份',
      chooseBackup: '选择要合入的备份',
      backupFilter: '岁时笺 JSON 备份',
      chooseRoster: '选择名单（CSV 或 JSON）',
      rosterFilter: '名单文书',
      saveRosterTemplate: '保存名单样例',
      rosterTemplateName: '岁时笺名单样例.csv',
      rosterTemplateFilter: 'CSV 名单样例'
    },
    window: { background: '#f2ecdf', overlay: '#f2ecdf', symbols: '#574939', widgetTitle: '岁时笺 · 案头小表盘' },
    error: {
      noVault: '还没有打开的册页。',
      vaultOccupied: '这个位置已经有一本《岁时笺》。请从“翻开已有册页”进入，或另择一处。',
      cannotOpen: '无法翻起这本册页：{detail}',
      readFailed: '上次打开的册页无法读取。',
      staleBackupImport: '这次合入已失效，请重新选择备份。',
      staleRosterImport: '这次请入已失效，请重新选择名单。',
      missingVault: '上次打开的册页不在原来的位置了。请重新翻开已有册页，或在下方新建一本。'
    }
  },
  greek: {
    reminder: {
      occasionToday: '今日所记「{title}」，正落在你眼前；愿你不只记得日子，也记得它为何重要。',
      occasionAhead: '还有 {n} 日，便是「{title}」；先在心中为它留一处位置。',
      todoExact: '你为「{title}」指定的时刻已至。',
      todoDueAllDay: '「{title}」今日应当了结。',
      todoDueNow: '「{title}」的时辰已至。',
      todoDueDays: '「{title}」还有 {n} 日，正待你实践。',
      todoDueHours: '「{title}」将在 {n} 小时后到来。',
      todoDueMinutes: '「{title}」将在 {n} 分钟后到来。'
    },
    tray: {
      tooltip: '岁时笺 · 认识你自己',
      open: '展开岁时笺',
      today: '回到此刻',
      widget: '案头小表盘',
      quit: '合上岁时笺'
    },
    dialog: {
      chooseVault: '选择卷册安放之处',
      openVault: '展开已有的卷册',
      openVaultFilter: '岁时笺卷册',
      exportBackup: '收存备份',
      exportBackupName: '岁时笺心迹备份-{date}.json',
      exportBackupFilter: '岁时笺 JSON 备份',
      chooseBackup: '选择要合入的旧卷',
      backupFilter: '岁时笺 JSON 备份',
      chooseRoster: '选择同行者名册（CSV 或 JSON）',
      rosterFilter: '名册文书',
      saveRosterTemplate: '保存同行者名册样例',
      rosterTemplateName: '岁时笺同行者名册样例.csv',
      rosterTemplateFilter: 'CSV 名册样例'
    },
    window: { background: '#eaf2fa', overlay: '#edf4fa', symbols: '#20465c', widgetTitle: '岁时笺 · 案头小表盘' },
    error: {
      noVault: '还没有展开的卷册。',
      vaultOccupied: '这个位置已有一卷《岁时笺》。请从“展开已有的卷册”进入，或另择一处。',
      cannotOpen: '无法展开这卷册页：{detail}',
      readFailed: '上次展开的册页无法读取。',
      staleBackupImport: '这次合入已失效，请重新选择旧卷。',
      staleRosterImport: '这次请入已失效，请重新选择名册。',
      missingVault: '上次展开的卷册不在原处了。请重新展开已有卷册，或在下方新启一卷。'
    }
  }
};

export interface WelcomeCopy {
  coverMark: string;
  coverYear: string;
  coverTitle: string;
  coverVerse: string[];
  coverBottomLeft: string;
  coverSeal: string;
  coverBottomRight: string;
  kicker: string;
  title: string;
  lead: string;
  errorTitle: string;
  errorNote: string;
  themeLabel: string;
  themeHint: string;
  themeCurrent: string;
  themeSwitch: string;
  themeOptions: Record<ThemeId, { seal: string; name: string; subtitle: string }>;
  demoTitle: string;
  demoBody: string;
  demoSeal: string;
  demoArrow: string;
  blankSeal: string;
  blankTitle: string;
  blankBody: string;
  blankArrow: string;
  divider: string;
  openExisting: string;
  directoryLabel: string;
  change: string;
  privacy: string;
  footer: string;
  opening: string;
}

export const WELCOME_COPY: Record<ThemeId, WelcomeCopy> = {
  chinese: {
    coverMark: '岁序 · 听竹',
    coverYear: '丙午 · 又一年',
    coverTitle: '岁时笺',
    coverVerse: ['春生夏长，秋收冬藏。', '把想念的人、要做的事，', '安放在属于他们的日子里。'],
    coverBottomLeft: '一岁一礼',
    coverSeal: '笺',
    coverBottomRight: '一寸欢喜',
    kicker: '一本属于你的岁时手帖',
    title: '从哪一页开始？',
    lead: '日历、初度、追远、日课与日省都收在同一本册里。个人册页独立保存，程序只是那只可以传下去的空白本子。',
    errorTitle: '上一本册未能打开',
    errorNote: '原文件没有被改动。你可以在下方重新开卷或打开另一本。',
    themeLabel: '先择一种看世界的方式',
    themeHint: '这里只换外衣与口气；已经写下的册页不会更改。',
    themeCurrent: '当前',
    themeSwitch: '换上',
    themeOptions: {
      chinese: { seal: '竹', name: '听竹', subtitle: '四时五行 · 日省吾身' },
      greek: { seal: '岁', name: '爱琴海', subtitle: '四根四德 · 认识你自己' }
    },
    demoTitle: '以听竹例卷开卷',
    demoBody: '八位虚构故人、四时纪念、数件日课与一页日省。先走走看，随时可以重新开始。',
    demoSeal: '竹',
    demoArrow: '入卷 →',
    blankSeal: '素',
    blankTitle: '新建空白册',
    blankBody: '不预置任何人物与初度，从你自己的第一件重要小事写起。',
    blankArrow: '起笔 →',
    divider: '或',
    openExisting: '翻开已有的册',
    directoryLabel: '新册存放处',
    change: '更换',
    privacy: '全部资料只保存在本机。册页与程序分开存放，可单独备份或带走。',
    footer: '岁时笺 · 听竹 · 本地优先，安静陪伴',
    opening: '正在开卷…'
  },
  greek: {
    coverMark: '时 · 岁月',
    coverYear: '又一日 · 亦是一生',
    coverTitle: '岁时笺',
    coverVerse: ['万物皆流逝，', '把所爱、所行、所省，', '安放在值得记住的此刻。'],
    coverBottomLeft: '认识你自己',
    coverSeal: '岁',
    coverBottomRight: '成为你所能成为者',
    kicker: '一本关于时间、友爱与省察的手帖',
    title: '从哪一处开始？',
    lead: '历法、诞辰、追念、当行之事与心迹都收在同一卷册里。册页归你，程序只是那只可以传下去的空白卷册。',
    errorTitle: '上一卷册页未能展开',
    errorNote: '原文件未被改动。你可以在下方重新启卷，或展开另一卷。',
    themeLabel: '先择一种看世界的方式',
    themeHint: '这里只换外衣与口气；已经写下的卷册不会更改。',
    themeCurrent: '当前',
    themeSwitch: '换上',
    themeOptions: {
      chinese: { seal: '竹', name: '听竹', subtitle: '四时五行 · 日省吾身' },
      greek: { seal: '岁', name: '爱琴海', subtitle: '四根四德 · 认识你自己' }
    },
    demoTitle: '以爱琴海例卷开卷',
    demoBody: '八位虚构同行者、诞辰与追念、几件当行之事，还有一页心迹。先走走看，随时可以重新开始。',
    demoSeal: '岁',
    demoArrow: '启卷 →',
    blankSeal: '初',
    blankTitle: '新启空白卷册',
    blankBody: '不预置任何同行者与诞辰，从你自己的第一件重要小事写起。',
    blankArrow: '落笔 →',
    divider: '或',
    openExisting: '展开已有的卷册',
    directoryLabel: '新卷安放处',
    change: '改换',
    privacy: '全部资料只保存在本机。卷册与程序分开存放，可单独备份或带走。',
    footer: '岁时笺 · 爱琴海 · 离线手帖，归于此刻',
    opening: '正在展卷…'
  }
};
