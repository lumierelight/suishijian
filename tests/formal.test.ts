import test from 'node:test';
import assert from 'node:assert/strict';
import { QUOTES, THEME_COPY, quoteForDay } from '../src/renderer/theme';
import {
  CHINESE_RING, DIARY_EXTRA, GREEK_RING, IMPORT_COPY, INBOX_EXTRA, MAIN_COPY,
  QUOTE_RAIL_COPY, RELATIONSHIP_COPY, SEASON_LABEL, THEME_FOOTER, TIME_KEEPERS, TODO_EXTRA, VOICE,
  WELCOME_COPY, WIDGET_EXTRA, seasonalContextFor
} from '../src/renderer/themeCulture';
import { sanitizeDiaryHtml } from '../src/main/data/vault';
import { Vault } from '../src/main/data/vault';
import { seedDemo } from '../src/main/data/seed';
import { ZODIAC_COPY, ZODIAC_SEASONS, ZODIAC_SIGNS } from '../src/shared/zodiac';

test('正式版双主题：题签语录各有取材、编号唯一，收藏句会轮换出现', () => {
  const chinese = QUOTES.chinese;
  const greek = QUOTES.greek;
  assert.ok(chinese.length >= 30, '中文题签应有不少于三十句');
  assert.ok(greek.length >= 25, '希腊题签应有不少于二十五句');
  assert.ok(chinese.some((quote) => /孔子|《论语》/.test(`${quote.author}${quote.source}`)));
  assert.ok(chinese.some((quote) => /王维|苏轼|陶渊明/.test(quote.author)));
  assert.ok(greek.some((quote) => quote.author.includes('赫拉克利特')));
  assert.ok(greek.some((quote) => quote.author.includes('亚里士多德')));
  assert.ok(greek.every((quote) => quote.original.trim().length > 0 && quote.text.trim().length > 0));
  const allIds = [...chinese, ...greek].map((quote) => quote.id);
  assert.equal(new Set(allIds).size, allIds.length);
  const ordinary = quoteForDay('greek', [], 0);
  assert.ok(greek.some((quote) => quote.id === ordinary.id));
  const next = quoteForDay('greek', [], 1);
  assert.notEqual(next.id, ordinary.id);
  const favorite = greek[greek.length - 1].id;
  assert.equal(quoteForDay('greek', [favorite], 0).id, favorite);
});

test('正式版文化层：五行与四根各自完整，希腊主题以中文题签为骨、原词为参照', () => {
  assert.deepEqual(CHINESE_RING, ['wood', 'fire', 'earth', 'metal', 'water']);
  assert.deepEqual(GREEK_RING, ['fire', 'air', 'water', 'earth']);
  assert.equal(Object.keys(SEASON_LABEL).length, 4);
  assert.ok(seasonalContextFor('2026-04-12', 'chinese').phases.length === 5);
  const greek = seasonalContextFor('2026-12-30', 'greek');
  assert.equal(greek.phases.length, 4);
  assert.equal(greek.tagline, '四时有度，各自成章');
  assert.ok(TIME_KEEPERS.greek.secondary.every((item) => !/\p{Script=Greek}/u.test(item)));
  assert.ok(THEME_COPY.chinese.subtitle && THEME_COPY.greek.subtitle);
});

test('黄道星盘只属于设置里的星图：十二宫按春分起顺时针排布，名称全为中文且不用星座字符', () => {
  assert.equal(ZODIAC_SIGNS.length, 12);
  assert.deepEqual(
    ZODIAC_SIGNS.map((sign) => sign.startDegree),
    Array.from({ length: 12 }, (_, index) => index * 30)
  );
  assert.deepEqual(
    ZODIAC_SIGNS.map((sign) => sign.name),
    ['白羊', '金牛', '双子', '巨蟹', '狮子', '处女', '天秤', '天蝎', '射手', '摩羯', '水瓶', '双鱼']
  );
  assert.deepEqual(ZODIAC_SEASONS.map((season) => season.beginsAt), ['春分', '夏至', '秋分', '冬至']);
  for (const value of [ZODIAC_COPY.title, ZODIAC_COPY.lede, ZODIAC_COPY.note]) {
    assert.ok(value.trim().length > 0);
    assert.doesNotMatch(value, /[\u2648-\u2653\p{Script=Greek}\p{Extended_Pictographic}]/u, '星盘文案不应混入星座字符、希腊文或 emoji');
  }
  const bySeason = ZODIAC_SEASONS.map((season) => ZODIAC_SIGNS.filter((sign) => sign.season === season.id).map((sign) => sign.name));
  assert.deepEqual(bySeason, [['白羊', '金牛', '双子'], ['巨蟹', '狮子', '处女'], ['天秤', '天蝎', '射手'], ['摩羯', '水瓶', '双鱼']]);
});

