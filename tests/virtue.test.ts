import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Vault, sanitizeDiaryHtml } from '../src/main/data/vault';
import { VIRTUE_DEFAULTS, VIRTUE_LEAF_PAIRS, VIRTUE_WORDS, defaultVirtue, defaultVirtueScene, resolveVirtueLeaf, resolveVirtueValueForTheme, virtueCompactText, virtueCounterpart, virtueScenes, virtueScenesForDomain, virtueThemeElements, virtueTitle } from '../src/shared/virtue';
import type { OccasionInput, TodoInput } from '../src/shared/types';

const baseOccasion: OccasionInput = {
  title: '同游', kind: 'other', personId: null, calendar: 'solar', recurrence: 'yearly',
  year: 2026, month: 5, day: 1, lunarLeap: false, leapPolicy: 'regular',
  reminderEnabled: false, reminderOffsetDays: 0, reminderTime: '09:00', note: ''
};
const baseTodo: TodoInput = {
  title: '寄信', note: '', startDate: '2026-05-01', endDate: '2026-05-01', allDay: true,
  startTime: null, endTime: null, reminderEnabled: false, reminderLeadMinutes: 0
};

test('德性词汇：听竹知行合一/格物致知、爱琴海伦理/理智德性，元素与情境词齐全', () => {
  assert.equal(VIRTUE_WORDS.chinese.concept, '仁');
  assert.equal(VIRTUE_WORDS.chinese.paths.deed.label, '知行合一');
  assert.equal(VIRTUE_WORDS.chinese.paths.thought.label, '格物致知');
  assert.equal(VIRTUE_WORDS.greek.concept, '德性');
  assert.equal(VIRTUE_WORDS.greek.conceptOriginal, 'ἀρετή');
  assert.equal(VIRTUE_WORDS.greek.paths.deed.label, '伦理德性');
  assert.equal(VIRTUE_WORDS.greek.paths.thought.label, '理智德性');
  assert.deepEqual(virtueThemeElements('chinese'), ['wood', 'fire', 'earth', 'metal', 'water']);
  assert.deepEqual(virtueThemeElements('greek'), ['fire', 'air', 'water', 'earth']);
  for (const theme of ['chinese', 'greek'] as const) {
    for (const path of ['deed', 'thought'] as const) {
      for (const element of virtueThemeElements(theme)) {
        const scenes = virtueScenes(theme, path, element);
        assert.ok(scenes.length >= 2, `${theme}/${path}/${element} 应有情境词候选`);
        assert.equal(new Set(scenes).size, scenes.length, '同一元素的情境词不应重复');
      }
    }
  }
  assert.deepEqual(VIRTUE_DEFAULTS.chinese.birthday, { path: 'deed', element: 'fire', scene: '初度' });
  assert.deepEqual(VIRTUE_DEFAULTS.chinese.todo, { path: 'deed', element: 'metal', scene: '当行' });
  assert.deepEqual(VIRTUE_DEFAULTS.chinese.diary, { path: 'thought', element: 'water', scene: '澄怀' });
  assert.deepEqual(VIRTUE_DEFAULTS.greek.birthday, { path: 'deed', element: 'fire', scene: '出生' });
  assert.deepEqual(VIRTUE_DEFAULTS.greek.memorial, { path: 'deed', element: 'earth', scene: '追念' });
  assert.deepEqual(VIRTUE_DEFAULTS.greek.todo, { path: 'deed', element: 'fire', scene: '力行' });
  assert.deepEqual(VIRTUE_DEFAULTS.greek.diary, { path: 'thought', element: 'water', scene: '省察' });
  assert.deepEqual(defaultVirtue('chinese', 'birthday'), { path: 'deed', element: 'fire', scene: '初度' });
  for (const theme of ['chinese', 'greek'] as const) {
    for (const domain of ['birthday', 'memorial', 'occasion', 'todo', 'diary'] as const) {
      const item = VIRTUE_DEFAULTS[theme][domain];
      assert.ok(virtueScenesForDomain(theme, domain, item.path, item.element).includes(item.scene), `${theme}/${domain} 的默认情境词应在候选中`);
      assert.equal(defaultVirtueScene(theme, domain, item.path, item.element), item.scene);
    }
  }
  assert.equal(virtueCompactText('chinese', 'birthday', 'deed', 'fire', null), '知行合一 · 火 · 初度');
  assert.equal(virtueCompactText('greek', 'birthday', 'deed', 'fire', null), '伦理德性 · 火 · 出生');
  assert.match(virtueTitle('greek', 'birthday', 'deed', 'fire', null), /德性 · ἀρετή › 伦理德性 › 火 · 出生/);
  assert.match(virtueTitle('chinese', 'diary', 'thought', 'water', null), /仁 › 格物致知 › 水 · 澄怀/);
});

