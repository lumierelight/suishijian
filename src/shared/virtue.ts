import type { ThemeId, VirtueElement, VirtuePath } from './types';
import { worldOf } from './themeWorld';

export type VirtueDomain = 'birthday' | 'memorial' | 'occasion' | 'todo' | 'diary';

export interface VirtueValue {
  path: VirtuePath | null;
  element: VirtueElement | null;
  scene: string | null;
}

export interface VirtueSuggestion {
  path: VirtuePath;
  element: VirtueElement;
  scene: string;
}

export interface VirtueThemeWords {
  concept: string;
  conceptOriginal: string;
  paths: Record<VirtuePath, { label: string; meaning: string; original: string }>;
}

export const VIRTUE_WORDS: Record<ThemeId, VirtueThemeWords> = {
  chinese: {
    concept: '仁',
    conceptOriginal: '',
    paths: {
      deed: { label: '知行合一', meaning: '事 · 事件与行动', original: '' },
      thought: { label: '格物致知', meaning: '思 · 思考与认识', original: '' }
    }
  },
  greek: {
    concept: '德性',
    conceptOriginal: 'ἀρετή',
    paths: {
      deed: { label: '伦理德性', meaning: '事件 · 行动与品格', original: 'ἠθικὴ ἀρετή' },
      thought: { label: '理智德性', meaning: '思考 · 认识与判断', original: 'διανοητικὴ ἀρετή' }
    }
  }
};

/** 每种场景的默认建议：只作建议，用户确认后才写入。 */
export const VIRTUE_DEFAULTS: Record<ThemeId, Record<VirtueDomain, VirtueSuggestion>> = {
  chinese: {
    birthday: { path: 'deed', element: 'fire', scene: '初度' },
    memorial: { path: 'deed', element: 'fire', scene: '追远' },
    occasion: { path: 'deed', element: 'fire', scene: '记念' },
    todo: { path: 'deed', element: 'metal', scene: '当行' },
    diary: { path: 'thought', element: 'water', scene: '澄怀' }
  },
  greek: {
    birthday: { path: 'deed', element: 'fire', scene: '出生' },
    memorial: { path: 'deed', element: 'earth', scene: '追念' },
    occasion: { path: 'deed', element: 'earth', scene: '所记' },
    todo: { path: 'deed', element: 'fire', scene: '力行' },
    diary: { path: 'thought', element: 'water', scene: '省察' }
  }
};

/** 主题自己的元素环：爱琴海四根，听竹五行。 */
export function virtueThemeElements(theme: ThemeId): VirtueElement[] {
  return worldOf(theme).elements as VirtueElement[];
}

const ELEMENT_MARKS: Record<VirtueElement, string> = { wood: '木', fire: '火', earth: '土', metal: '金', water: '水', air: '气' };
const ELEMENT_GREEK: Partial<Record<VirtueElement, string>> = { fire: 'πῦρ', air: 'ἀήρ', water: 'ὕδωρ', earth: 'γαῖα' };

export function virtueElementMark(element: VirtueElement): string {
  return ELEMENT_MARKS[element] ?? '';
}

export function virtueElementOriginal(element: VirtueElement): string {
  return ELEMENT_GREEK[element] ?? '';
}

export function virtueElementCaption(element: VirtueElement, theme: ThemeId): string {
  const original = theme === 'greek' ? virtueElementOriginal(element) : '';
  return original ? `${virtueElementMark(element)} ${original}` : virtueElementMark(element);
}

export function emptyVirtue(): VirtueValue {
  return { path: null, element: null, scene: null };
}

export function virtueWords(theme: ThemeId): VirtueThemeWords {
  return VIRTUE_WORDS[theme];
}

export function virtuePathLabel(theme: ThemeId, path: VirtuePath): string {
  return VIRTUE_WORDS[theme].paths[path].label;
}

export function virtueConceptLine(theme: ThemeId): string {
  const words = VIRTUE_WORDS[theme];
  return words.conceptOriginal ? `${words.concept} · ${words.conceptOriginal}` : words.concept;
}

export function defaultVirtue(theme: ThemeId, domain: VirtueDomain): VirtueSuggestion {
  const item = VIRTUE_DEFAULTS[theme][domain];
  return { path: item.path, element: item.element, scene: item.scene };
}