test('正式版时令：听竹按四立分季，爱琴海按二分二至分季，四时仍配四根', () => {
  assert.equal(seasonalContextFor('2026-03-20', 'greek').boundaryTerm, '春分');
  assert.equal(seasonalContextFor('2026-06-21', 'greek').boundaryTerm, '夏至');
  assert.equal(seasonalContextFor('2026-09-23', 'greek').boundaryTerm, '秋分');
  assert.equal(seasonalContextFor('2026-12-22', 'greek').boundaryTerm, '冬至');
  assert.deepEqual(
    ['2026-03-20', '2026-06-21', '2026-09-23', '2026-12-23'].map((iso) => seasonalContextFor(iso, 'greek').phaseKey),
    ['air', 'fire', 'earth', 'water']
  );
  const greekBefore = seasonalContextFor('2026-12-21', 'greek');
  assert.equal(greekBefore.boundaryTerm, '秋分', '冬至之前，爱琴海仍是秋分之后');
  assert.equal(greekBefore.phaseKey, 'earth');
  assert.equal(greekBefore.nextBoundaryTerm, '冬至');
  assert.equal(seasonalContextFor('2026-12-22', 'greek').boundaryTerm, '冬至');
  assert.equal(seasonalContextFor('2026-12-31', 'greek').boundaryTerm, '冬至');
  assert.equal(seasonalContextFor('2026-12-21', 'chinese').boundaryTerm, '立冬');
  assert.equal(seasonalContextFor('2026-12-31', 'chinese').boundaryTerm, '立冬');
  assert.equal(seasonalContextFor('2026-07-01', 'greek').boundaryTerm, '夏至');
  assert.equal(seasonalContextFor('2026-07-01', 'greek').phaseKey, 'fire', '夏至之后由气转火');
  assert.equal(seasonalContextFor('2026-07-01', 'chinese').boundaryTerm, '立夏');
  assert.deepEqual(
    ['2026-03-20', '2026-06-21', '2026-09-23', '2026-12-23'].map((iso) => seasonalContextFor(iso, 'chinese').phaseKey),
    ['wood', 'fire', 'metal', 'water']
  );
  const greekPhases = seasonalContextFor('2026-12-23', 'greek').phases;
  assert.deepEqual(greekPhases.map((phase) => phase.mark), ['火', '气', '水', '土']);
  assert.deepEqual(
    greekPhases.map((phase) => phase.greekName),
    ['πῦρ', 'ἀήρ', 'ὕδωρ', 'γαῖα'],
    '四根各带希腊原词：只在概念处出现，不是整页改用希腊文'
  );
  const greekQuote = QUOTES.greek[0];
  assert.match(greekQuote.original, /\p{Script=Greek}/u, '爱琴海每日一句仍有希腊原文可对照');
  assert.ok(greekQuote.text.trim().length > 0, '希腊原句下面保留中文译文');
});

test('正式版日记：排版白名单与编辑器一致，旧日记的段落和换行可继续读回', () => {
  const rich = '<h2>大标题</h2><h3>小标题</h3><blockquote><p>引文</p></blockquote>'
    + '<p><strong>加粗</strong><em>斜体</em><code>代码</code></p><ol><li><p>一</p></li><li><p>二</p></li></ol>'
    + '<ul><li><p>甲</p></li></ul><hr><p><br></p>';
  assert.equal(sanitizeDiaryHtml(rich), rich);
  assert.equal(sanitizeDiaryHtml('<p>旧日第一行<br>第二行</p>'), '<p>旧日第一行<br>第二行</p>');
  assert.equal(sanitizeDiaryHtml('<p style="color:red" onclick="bad()">旧文</p>'), '<p>旧文</p>');
  assert.equal(sanitizeDiaryHtml('<h2><script>run()</script>题</h2>'), '<h2>题</h2>');
  assert.equal(sanitizeDiaryHtml('<iframe src="https://x">框</iframe><p>后文</p>'), '框<p>后文</p>');
});