test('德性标签持久化：纪念与待办可设/改/清，旧调用保留，非法组合被拒', () => {
  const vault = new Vault(':memory:');
  try {
    let snapshot = vault.createOccasion({ ...baseOccasion, virtuePath: 'thought', virtueElement: 'water', virtueScene: '观澜' });
    let occasion = snapshot.occasions.find((item) => item.title === '同游')!;
    assert.equal(occasion.virtuePath, 'thought');
    assert.equal(occasion.virtueElement, 'water');
    assert.equal(occasion.virtueScene, '观澜');
    snapshot = vault.createOccasion({ ...baseOccasion, title: '未标之记' });
    const untagged = snapshot.occasions.find((item) => item.title === '未标之记')!;
    assert.equal(untagged.virtuePath, null);
    assert.equal(untagged.virtueElement, null);
    assert.equal(untagged.virtueScene, null);
    snapshot = vault.updateOccasion(occasion.id, { ...baseOccasion, title: '同游 2' });
    occasion = snapshot.occasions.find((item) => item.id === occasion.id)!;
    assert.equal(occasion.virtuePath, 'thought', '旧调用不传新字段时保留标签');
    assert.equal(occasion.virtueElement, 'water');
    assert.equal(occasion.virtueScene, '观澜');
    snapshot = vault.updateOccasion(occasion.id, { ...baseOccasion, title: '同游 2', virtuePath: 'deed', virtueElement: 'fire', virtueScene: '初度' });
    occasion = snapshot.occasions.find((item) => item.id === occasion.id)!;
    assert.equal(occasion.virtuePath, 'deed');
    assert.equal(occasion.virtueElement, 'fire');
    assert.equal(occasion.virtueScene, '初度');
    assert.throws(() => vault.updateOccasion(occasion.id, { ...baseOccasion, virtuePath: 'deed', virtueElement: null }), /同时选择/);
    assert.throws(() => vault.updateOccasion(occasion.id, { ...baseOccasion, virtuePath: 'deed', virtueElement: 'plasma' as never }), /德性元素不正确/);
    assert.throws(() => vault.updateOccasion(occasion.id, { ...baseOccasion, virtuePath: 'deed', virtueElement: 'fire', virtueScene: '字'.repeat(13) }), /不能超过 12/);
    assert.throws(() => vault.updateOccasion(occasion.id, { ...baseOccasion, virtuePath: 'deed', virtueElement: 'fire', virtueScene: '<坏>' }), /不支持的符号/);
    snapshot = vault.updateOccasion(occasion.id, { ...baseOccasion, title: '同游 2', virtuePath: null, virtueElement: null, virtueScene: null });
    occasion = snapshot.occasions.find((item) => item.id === occasion.id)!;
    assert.equal(occasion.virtuePath, null, '显式传 null 才清空标签');
    assert.equal(occasion.virtueElement, null);
    assert.equal(occasion.virtueScene, null);

    snapshot = vault.createTodo({ ...baseTodo, virtuePath: 'deed', virtueElement: 'metal', virtueScene: '当行' });
    let todo = snapshot.todos.find((item) => item.title === '寄信')!;
    assert.equal(todo.virtuePath, 'deed');
    assert.equal(todo.virtueElement, 'metal');
    assert.equal(todo.virtueScene, '当行');
    snapshot = vault.updateTodo(todo.id, { ...baseTodo, title: '寄信 2' });
    todo = snapshot.todos.find((item) => item.id === todo.id)!;
    assert.equal(todo.title, '寄信 2');
    assert.equal(todo.virtuePath, 'deed', '旧调用不传新字段时保留待办标签');
    assert.equal(todo.virtueElement, 'metal');
    assert.equal(todo.virtueScene, '当行');
    snapshot = vault.createTodo({ ...baseTodo, title: '另一件事', virtuePath: 'thought', virtueElement: 'fire', virtueScene: '洞见' });
    const other = snapshot.todos.find((item) => item.title === '另一件事')!;
    assert.equal(other.virtuePath, 'thought');
    assert.equal(other.virtueElement, 'fire');
    assert.equal(other.virtueScene, '洞见');
    snapshot = vault.updateTodo(todo.id, { ...baseTodo, title: '寄信 2', virtuePath: null, virtueElement: null, virtueScene: null });
    todo = snapshot.todos.find((item) => item.id === todo.id)!;
    assert.equal(todo.virtuePath, null);
    assert.equal(todo.virtueElement, null);
    assert.equal(todo.virtueScene, null);
    assert.throws(() => vault.updateOccasion(occasion.id, { ...baseOccasion, title: '同游 2', virtuePath: null, virtueElement: 'fire' }), /同时选择/);
  } finally {
    vault.close();
  }
});