const VIRTUE_SCENES: Record<ThemeId, Record<VirtuePath, Partial<Record<VirtueElement, string[]>>>> = {
  chinese: {
    deed: {
      wood: ['初遇', '扶植', '相友', '生发', '恻隐'],
      fire: ['初度', '追远', '庆贺', '记念', '致敬', '向光'],
      earth: ['承生', '守念', '持守', '承载', '守信'],
      metal: ['当行', '决断', '收束', '践诺'],
      water: ['含哀', '体恤', '涵容', '感念', '咏怀', '萦怀']
    },
    thought: {
      wood: ['发问', '格物', '穷理', '探究'],
      fire: ['明照', '洞见', '开悟', '照见'],
      earth: ['积验', '载识', '温故', '博闻'],
      metal: ['辨析', '裁断', '条分', '别异'],
      water: ['澄怀', '返照', '观澜', '融通']
    }
  },
  greek: {
    deed: {
      fire: ['出生', '追光', '致敬', '力行', '奋起', '决意'],
      air: ['祝愿', '相语', '约言', '述怀', '结伴', '践言'],
      water: ['感念', '含哀', '体恤', '心绪', '涵容', '归藏', '哀矜'],
      earth: ['承生', '追念', '守念', '持守', '所记', '持重', '养育']
    },
    thought: {
      fire: ['洞见', '明照', '领悟', '看见', '断制'],
      air: ['辩谈', '推思', '问学', '辩证', '分理', '别同'],
      water: ['省察', '澄心', '观照', '辨情', '融贯'],
      earth: ['积验', '载识', '温故', '察往']
    }
  }
};

export interface VirtueLeaf {
  element: VirtueElement;
  scene: string;
}

export interface VirtueLeafPair {
  chinese: VirtueLeaf;
  greek: VirtueLeaf;
}

/**
 * 最小一层（具体情境词）的跨主题对位表：听竹与爱琴海一一对应，元素可以不同（如 金·当行 ↔ 火·力行）。
 * - 两侧元素与情境词都相同的是「固定对」；跨对的两侧元组互不相同，按元组判定不会歧义。
 * - 每一侧的内置词恰好出现一次；不在表内的自写词切主题时原样保留。
 * - 存储仍只是 (path, element, scene) 元组：按当前主题解析到对位侧，不改写已存数据。
 */
