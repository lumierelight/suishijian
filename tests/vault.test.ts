import test from 'node:test';
import assert from 'node:assert/strict';
import { Vault } from '../src/main/data/vault';
import { parseCsv, toCsv } from '../src/main/data/csv';
import { parseRosterCsv, rosterTemplateCsv } from '../src/main/data/roster';
import { validateOccasionInput, validateTodoInput } from '../src/main/data/validation';
import { computeDueReminderCandidates, localTime } from '../src/shared/reminders';
import type { OccasionInput, TodoInput } from '../src/shared/types';

const occasionInput: OccasionInput = {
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
  reminderEnabled: true,
  reminderOffsetDays: 1,
  reminderTime: '09:00',
  note: '爱读木心，也爱在黄昏散步。'
};

const todoInput: TodoInput = {
  title: '整理本周读书笔记',
  note: '把《陶庵梦忆》的摘抄归入卡片盒。',
  startDate: '2026-04-10',
  endDate: '2026-04-12',
  allDay: true,
  startTime: null,
  endTime: null,
  reminderEnabled: true,
  reminderLeadMinutes: 1440
};

test('册页：分组、人物、纪念与待办增删改，往来关系有约束', () => {
  const vault = new Vault(':memory:');
  try {
    let snapshot = vault.createGroup({ name: '同学', color: '#547B72' });
    const group = snapshot.groups.find((item) => item.name === '同学');
    assert.ok(group);
    assert.equal(group!.color, '#547b72');
    assert.throws(() => vault.createGroup({ name: '同学', color: '#b9523f' }), /已有名为/);
    assert.throws(() => vault.removeGroup('ungrouped'), /默认分组/);

    snapshot = vault.createPerson({ name: '小满', groupId: group!.id, note: '' });
    const person = snapshot.people[0];
    assert.equal(person.name, '小满');
    assert.throws(() => vault.removeGroup(group!.id), /还有 1 位联系人/);

    snapshot = vault.createOccasion({ ...occasionInput, personId: person.id });
    const created = snapshot.occasions[0];
    assert.equal(created.title, '小满的生日');
    assert.equal(created.personId, person.id);
    assert.equal(created.reminderOffsetDays, 1);

    snapshot = vault.updateOccasion(created.id, { ...occasionInput, personId: person.id, title: '小满生辰' });
    assert.equal(snapshot.occasions[0].title, '小满生辰');
    assert.equal(snapshot.occasions[0].personId, person.id);

    snapshot = vault.createTodo(todoInput);
    const task = snapshot.todos[0];
    assert.equal(task.completed, false);
    snapshot = vault.toggleTodo(task.id, true);
    assert.equal(snapshot.todos[0].completed, true);
    assert.ok(snapshot.todos[0].completedAt);
    snapshot = vault.toggleTodo(task.id, false);
    assert.equal(snapshot.todos[0].completedAt, null);
    snapshot = vault.removeTodo(task.id);
    assert.equal(snapshot.todos.length, 0);

    snapshot = vault.removePerson(person.id, false);
    assert.equal(snapshot.people.length, 0);
    assert.equal(snapshot.occasions[0].personId, null);
    assert.equal(snapshot.occasions[0].title, '小满生辰');
    snapshot = vault.removeOccasion(snapshot.occasions[0].id);
    assert.equal(snapshot.occasions.length, 0);
    snapshot = vault.removeGroup(group!.id);
    assert.equal(snapshot.groups.some((item) => item.id === group!.id), false);
  } finally {
    vault.close();
  }
});

test('删除人物时可以选择一并删去与他有关的纪念', () => {
  const vault = new Vault(':memory:');
  try {
    let snapshot = vault.createPerson({ name: '暂客', groupId: 'ungrouped', note: '' });
    const person = snapshot.people[0];
    snapshot = vault.createOccasion({ ...occasionInput, personId: person.id, reminderEnabled: false });
    assert.equal(snapshot.occasions.length, 1);
    snapshot = vault.removePerson(person.id, true);
    assert.equal(snapshot.occasions.length, 0);
  } finally {
    vault.close();
  }
});

test('提醒收发：同一事件只记录一次，错过可补报，完成待办即关闭提醒', () => {
  const vault = new Vault(':memory:');
  try {
    let snapshot = vault.createOccasion(occasionInput);
    const occ = snapshot.occasions[0];
    const candidates = computeDueReminderCandidates([occ], [], localTime('2026-04-11', '09:00'), 7);
    assert.equal(candidates.length, 1);
    assert.equal(vault.recordReminderDelivery(candidates[0], 'missed', localTime('2026-04-11', '13:00')), true);
    assert.equal(vault.recordReminderDelivery(candidates[0], 'missed', localTime('2026-04-11', '13:01')), false);
    snapshot = vault.snapshot();
    assert.equal(snapshot.missedReminders.length, 1);
    assert.equal(snapshot.missedReminders[0].scheduledAt, localTime('2026-04-11', '09:00').toISOString());
    snapshot = vault.dismissReminder(candidates[0].key);
    assert.equal(snapshot.missedReminders.length, 0);
    assert.equal(vault.reminderDeliveries().length, 1);

    snapshot = vault.createTodo(todoInput);
    const task = snapshot.todos[0];
    const todoCandidates = computeDueReminderCandidates([], [task], localTime('2026-04-11', '09:00'), 7);
    assert.equal(todoCandidates.length, 1);
    assert.equal(vault.recordReminderDelivery(todoCandidates[0], 'delivered', localTime('2026-04-11', '09:00')), true);
    snapshot = vault.toggleTodo(task.id, true);
    assert.equal(computeDueReminderCandidates([], snapshot.todos, localTime('2026-04-12', '09:00'), 7).length, 0);
  } finally {
    vault.close();
  }
});

