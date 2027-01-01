import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Vault } from '../src/main/data/vault';
import { careFallback, occasionCareMark, personCareMark, resolveCareMark, todoCareMark } from '../src/shared/care';
import type { OccasionInput, PersonInput, TodoInput } from '../src/shared/types';

const basePerson: PersonInput = { name: '朋友', groupId: '', note: '', cared: true };
const baseOccasion: OccasionInput = {
  title: '同游', kind: 'other', personId: null, calendar: 'solar', recurrence: 'yearly',
  year: 2026, month: 5, day: 1, lunarLeap: false, leapPolicy: 'regular',
  reminderEnabled: false, reminderOffsetDays: 0, reminderTime: '09:00', note: ''
};
const baseTodo: TodoInput = {
  title: '寄信', note: '', startDate: '2026-05-01', endDate: '2026-05-01', allDay: true,
  startTime: null, endTime: null, reminderEnabled: false, reminderLeadMinutes: 0
};

test('逐项关心标记：本项覆盖优先，其次关联人物，再回到全局默认', () => {
  const fallback = careFallback({ careLabel: '默认', careIcon: 'heart' });
  assert.deepEqual(resolveCareMark(null, fallback), { label: '默认', icon: 'heart', custom: false });
  assert.deepEqual(resolveCareMark({ careLabel: '', careIcon: null }, fallback), { label: '默认', icon: 'heart', custom: false });
  assert.deepEqual(resolveCareMark({ careLabel: ' 念念 ', careIcon: 'moon' }, fallback), { label: '念念', icon: 'moon', custom: true });
  assert.deepEqual(personCareMark({ careLabel: null, careIcon: 'bell' }, fallback), { label: '默认', icon: 'bell', custom: true });

  const people = new Map([
    ['p1', { id: 'p1', cared: true, careLabel: '阿母', careIcon: 'flower' }],
    ['p2', { id: 'p2', cared: false, careLabel: '旧称', careIcon: 'star' }]
  ]) as never;
  const occasion = { personIds: ['p1', 'p2'], carePersonIds: ['p2'], careLabel: null, careIcon: null };
  assert.deepEqual(occasionCareMark(occasion, people, fallback), { label: '阿母', icon: 'flower', custom: false }, '自身未覆盖时沿用被点亮人物的显示，custom 为 false');
  assert.deepEqual(
    occasionCareMark({ ...occasion, careLabel: '此日', careIcon: 'lamp' }, people, fallback),
    { label: '此日', icon: 'lamp', custom: true },
    '纪念自己的覆盖优先于被点亮人物的设置'
  );
  assert.equal(occasionCareMark({ personIds: ['p2'], carePersonIds: [], careLabel: null, careIcon: null }, people, fallback), null);

  assert.deepEqual(todoCareMark({ cared: true, carePersonIds: [], careLabel: null, careIcon: null }, people, fallback), { label: '默认', icon: 'heart', custom: false });
  assert.deepEqual(todoCareMark({ cared: false, carePersonIds: ['p1'], careLabel: null, careIcon: null }, people, fallback), { label: '阿母', icon: 'flower', custom: false });
  assert.deepEqual(
    todoCareMark({ cared: true, carePersonIds: ['p1'], careLabel: '紧要', careIcon: null }, people, fallback),
    { label: '紧要', icon: 'flower', custom: true },
    '待办自己的名称覆盖与从人物继承的图标可同时成立'
  );
  assert.equal(todoCareMark({ cared: false, carePersonIds: ['p2'], careLabel: null, careIcon: null }, people, fallback), null);
});