export const VIRTUE_LEAF_PAIRS: Record<VirtuePath, readonly VirtueLeafPair[]> = {
  deed: [
    { chinese: { element: 'wood', scene: '初遇' }, greek: { element: 'air', scene: '相语' } },
    { chinese: { element: 'wood', scene: '扶植' }, greek: { element: 'earth', scene: '养育' } },
    { chinese: { element: 'wood', scene: '相友' }, greek: { element: 'air', scene: '结伴' } },
    { chinese: { element: 'wood', scene: '生发' }, greek: { element: 'fire', scene: '奋起' } },
    { chinese: { element: 'wood', scene: '恻隐' }, greek: { element: 'water', scene: '哀矜' } },
    { chinese: { element: 'fire', scene: '初度' }, greek: { element: 'fire', scene: '出生' } },
    { chinese: { element: 'fire', scene: '追远' }, greek: { element: 'earth', scene: '追念' } },
    { chinese: { element: 'fire', scene: '庆贺' }, greek: { element: 'air', scene: '祝愿' } },
    { chinese: { element: 'fire', scene: '记念' }, greek: { element: 'earth', scene: '所记' } },
    { chinese: { element: 'fire', scene: '致敬' }, greek: { element: 'fire', scene: '致敬' } },
    { chinese: { element: 'fire', scene: '向光' }, greek: { element: 'fire', scene: '追光' } },
    { chinese: { element: 'earth', scene: '承生' }, greek: { element: 'earth', scene: '承生' } },
    { chinese: { element: 'earth', scene: '守念' }, greek: { element: 'earth', scene: '守念' } },
    { chinese: { element: 'earth', scene: '持守' }, greek: { element: 'earth', scene: '持守' } },
    { chinese: { element: 'earth', scene: '承载' }, greek: { element: 'earth', scene: '持重' } },
    { chinese: { element: 'earth', scene: '守信' }, greek: { element: 'air', scene: '约言' } },
    { chinese: { element: 'metal', scene: '当行' }, greek: { element: 'fire', scene: '力行' } },
    { chinese: { element: 'metal', scene: '决断' }, greek: { element: 'fire', scene: '决意' } },
    { chinese: { element: 'metal', scene: '收束' }, greek: { element: 'water', scene: '归藏' } },
    { chinese: { element: 'metal', scene: '践诺' }, greek: { element: 'air', scene: '践言' } },
    { chinese: { element: 'water', scene: '含哀' }, greek: { element: 'water', scene: '含哀' } },
    { chinese: { element: 'water', scene: '体恤' }, greek: { element: 'water', scene: '体恤' } },
    { chinese: { element: 'water', scene: '涵容' }, greek: { element: 'water', scene: '涵容' } },
    { chinese: { element: 'water', scene: '感念' }, greek: { element: 'water', scene: '感念' } },
    { chinese: { element: 'water', scene: '咏怀' }, greek: { element: 'air', scene: '述怀' } },
    { chinese: { element: 'water', scene: '萦怀' }, greek: { element: 'water', scene: '心绪' } }
  ],
  thought: [
    { chinese: { element: 'wood', scene: '发问' }, greek: { element: 'air', scene: '问学' } },
    { chinese: { element: 'wood', scene: '格物' }, greek: { element: 'air', scene: '辩证' } },
    { chinese: { element: 'wood', scene: '穷理' }, greek: { element: 'air', scene: '推思' } },
    { chinese: { element: 'wood', scene: '探究' }, greek: { element: 'air', scene: '辩谈' } },
    { chinese: { element: 'fire', scene: '明照' }, greek: { element: 'fire', scene: '明照' } },
    { chinese: { element: 'fire', scene: '洞见' }, greek: { element: 'fire', scene: '洞见' } },
    { chinese: { element: 'fire', scene: '开悟' }, greek: { element: 'fire', scene: '领悟' } },
    { chinese: { element: 'fire', scene: '照见' }, greek: { element: 'fire', scene: '看见' } },
    { chinese: { element: 'earth', scene: '积验' }, greek: { element: 'earth', scene: '积验' } },
    { chinese: { element: 'earth', scene: '载识' }, greek: { element: 'earth', scene: '载识' } },
    { chinese: { element: 'earth', scene: '温故' }, greek: { element: 'earth', scene: '温故' } },
    { chinese: { element: 'earth', scene: '博闻' }, greek: { element: 'earth', scene: '察往' } },
    { chinese: { element: 'metal', scene: '辨析' }, greek: { element: 'water', scene: '辨情' } },
    { chinese: { element: 'metal', scene: '裁断' }, greek: { element: 'fire', scene: '断制' } },
    { chinese: { element: 'metal', scene: '条分' }, greek: { element: 'air', scene: '分理' } },
    { chinese: { element: 'metal', scene: '别异' }, greek: { element: 'air', scene: '别同' } },
    { chinese: { element: 'water', scene: '澄怀' }, greek: { element: 'water', scene: '省察' } },
    { chinese: { element: 'water', scene: '返照' }, greek: { element: 'water', scene: '澄心' } },
    { chinese: { element: 'water', scene: '观澜' }, greek: { element: 'water', scene: '观照' } },
    { chinese: { element: 'water', scene: '融通' }, greek: { element: 'water', scene: '融贯' } }
  ]
};

function pairOfLeaf(path: VirtuePath, element: VirtueElement, scene: string): VirtueLeafPair | null {
  for (const pair of VIRTUE_LEAF_PAIRS[path]) {
    if (pair.chinese.element === element && pair.chinese.scene === scene) return pair;
    if (pair.greek.element === element && pair.greek.scene === scene) return pair;
  }
  return null;
}

/** 把存储的 (元素, 情境词) 解析成在目标主题下显示的整枚小印：内置词按对位表整枚对位（元素可换），自写词原样保留。 */
export function resolveVirtueLeaf(theme: ThemeId, path: VirtuePath, element: VirtueElement, scene: string | null | undefined): VirtueLeaf {
  const own = (scene ?? '').trim();
  if (!own) return { element, scene: '' };
  const pair = pairOfLeaf(path, element, own);
  if (!pair) return { element, scene: own };
  return { ...pair[theme] };
}

/** 同 resolveVirtueLeaf，但接收整枚小印的 path/element/scene 三元组；path 不随主题变化。 */
export function resolveVirtueValueForTheme(theme: ThemeId, value: VirtueValue): VirtueValue {
  if (!value.path || !value.element) return { ...value };
  const leaf = resolveVirtueLeaf(theme, value.path, value.element, value.scene);
  return { path: value.path, element: leaf.element, scene: leaf.scene };
}