test('德性标签备份往返：新备份保留三字段，旧备份缺字段为 null', () => {
  const source = new Vault(':memory:');
  const target = new Vault(':memory:');
  try {
    let snapshot = source.createOccasion({ ...baseOccasion, title: '所记', virtuePath: 'deed', virtueElement: 'earth', virtueScene: '所记' });
    source.createTodo({ ...baseTodo, title: '所行', virtuePath: 'thought', virtueElement: 'fire', virtueScene: '洞见' });
    const envelope = JSON.parse(JSON.stringify(source.exportBackup('1.6.0')));
    target.importBackup(envelope.data);
    snapshot = target.snapshot();
    assert.equal(snapshot.occasions[0].virtuePath, 'deed');
    assert.equal(snapshot.occasions[0].virtueElement, 'earth');
    assert.equal(snapshot.occasions[0].virtueScene, '所记');
    assert.equal(snapshot.todos[0].virtuePath, 'thought');
    assert.equal(snapshot.todos[0].virtueElement, 'fire');
    assert.equal(snapshot.todos[0].virtueScene, '洞见');
    const legacy = JSON.parse(JSON.stringify(envelope.data));
    for (const list of [legacy.occasions, legacy.todos]) {
      for (const item of list) { delete item.virtuePath; delete item.virtueElement; delete item.virtueScene; }
    }
    const other = new Vault(':memory:');
    try {
      other.importBackup(legacy);
      const old = other.snapshot();
      for (const item of [old.occasions[0], old.todos[0]]) {
        assert.equal(item.virtuePath, null);
        assert.equal(item.virtueElement, null);
        assert.equal(item.virtueScene, null);
      }
      assert.equal(old.occasions[0].title, '所记');
      assert.equal(old.todos[0].title, '所行');
    } finally { other.close(); }
  } finally {
    source.close();
    target.close();
  }
});