function leafStrings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(leafStrings);
  if (value && typeof value === 'object') return Object.values(value).flatMap(leafStrings);
  return [];
}

function sameShape(left: unknown, right: unknown, trail = 'root'): void {
  assert.equal(typeof left, typeof right, `${trail} 的类型应一致`);
  if (Array.isArray(left) && Array.isArray(right)) {
    assert.equal(left.length, right.length, `${trail} 的长度应一致`);
    left.forEach((item, index) => sameShape(item, right[index], `${trail}[${index}]`));
    return;
  }
  if (left && right && typeof left === 'object' && typeof right === 'object') {
    assert.deepEqual(Object.keys(left).sort(), Object.keys(right).sort(), `${trail} 的键应一致`);
    for (const key of Object.keys(left)) {
      sameShape((left as Record<string, unknown>)[key], (right as Record<string, unknown>)[key], `${trail}.${key}`);
    }
  }
}

test('正式迭代：两套主题语汇键位完整、无空文案，希腊主题的核心字眼已换过', () => {
  const tables = [
    ['VOICE', VOICE], ['MAIN_COPY', MAIN_COPY], ['WELCOME_COPY', WELCOME_COPY],
    ['QUOTE_RAIL_COPY', QUOTE_RAIL_COPY],
    ['IMPORT_COPY', IMPORT_COPY], ['WIDGET_EXTRA', WIDGET_EXTRA],
    ['INBOX_EXTRA', INBOX_EXTRA], ['TODO_EXTRA', TODO_EXTRA], ['DIARY_EXTRA', DIARY_EXTRA],
    ['THEME_FOOTER', THEME_FOOTER]
  ] as const;
  for (const [name, table] of tables) {
    sameShape(table.chinese, table.greek, name);
    for (const value of leafStrings(table.greek)) assert.ok(value.trim().length > 0, `${name} 的希腊文案不应留空`);
  }
  assert.ok(leafStrings(RELATIONSHIP_COPY.greek).every((value) => value.trim().length > 0));
  assert.equal(VOICE.chinese.header.diary, '日省');
  assert.equal(VOICE.greek.header.diary, '心迹');
  assert.notEqual(VOICE.greek.occasion.addTitle, VOICE.chinese.occasion.addTitle);
  assert.notEqual(VOICE.greek.todo.addTitle, VOICE.chinese.todo.addTitle);
  assert.notEqual(VOICE.greek.diary.focus, VOICE.chinese.diary.focus);
  assert.equal(WIDGET_EXTRA.greek.detailTitle, '此在');
  assert.equal(QUOTE_RAIL_COPY.greek.end, '时间之外，还有记得');
  assert.equal(WELCOME_COPY.greek.themeOptions.greek.name, '爱琴海');
  assert.ok(MAIN_COPY.greek.reminder.occasionToday.includes('{title}'));
});

test('正式迭代：两套示例册各有八位同行者、主题化的纪念日课与一页日记', () => {
  const greek = new Vault(':memory:');
  try {
    seedDemo(greek, 'greek');
    const snapshot = greek.snapshot();
    assert.equal(snapshot.people.length, 8);
    const groupNames = snapshot.groups.map((group) => group.name);
    assert.ok(groupNames.includes('亲族') && groupNames.includes('学园') && groupNames.includes('旧友'));
    assert.equal(snapshot.occasions.length, 9);
    assert.equal(snapshot.todos.length, 5);
    assert.equal(snapshot.relationships.length, 3);
    assert.equal(snapshot.diary.length, 1);
    assert.equal(snapshot.diary[0].title, '柱廊下的晚风');
    assert.equal(snapshot.meta.careLabel, '系念');
    assert.ok(snapshot.people.some((person) => person.name === '索菲娅' && person.cared));
    assert.ok(snapshot.occasions.some((item) => item.title.includes('《会饮》') && item.personIds.length === 2));
    assert.ok(snapshot.todos.some((item) => item.cared && item.carePersonIds.length === 1));
  } finally {
    greek.close();
  }

  const chinese = new Vault(':memory:');
  try {
    seedDemo(chinese);
    const snapshot = chinese.snapshot();
    assert.equal(snapshot.people.length, 8);
    assert.equal(snapshot.diary.length, 1);
    assert.equal(snapshot.diary[0].title, '雨后记');
  } finally {
    chinese.close();
  }
});