/** 另一主题下的对位词；自写词没有对位（返回 null）；固定对两主题相同（也返回 null，表示换主题不变）。 */
export function virtueCounterpart(theme: ThemeId, path: VirtuePath, element: VirtueElement, scene: string | null | undefined): VirtueLeaf | null {
  const own = (scene ?? '').trim();
  if (!own) return null;
  const pair = pairOfLeaf(path, element, own);
  if (!pair) return null;
  const other: ThemeId = theme === 'chinese' ? 'greek' : 'chinese';
  const mine = pair[theme];
  const theirs = pair[other];
  if (mine.element === theirs.element && mine.scene === theirs.scene) return null;
  return { ...theirs };
}

export function virtueScenes(theme: ThemeId, path: VirtuePath, element: VirtueElement): string[] {
  return VIRTUE_SCENES[theme][path][element] ?? [];
}

export function defaultVirtueScene(theme: ThemeId, domain: VirtueDomain, path: VirtuePath, element: VirtueElement): string {
  const item = VIRTUE_DEFAULTS[theme][domain];
  if (item.path === path && item.element === element) return item.scene;
  return virtueScenes(theme, path, element)[0] ?? '';
}

export function virtueSceneOf(theme: ThemeId, domain: VirtueDomain, path: VirtuePath, element: VirtueElement, scene: string | null | undefined): string {
  const leaf = resolveVirtueLeaf(theme, path, element, scene);
  const own = leaf.scene.trim();
  return own || defaultVirtueScene(theme, domain, path, leaf.element);
}

/** 完整对位说明（用于 title / aria-label）；内置词会附上另一主题的对位。 */
export function virtueTitle(theme: ThemeId, domain: VirtueDomain, path: VirtuePath, element: VirtueElement, scene: string | null | undefined): string {
  const words = VIRTUE_WORDS[theme];
  const leaf = resolveVirtueLeaf(theme, path, element, scene);
  const pathWords = words.paths[path];
  const concept = words.conceptOriginal ? `${words.concept} · ${words.conceptOriginal}` : words.concept;
  const own = `${concept} › ${pathWords.label} › ${virtueElementMark(leaf.element)} · ${virtueSceneOf(theme, domain, path, leaf.element, leaf.scene)}`;
  const counterpart = leaf.scene ? virtueCounterpart(theme, path, leaf.element, leaf.scene) : null;
  if (!counterpart) return own;
  const other: ThemeId = theme === 'chinese' ? 'greek' : 'chinese';
  const otherName = other === 'chinese' ? '听竹' : '爱琴海';
  return `${own}（${otherName}：${virtuePathLabel(other, path)} › ${virtueElementMark(counterpart.element)} · ${counterpart.scene}）`;
}

/** 紧凑显示：知行合一 · 火 · 初度 / 伦理德性 · 火 · 出生；内置词按当前主题整枚对位。 */
export function virtueCompactText(theme: ThemeId, domain: VirtueDomain, path: VirtuePath, element: VirtueElement, scene: string | null | undefined): string {
  const leaf = resolveVirtueLeaf(theme, path, element, scene);
  return `${virtuePathLabel(theme, path)} · ${virtueElementMark(leaf.element)} · ${virtueSceneOf(theme, domain, path, leaf.element, leaf.scene)}`;
}

export function virtueFieldsFromRecord(record: { virtuePath?: VirtuePath | null; virtueElement?: VirtueElement | null; virtueScene?: string | null }): VirtueValue {
  return { path: record.virtuePath ?? null, element: record.virtueElement ?? null, scene: record.virtueScene ?? null };
}

export function isVirtueSet(value: VirtueValue): boolean {
  return Boolean(value.path && value.element);
}

export function domainForOccasionKind(kind: 'birthday' | 'memorial' | 'other'): VirtueDomain {
  return kind === 'birthday' ? 'birthday' : kind === 'memorial' ? 'memorial' : 'occasion';
}

export function virtueScenesForDomain(theme: ThemeId, domain: VirtueDomain, path: VirtuePath, element: VirtueElement): string[] {
  const scenes = virtueScenes(theme, path, element);
  const preferred = defaultVirtueScene(theme, domain, path, element);
  return preferred && !scenes.includes(preferred) ? [preferred, ...scenes] : scenes.length ? scenes : (preferred ? [preferred] : []);
}