test('日记德性小印清洗：受控 span 保留，非法元素/属性/脚本不进入正文', () => {
  const good = '<p>今日省察。</p><span data-virtue-tag="1" data-virtue-path="thought" data-virtue-element="water" data-virtue-scene="省察" class="evil" onclick="bad()">格物致知 · 水 · 省察</span>';
  const cleaned = sanitizeDiaryHtml(good);
  assert.ok(cleaned.includes('<span data-virtue-tag="1" data-virtue-path="thought" data-virtue-element="water" data-virtue-scene="省察">格物致知 · 水 · 省察</span>'));
  assert.ok(!cleaned.includes('onclick') && !cleaned.includes('class='));
  const badElement = sanitizeDiaryHtml('<p>前</p><span data-virtue-tag="1" data-virtue-path="deed" data-virtue-element="plasma" data-virtue-scene="坏">坏字</span><p>后</p>');
  assert.ok(!badElement.includes('<span'));
  assert.ok(badElement.includes('前') && badElement.includes('坏字') && badElement.includes('后'));
  const scripted = sanitizeDiaryHtml('<p>正文</p><script>alert(1)</script><span data-virtue-tag="1" data-virtue-path="deed" data-virtue-element="fire" data-virtue-scene="初度">力</span>');
  assert.ok(!scripted.includes('<script'));
  assert.ok(scripted.includes('data-virtue-path="deed"'));

  const vault = new Vault(':memory:');
  try {
    const saved = vault.saveDiary({ date: '2026-05-02', title: '小印', html: good });
    assert.ok(saved);
    const loaded = vault.getDiary('2026-05-02');
    assert.ok(loaded?.html.includes('data-virtue-element="water"'));
    assert.ok(loaded?.html.includes('data-virtue-path="thought"'));
    assert.ok(!loaded?.html.includes('onclick'));
  } finally { vault.close(); }
});