test('备份：导出数据可以完整导入另一本册，重复导入不增加副本', () => {
  const source = new Vault(':memory:');
  const target = new Vault(':memory:');
  try {
    let snapshot = source.createGroup({ name: '故友', color: '#526986' });
    const group = snapshot.groups.find((item) => item.name === '故友')!;
    snapshot = source.createPerson({ name: '阿棠', groupId: group.id, note: '初识于秋分' });
    const person = snapshot.people[0];
    snapshot = source.createOccasion({ ...occasionInput, personId: person.id, calendar: 'lunar', year: 1998, month: 8, day: 15, title: '阿棠的生日', reminderOffsetDays: 2 });
    snapshot = source.createTodo(todoInput);
    const envelope = JSON.parse(JSON.stringify(source.exportBackup('1.0.0')));
    assert.equal(envelope.format, 'suishijian-backup');
    const before = source.counts();
    // The target's built-in “未分组” shares the same id and is reused, not duplicated.
    const added = target.importBackup(envelope.data);
    assert.equal(added.groups, before.groups - 1);
    assert.equal(added.people, before.people);
    assert.equal(added.occasions, before.occasions);
    assert.equal(added.todos, before.todos);
    assert.deepEqual(target.counts(), before);
    assert.equal(target.snapshot().occasions[0].title, '阿棠的生日');
    assert.equal(target.snapshot().people[0].groupId, target.snapshot().groups.find((item) => item.name === '故友')!.id);
    // Importing the same backup again must not duplicate any entity.
    assert.deepEqual(target.importBackup(envelope.data), { groups: 0, people: 0, occasions: 0, relationships: 0, todos: 0, reminderDeliveries: 0, diaries: 0, diaryImages: 0 });
    assert.deepEqual(target.counts(), before);
  } finally {
    source.close();
    target.close();
  }
});

test('校验：非法日期、非法时间、起止倒置与超长文本均被拒绝', () => {
  assert.throws(() => validateOccasionInput({ ...occasionInput, year: 2025, month: 2, day: 29 }), /只有 28 天/);
  assert.throws(() => validateOccasionInput({ ...occasionInput, month: 13 }), /月份/);
  assert.throws(() => validateOccasionInput({ ...occasionInput, reminderTime: '25:00' }), /提醒时间/);
  assert.throws(() => validateOccasionInput({ ...occasionInput, reminderOffsetDays: 32 }), /提前提醒/);
  assert.throws(() => validateTodoInput({ ...todoInput, startDate: '2026-04-13' }), /不能早于/);
  assert.throws(() => validateTodoInput({ ...todoInput, startDate: '2026-04-12', allDay: false, startTime: '15:00', endTime: '14:00' }), /不能早于/);
  assert.throws(() => validateTodoInput({ ...todoInput, reminderLeadMinutes: 10081 }), /七天以内/);
  assert.throws(() => validateTodoInput({ ...todoInput, title: '' }), /请填写/);
});

test('CSV 与名单：引号、逗号和换行可往返，模板五行均有效', () => {
  const rows = [['姓名', '备注'], ['阿棠', '含,逗号与"引号"\n以及换行']];
  const csv = toCsv(rows);
  assert.deepEqual(parseCsv(csv), rows);
  assert.throws(() => parseCsv('姓名,日期\n"未闭合,2020-01-01'), /未闭合/);
  const parsed = parseRosterCsv(rosterTemplateCsv());
  assert.equal(parsed.invalid.length, 0);
  assert.equal(parsed.valid.length, 5);
  assert.equal(parsed.valid.find((row) => row.name === '林清和')?.calendar, 'solar');
  assert.equal(parsed.valid.find((row) => row.name === '周晚晴')?.calendar, 'lunar');
  assert.equal(parsed.valid.find((row) => row.name === '还书给沈老师')?.recurrence, 'once');
  const duplicate = '姓名,日期\n小满,04-12\n小满,04-12\n';
  const duplicateParsed = parseRosterCsv(duplicate);
  assert.equal(duplicateParsed.valid.length, 1);
  assert.equal(duplicateParsed.invalid.length, 1);
});

test('分组排序：reorder 按给定顺序保存，并拒绝缺漏、重复或未知的分组名单', () => {
  const vault = new Vault(':memory:');
  try {
    vault.createGroup({ name: '同学', color: '#547B72' });
    const snapshot = vault.createGroup({ name: '故友', color: '#526986' });
    assert.deepEqual(snapshot.groups.map((group) => group.name), ['未分组', '同学', '故友']);
    const reversed = snapshot.groups.map((group) => group.id).reverse();
    const reordered = vault.reorderGroups(reversed);
    assert.deepEqual(reordered.groups.map((group) => group.name), ['故友', '同学', '未分组']);
    assert.deepEqual(reordered.groups.map((group) => group.sortOrder), [1, 2, 3]);
    assert.deepEqual(vault.snapshot().groups.map((group) => group.name), ['故友', '同学', '未分组'], '重排应持久化在册页里');
    assert.throws(() => vault.reorderGroups(reversed.slice(0, 2)), /分组顺序已变化/);
    assert.throws(() => vault.reorderGroups([reversed[0], reversed[0], reversed[1]]), /分组顺序已变化/);
    assert.throws(() => vault.reorderGroups([...reversed.slice(0, 2), 'missing-group']), /分组顺序已变化/);
    assert.deepEqual(vault.snapshot().groups.map((group) => group.name), ['故友', '同学', '未分组'], '失败的重排不改动册页');
  } finally {
    vault.close();
  }
});