test('逐项关心持久化：人物、纪念、待办可分别覆盖，旧调用保留覆盖，与全局默认互不影响', () => {
  const vault = new Vault(':memory:');
  try {
    const groupId = vault.snapshot().groups[0].id;
    let snapshot = vault.createPerson({ ...basePerson, name: '阿母', groupId, careLabel: '慈母', careIcon: 'flower' });
    let person = snapshot.people.find((item) => item.name === '阿母')!;
    assert.equal(person.careLabel, '慈母');
    assert.equal(person.careIcon, 'flower');
    assert.equal(person.cared, true);
    snapshot = vault.createPerson({ ...basePerson, name: '老友', groupId, cared: false });
    const friend = snapshot.people.find((item) => item.name === '老友')!;
    assert.equal(friend.careLabel, null);
    assert.equal(friend.careIcon, null);

    snapshot = vault.updatePersonProfile(person.id, { cared: false });
    person = snapshot.people.find((item) => item.id === person.id)!;
    assert.equal(person.cared, false);
    assert.equal(person.careLabel, '慈母');
    assert.equal(person.careIcon, 'flower');
    snapshot = vault.updatePerson(person.id, { ...basePerson, name: '阿母', groupId, groupIds: [groupId], cared: true });
    person = snapshot.people.find((item) => item.id === person.id)!;
    assert.equal(person.careLabel, '慈母', '旧调用不传新字段时保留原覆盖');
    assert.equal(person.careIcon, 'flower');
    assert.throws(() => vault.updatePersonProfile(person.id, { careLabel: '名'.repeat(13) }), /不能超过 12/);
    assert.throws(() => vault.updatePersonProfile(person.id, { careIcon: 'nope' as never }), /图标/);

    snapshot = vault.createOccasion({ ...baseOccasion, personIds: [person.id], carePersonIds: [person.id], careLabel: '共此时', careIcon: 'moon' });
    const occasion = snapshot.occasions.find((item) => item.title === '同游')!;
    assert.equal(occasion.careLabel, '共此时');
    assert.equal(occasion.careIcon, 'moon');
    snapshot = vault.updateOccasion(occasion.id, { ...baseOccasion, title: '同游 2', personIds: [person.id], carePersonIds: [person.id] });
    let updatedOccasion = snapshot.occasions.find((item) => item.id === occasion.id)!;
    assert.equal(updatedOccasion.title, '同游 2');
    assert.equal(updatedOccasion.careLabel, '共此时', '旧调用不传新字段时保留纪念覆盖');
    assert.equal(updatedOccasion.careIcon, 'moon');
    snapshot = vault.createOccasion({ ...baseOccasion, title: '另一日' });
    const otherOccasion = snapshot.occasions.find((item) => item.title === '另一日')!;
    assert.equal(otherOccasion.careLabel, null);
    assert.equal(otherOccasion.careIcon, null);
    snapshot = vault.updateOccasion(occasion.id, { ...baseOccasion, title: '同游 2', personIds: [person.id], carePersonIds: [person.id], careLabel: null, careIcon: null });
    updatedOccasion = snapshot.occasions.find((item) => item.id === occasion.id)!;
    assert.equal(updatedOccasion.careLabel, null, '显式传 null 才清空覆盖');
    assert.equal(updatedOccasion.careIcon, null);

    snapshot = vault.createTodo({ ...baseTodo, cared: true, carePersonIds: [person.id] });
    let todo = snapshot.todos.find((item) => item.title === '寄信')!;
    assert.equal(todo.careLabel, null);
    snapshot = vault.updateTodo(todo.id, { ...baseTodo, cared: true, carePersonIds: [person.id], careLabel: '挂念', careIcon: 'bell' });
    todo = snapshot.todos.find((item) => item.id === todo.id)!;
    assert.equal(todo.careLabel, '挂念');
    assert.equal(todo.careIcon, 'bell');
    snapshot = vault.updateTodo(todo.id, { ...baseTodo, title: '寄信 2', cared: true, carePersonIds: [person.id] });
    todo = snapshot.todos.find((item) => item.id === todo.id)!;
    assert.equal(todo.title, '寄信 2');
    assert.equal(todo.careLabel, '挂念', '旧调用不传新字段时保留待办覆盖');
    assert.equal(todo.careIcon, 'bell');
    snapshot = vault.createTodo({ ...baseTodo, title: '另一件事', cared: true, careLabel: '要紧', careIcon: 'lamp' });
    assert.equal(snapshot.todos.find((item) => item.title === '另一件事')!.careLabel, '要紧');
    assert.equal(snapshot.todos.find((item) => item.id === todo.id)!.careLabel, '挂念', '同一类事项之间互不串用');

    snapshot = vault.updateCare({ label: '新默认', icon: 'star' });
    assert.equal(snapshot.meta.careLabel, '新默认');
    assert.equal(snapshot.people.find((item) => item.id === person.id)!.careLabel, '慈母', '改全局默认不改逐项覆盖');
    assert.equal(snapshot.todos.find((item) => item.id === todo.id)!.careLabel, '挂念');
    snapshot = vault.updatePersonProfile(person.id, { careLabel: null, careIcon: null });
    assert.equal(snapshot.people.find((item) => item.id === person.id)!.careLabel, null);
    assert.equal(snapshot.people.find((item) => item.id === person.id)!.careIcon, null);
  } finally {
    vault.close();
  }
});