test('v9→v10 迁移：纪念与待办补 virtue 三列，旧数据保持未标注', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'suishijian-virtue-migrate-'));
  const file = path.join(dir, 'v9旧册.suishijian');
  try {
    const fresh = new Vault(file);
    fresh.createOccasion({ ...baseOccasion, title: '旧纪念' });
    fresh.createTodo({ ...baseTodo, title: '旧待办' });
    fresh.close();
    const old = new DatabaseSync(file);
    for (const table of ['occasions', 'todos']) {
      for (const column of ['virtue_path', 'virtue_element', 'virtue_scene']) old.exec(`ALTER TABLE ${table} DROP COLUMN ${column}`);
    }
    old.exec('PRAGMA user_version = 9');
    old.close();
    const vault = new Vault(file);
    try {
      assert.equal((vault.db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 10);
      for (const table of ['occasions', 'todos']) {
        const columns = (vault.db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((item) => item.name);
        for (const column of ['virtue_path', 'virtue_element', 'virtue_scene']) assert.ok(columns.includes(column), `${table} 缺少 ${column}`);
      }
      const snapshot = vault.snapshot();
      assert.equal(snapshot.occasions[0].title, '旧纪念');
      assert.equal(snapshot.todos[0].title, '旧待办');
      assert.equal(snapshot.occasions[0].virtuePath, null);
      assert.equal(snapshot.todos[0].virtuePath, null);
    } finally { vault.close(); }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('德性小印最小一层跨主题一一对应：内置词整枚对位，自写词与未知词原样保留', () => {
  const paths = ['deed', 'thought'] as const;
  const key = (leaf: { element: string; scene: string }) => `${leaf.element}:${leaf.scene}`;
  for (const path of paths) {
    const pairs = VIRTUE_LEAF_PAIRS[path];
    const listed = (theme: 'chinese' | 'greek') => {
      const keys: string[] = [];
      for (const element of virtueThemeElements(theme)) {
        for (const scene of virtueScenes(theme, path, element)) keys.push(`${element}:${scene}`);
      }
      return keys;
    };
    const chineseKeys = listed('chinese');
    const greekKeys = listed('greek');
    assert.equal(new Set(chineseKeys).size, chineseKeys.length, `${path} 听竹情境词不应重复`);
    assert.equal(new Set(greekKeys).size, greekKeys.length, `${path} 爱琴海情境词不应重复`);
    assert.equal(pairs.length, chineseKeys.length, `${path} 对位数应与听竹内置词数一致`);
    assert.equal(pairs.length, greekKeys.length, `${path} 对位数应与爱琴海内置词数一致`);
    assert.equal(new Set(pairs.map((pair) => key(pair.chinese))).size, pairs.length, `${path} 听竹每词只出现一次`);
    assert.equal(new Set(pairs.map((pair) => key(pair.greek))).size, pairs.length, `${path} 爱琴海每词只出现一次`);
    for (const pair of pairs) {
      assert.ok(chineseKeys.includes(key(pair.chinese)), `${path} 听竹词表缺少 ${key(pair.chinese)}`);
      assert.ok(greekKeys.includes(key(pair.greek)), `${path} 爱琴海词表缺少 ${key(pair.greek)}`);
      // 对位整枚可逆：在另一主题看到对位项，再切回来回到原词
      assert.deepEqual(resolveVirtueLeaf('greek', path, pair.chinese.element, pair.chinese.scene), pair.greek);
      assert.deepEqual(resolveVirtueLeaf('chinese', path, pair.greek.element, pair.greek.scene), pair.chinese);
      assert.deepEqual(resolveVirtueLeaf('chinese', path, pair.chinese.element, pair.chinese.scene), pair.chinese);
      assert.deepEqual(resolveVirtueLeaf('greek', path, pair.greek.element, pair.greek.scene), pair.greek);
    }
    // 跨主题歧义检查：一侧的元组若也出现在另一侧词表里，只允许是两侧完全相同的固定对
    const chineseSet = new Set(chineseKeys);
    const greekSet = new Set(greekKeys);
    for (const pair of pairs) {
      const c = key(pair.chinese);
      const g = key(pair.greek);
      if (c === g) continue;
      assert.ok(!greekSet.has(c), `${path} ${c} 同时是两主题词表项，无法唯一对位`);
      assert.ok(!chineseSet.has(g), `${path} ${g} 同时是两主题词表项，无法唯一对位`);
    }
  }
  // 元素可以不同：金·当行 ↔ 火·力行，金·决断 ↔ 火·决意，金·收束 ↔ 水·归藏，木·恻隐 ↔ 水·哀矜
  assert.deepEqual(resolveVirtueLeaf('greek', 'deed', 'metal', '当行'), { element: 'fire', scene: '力行' });
  assert.deepEqual(resolveVirtueLeaf('chinese', 'deed', 'fire', '力行'), { element: 'metal', scene: '当行' });
  assert.deepEqual(resolveVirtueLeaf('greek', 'deed', 'metal', '决断'), { element: 'fire', scene: '决意' });
  assert.deepEqual(resolveVirtueLeaf('greek', 'deed', 'metal', '收束'), { element: 'water', scene: '归藏' });
  assert.deepEqual(resolveVirtueLeaf('greek', 'deed', 'wood', '恻隐'), { element: 'water', scene: '哀矜' });
  assert.deepEqual(resolveVirtueLeaf('greek', 'deed', 'fire', '初度'), { element: 'fire', scene: '出生' });
  assert.deepEqual(resolveVirtueLeaf('chinese', 'deed', 'fire', '出生'), { element: 'fire', scene: '初度' });
  assert.deepEqual(resolveVirtueLeaf('greek', 'thought', 'water', '澄怀'), { element: 'water', scene: '省察' });
  assert.deepEqual(resolveVirtueLeaf('chinese', 'thought', 'water', '省察'), { element: 'water', scene: '澄怀' });
  assert.deepEqual(resolveVirtueLeaf('greek', 'thought', 'water', '返照'), { element: 'water', scene: '澄心' });
  assert.deepEqual(resolveVirtueLeaf('chinese', 'thought', 'water', '澄心'), { element: 'water', scene: '返照' });
  assert.deepEqual(resolveVirtueLeaf('greek', 'thought', 'metal', '裁断'), { element: 'fire', scene: '断制' });
  // 固定对：两主题同字同元素，换主题不变
  const fixed = [
    ['deed', 'fire', '致敬'], ['deed', 'earth', '承生'], ['deed', 'earth', '守念'], ['deed', 'earth', '持守'],
    ['deed', 'water', '含哀'], ['deed', 'water', '体恤'], ['deed', 'water', '涵容'], ['deed', 'water', '感念'],
    ['thought', 'fire', '明照'], ['thought', 'fire', '洞见'], ['thought', 'earth', '积验'], ['thought', 'earth', '载识'], ['thought', 'earth', '温故']
  ] as const;
  for (const [path, element, scene] of fixed) {
    assert.deepEqual(resolveVirtueLeaf('greek', path, element, scene), { element, scene });
    assert.deepEqual(resolveVirtueLeaf('chinese', path, element, scene), { element, scene });
    assert.equal(virtueCounterpart('chinese', path, element, scene), null, '固定对换主题不变');
  }
  // 默认建议两两成对（初度↔出生、追远↔追念、记念↔所记、当行↔力行、澄怀↔省察）
  for (const domain of ['birthday', 'memorial', 'occasion', 'todo', 'diary'] as const) {
    const c = VIRTUE_DEFAULTS.chinese[domain];
    const g = VIRTUE_DEFAULTS.greek[domain];
    assert.deepEqual(resolveVirtueLeaf('greek', c.path, c.element, c.scene), { element: g.element, scene: g.scene }, `${domain} 听竹默认应对位到爱琴海默认`);
    assert.deepEqual(resolveVirtueLeaf('chinese', g.path, g.element, g.scene), { element: c.element, scene: c.scene }, `${domain} 爱琴海默认应对位到听竹默认`);
  }
  // 自写的词与未收录旧词：整枚原样保留
  assert.deepEqual(resolveVirtueLeaf('greek', 'deed', 'fire', '新岁'), { element: 'fire', scene: '新岁' });
  assert.deepEqual(resolveVirtueLeaf('chinese', 'deed', 'fire', '新岁'), { element: 'fire', scene: '新岁' });
  assert.deepEqual(resolveVirtueLeaf('greek', 'thought', 'metal', '旧词'), { element: 'metal', scene: '旧词' });
  assert.deepEqual(resolveVirtueLeaf('chinese', 'deed', 'fire', ''), { element: 'fire', scene: '' });
  assert.equal(virtueCounterpart('chinese', 'deed', 'fire', '新岁'), null);
  // 整枚三元组解析与显示函数
  assert.deepEqual(resolveVirtueValueForTheme('greek', { path: 'deed', element: 'metal', scene: '当行' }), { path: 'deed', element: 'fire', scene: '力行' });
  assert.deepEqual(resolveVirtueValueForTheme('chinese', { path: null, element: null, scene: null }), { path: null, element: null, scene: null });
  assert.equal(virtueCompactText('greek', 'todo', 'deed', 'metal', '当行'), '伦理德性 · 火 · 力行');
  assert.equal(virtueCompactText('chinese', 'todo', 'deed', 'fire', '力行'), '知行合一 · 金 · 当行');
  assert.equal(virtueCompactText('greek', 'todo', 'deed', 'fire', '新岁'), '伦理德性 · 火 · 新岁');
  const title = virtueTitle('greek', 'todo', 'deed', 'metal', '当行');
  assert.ok(title.includes('伦理德性 › 火 · 力行'), title);
  assert.ok(title.includes('听竹：知行合一 › 金 · 当行'), title);
  assert.ok(!virtueTitle('greek', 'todo', 'deed', 'fire', '新岁').includes('听竹：'), '自写词没有对位说明');
  // 存储不变：解析只发生在显示层，记录仍是原元组
  const vault = new Vault(':memory:');
  try {
    let snapshot = vault.createTodo({ ...baseTodo, title: '当行', virtuePath: 'deed', virtueElement: 'metal', virtueScene: '当行' });
    const todo = snapshot.todos[0];
    assert.equal(todo.virtueElement, 'metal');
    assert.equal(todo.virtueScene, '当行');
    assert.equal(virtueCompactText('greek', 'todo', todo.virtuePath!, todo.virtueElement!, todo.virtueScene), '伦理德性 · 火 · 力行');
    snapshot = vault.snapshot();
    assert.equal(snapshot.todos[0].virtueElement, 'metal', '解析不改写已存数据');
    assert.equal(snapshot.todos[0].virtueScene, '当行');
  } finally { vault.close(); }
});