test('逐项关心备份往返：新备份保留覆盖，旧备份缺字段按 null 读入', () => {
  const source = new Vault(':memory:');
  const target = new Vault(':memory:');
  try {
    const groupId = source.snapshot().groups[0].id;
    let snapshot = source.createPerson({ ...basePerson, name: '甲', groupId, careLabel: '珍重', careIcon: 'feather' });
    const person = snapshot.people[0];
    snapshot = source.createOccasion({ ...baseOccasion, personIds: [person.id], carePersonIds: [person.id], careLabel: '那一天', careIcon: 'bookmark' });
    snapshot = source.createTodo({ ...baseTodo, cared: true, carePersonIds: [person.id], careLabel: '要做', careIcon: 'lamp' });
    const envelope = JSON.parse(JSON.stringify(source.exportBackup('9.0.0')));
    const added = target.importBackup(envelope.data);
    assert.equal(added.people, 1);
    assert.equal(added.occasions, 1);
    assert.equal(added.todos, 1);
    const restored = target.snapshot();
    assert.equal(restored.people[0].careLabel, '珍重');
    assert.equal(restored.people[0].careIcon, 'feather');
    assert.equal(restored.occasions[0].careLabel, '那一天');
    assert.equal(restored.occasions[0].careIcon, 'bookmark');
    assert.equal(restored.todos[0].careLabel, '要做');
    assert.equal(restored.todos[0].careIcon, 'lamp');
    assert.equal(target.importBackup(envelope.data).people, 0, '重复导入不增加副本');

    const legacy = JSON.parse(JSON.stringify(envelope.data));
    for (const list of [legacy.people, legacy.occasions, legacy.todos]) {
      for (const item of list) { delete item.careLabel; delete item.careIcon; }
    }
    const other = new Vault(':memory:');
    try {
      other.importBackup(legacy);
      const old = other.snapshot();
      assert.equal(old.people[0].careLabel, null);
      assert.equal(old.people[0].careIcon, null);
      assert.equal(old.occasions[0].careLabel, null);
      assert.equal(old.occasions[0].careIcon, null);
      assert.equal(old.todos[0].careLabel, null);
      assert.equal(old.todos[0].careIcon, null);
      assert.equal(old.people[0].cared, true);
    } finally {
      other.close();
    }
  } finally {
    source.close();
    target.close();
  }
});

test('v8→当前(v10) 迁移：三表补 care_label/care_icon，纪念与待办再补德性三列，旧数据保持且默认沿用全局', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'suishijian-care-migrate-'));
  const file = path.join(dir, 'v8旧册.suishijian');
  try {
    const fresh = new Vault(file);
    const groupId = fresh.snapshot().groups[0].id;
    fresh.createPerson({ ...basePerson, name: '旧友', groupId, cared: true });
    const person = fresh.snapshot().people[0];
    fresh.createOccasion({ ...baseOccasion, personIds: [person.id], carePersonIds: [person.id] });
    fresh.createTodo({ ...baseTodo, cared: true, carePersonIds: [person.id] });
    fresh.close();

    const old = new DatabaseSync(file);
    for (const table of ['people', 'occasions', 'todos']) {
      old.exec(`ALTER TABLE ${table} DROP COLUMN care_label`);
      old.exec(`ALTER TABLE ${table} DROP COLUMN care_icon`);
    }
    for (const table of ['occasions', 'todos']) {
      for (const column of ['virtue_path', 'virtue_element', 'virtue_scene']) old.exec(`ALTER TABLE ${table} DROP COLUMN ${column}`);
    }
    old.exec('PRAGMA user_version = 8');
    old.close();

    const vault = new Vault(file);
    try {
      assert.equal((vault.db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 10);
      for (const table of ['people', 'occasions', 'todos']) {
        const columns = (vault.db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((item) => item.name);
        assert.ok(columns.includes('care_label'), `${table} 缺少 care_label`);
        assert.ok(columns.includes('care_icon'), `${table} 缺少 care_icon`);
      }
      for (const table of ['occasions', 'todos']) {
        const columns = (vault.db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((item) => item.name);
        for (const column of ['virtue_path', 'virtue_element', 'virtue_scene']) assert.ok(columns.includes(column), `${table} 缺少 ${column}`);
      }
      const snapshot = vault.snapshot();
      assert.equal(snapshot.people.length, 1);
      assert.equal(snapshot.occasions.length, 1);
      assert.equal(snapshot.todos.length, 1);
      for (const item of [snapshot.people[0], snapshot.occasions[0], snapshot.todos[0]]) {
        assert.equal(item.careLabel, null);
        assert.equal(item.careIcon, null);
      }
      for (const item of [snapshot.occasions[0], snapshot.todos[0]]) {
        assert.equal(item.virtuePath, null);
        assert.equal(item.virtueElement, null);
        assert.equal(item.virtueScene, null);
      }
      assert.equal(snapshot.people[0].cared, true);
      assert.equal(snapshot.todos[0].cared, true);
    } finally {
      vault.close();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
