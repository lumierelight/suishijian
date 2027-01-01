import test from 'node:test';
import assert from 'node:assert/strict';
import { Vault } from '../src/main/data/vault';
import type { OccasionInput, PersonInput, TodoInput } from '../src/shared/types';

const basePerson: PersonInput = {
  name: '朋友', groupId: '', note: '', status: '', occupation: '', location: '', bio: '', cared: false
};

const baseOccasion: OccasionInput = {
  title: '同游西湖', kind: 'other', personId: null, calendar: 'solar', recurrence: 'yearly',
  year: 2025, month: 4, day: 2, lunarLeap: false, leapPolicy: 'regular',
  reminderEnabled: false, reminderOffsetDays: 0, reminderTime: '09:00', note: ''
};

const baseTodo: TodoInput = {
  title: '寄一张照片', note: '', startDate: '2026-05-01', endDate: '2026-05-02', allDay: true,
  startTime: null, endTime: null, reminderEnabled: false, reminderLeadMinutes: 0
};

test('特别关心：纪念只可关心已关联的人，待办可关联最多两位关心的人', () => {
  const vault = new Vault(':memory:');
  try {
    const groupId = vault.snapshot().groups[0].id;
    let snapshot = vault.createPerson({ ...basePerson, name: '晏宁', groupId });
    snapshot = vault.createPerson({ ...basePerson, name: '闻溪', groupId });
    snapshot = vault.createPerson({ ...basePerson, name: '迟山', groupId });
    const [a, b, c] = snapshot.people;

    assert.throws(() => vault.createOccasion({ ...baseOccasion, personIds: [a.id], carePersonIds: [b.id] }), /已经?关联|只能从/);
    snapshot = vault.createOccasion({ ...baseOccasion, personIds: [a.id, b.id], carePersonIds: [b.id, b.id] });
    const occasion = snapshot.occasions.find((item) => item.title === baseOccasion.title)!;
    assert.deepEqual(occasion.carePersonIds, [b.id]);
    snapshot = vault.updateOccasion(occasion.id, { ...baseOccasion, personId: a.id, personIds: [a.id], carePersonIds: [a.id] });
    assert.deepEqual(snapshot.occasions[0].carePersonIds, [a.id]);

    assert.throws(() => vault.createTodo({ ...baseTodo, cared: true, carePersonIds: ['no-such-person'] }), /联系人/);
    snapshot = vault.createTodo({ ...baseTodo, cared: true, carePersonIds: [a.id, b.id] });
    const todo = snapshot.todos.find((item) => item.title === baseTodo.title)!;
    assert.deepEqual(todo.carePersonIds, [a.id, b.id]);
    assert.equal(todo.cared, true);
    snapshot = vault.updateTodo(todo.id, { ...baseTodo, cared: false, carePersonIds: [b.id] });
    assert.deepEqual(snapshot.todos[0].carePersonIds, [b.id]);
    assert.equal(snapshot.todos[0].cared, false);
    assert.throws(() => vault.updateTodo(todo.id, { ...baseTodo, carePersonIds: [a.id, b.id, c.id] }), /最多关联两位/);

    // 删除人物后，相关纪念仍留下其他人的名字，但已删除的人不再被点亮。
    snapshot = vault.removePerson(b.id, false);
    assert.deepEqual(snapshot.occasions[0].personIds, [a.id]);
    assert.deepEqual(snapshot.occasions[0].carePersonIds, [a.id]);
    assert.deepEqual(snapshot.todos.find((item) => item.id === todo.id)!.carePersonIds, []);
  } finally {
    vault.close();
  }
});

test('关系小笺：两端规范化、同一对人可记多段关系，并随备份完整迁移', () => {
  const source = new Vault(':memory:');
  const target = new Vault(':memory:');
  try {
    const groupId = source.snapshot().groups[0].id;
    let snapshot = source.createPerson({ ...basePerson, name: '甲', groupId });
    snapshot = source.createPerson({ ...basePerson, name: '乙', groupId });
    const [first, second] = snapshot.people;
    assert.throws(() => source.createRelationship({ personAId: first.id, personBId: first.id, aCallsB: '自己', bCallsA: '', note: '' }), /不同的人/);
    assert.throws(() => source.createRelationship({ personAId: first.id, personBId: second.id, aCallsB: '', bCallsA: '', note: '' }), /称呼/);

    snapshot = source.createRelationship({ personAId: second.id, personBId: first.id, aCallsB: '乙叫甲', bCallsA: '甲叫乙', note: '同窗' });
    const relation = snapshot.relationships[0];
    assert.ok(relation.personAId < relation.personBId);
    assert.equal(relation.personAId === first.id ? relation.aCallsB : relation.bCallsA, '甲叫乙');
    snapshot = source.createRelationship({ personAId: first.id, personBId: second.id, aCallsB: '甲叫乙', bCallsA: '乙叫甲', note: '后来同路写诗' });
    assert.equal(snapshot.relationships.length, 2);
    const penFriends = snapshot.relationships.find((item) => item.id !== relation.id)!;
    assert.equal(penFriends.personAId, relation.personAId);
    assert.equal(penFriends.personBId, relation.personBId);
    assert.equal(penFriends.aCallsB, relation.aCallsB);
    assert.equal(penFriends.bCallsA, relation.bCallsA);
    assert.equal(relation.note, '同窗');

    // 修订仍是同一段关系：换称呼、换小注、交换甲乙后再规范化，不另生副本。
    snapshot = source.createPerson({ ...basePerson, name: '丙', groupId });
    const third = snapshot.people.find((person) => person.name === '丙')!;
    snapshot = source.createRelationship({ personAId: first.id, personBId: third.id, aCallsB: '同门', bCallsA: '师兄', note: '' });
    const disposable = snapshot.relationships.find((item) => item.personAId === (first.id < third.id ? first.id : third.id) && item.personBId === (first.id < third.id ? third.id : first.id))!;
    assert.throws(() => source.updateRelationship(relation.id, { personAId: first.id, personBId: first.id, aCallsB: '自己', bCallsA: '', note: '' }), /不同的人/);
    snapshot = source.updateRelationship(relation.id, { personAId: second.id, personBId: first.id, aCallsB: '乙的新称呼', bCallsA: '甲的新称呼', note: '同窗，后来也做了同事' });
    const edited = snapshot.relationships.find((item) => item.id === relation.id)!;
    assert.equal(edited.personAId, relation.personAId);
    assert.equal(edited.personBId, relation.personBId);
    assert.equal(edited.personAId === first.id ? edited.aCallsB : edited.bCallsA, '甲的新称呼');
    assert.equal(edited.personAId === first.id ? edited.bCallsA : edited.aCallsB, '乙的新称呼');
    assert.equal(edited.note, '同窗，后来也做了同事');
    assert.equal(snapshot.relationships.length, 3);

    // 拆去一段关系，只带走称呼、小注与连线，人物和纪念都还在。
    snapshot = source.createOccasion({ ...baseOccasion, title: '三个人的茶会', personIds: [first.id, third.id], carePersonIds: [] });
    snapshot = source.removeRelationship(disposable.id);
    assert.equal(snapshot.relationships.length, 2);
    assert.equal(snapshot.people.length, 3);
    assert.equal(snapshot.occasions.find((item) => item.title === '三个人的茶会')?.personIds.length, 2);

    source.createOccasion({ ...baseOccasion, personIds: [first.id, second.id], carePersonIds: [first.id] });
    source.createTodo({ ...baseTodo, carePersonIds: [second.id] });
    const envelope = JSON.parse(JSON.stringify(source.exportBackup('3.0.0-test')));
    const added = target.importBackup(envelope.data);
    assert.equal(added.relationships, 2);
    assert.equal(added.occasions, 2);
    const importedRelation = target.snapshot().relationships.find((item) => item.id === relation.id)!;
    assert.ok(importedRelation, '同对人物的两段关系都应在备份中保留');
    assert.equal(importedRelation.id, relation.id);
    assert.equal(importedRelation.personAId, relation.personAId);
    assert.equal(importedRelation.personBId, relation.personBId);
    assert.equal(importedRelation.aCallsB, edited.aCallsB);
    assert.equal(importedRelation.bCallsA, edited.bCallsA);
    assert.equal(importedRelation.note, edited.note);
    assert.deepEqual(target.snapshot().occasions.find((item) => item.title === baseOccasion.title)?.carePersonIds, [first.id]);
    assert.deepEqual(target.snapshot().todos[0].carePersonIds, [second.id]);
    assert.equal(target.importBackup(envelope.data).relationships, 0);

    // 2.x 备份没有 carePersonIds，也能按旧语义读入。
    const legacy = JSON.parse(JSON.stringify(envelope.data));
    for (const occasion of legacy.occasions) delete occasion.carePersonIds;
    for (const todo of legacy.todos) delete todo.carePersonIds;
    delete legacy.relationships;
    const other = new Vault(':memory:');
    try {
      other.importBackup(legacy);
      assert.ok(other.snapshot().occasions.every((occasion) => occasion.carePersonIds.length === 0));
      assert.ok(other.snapshot().todos.every((todo) => todo.carePersonIds.length === 0));
    } finally {
      other.close();
    }

    const removed = source.removePerson(second.id, false);
    assert.equal(removed.relationships.length, 0);
    assert.deepEqual(removed.todos[0].carePersonIds, []);
  } finally {
    source.close();
    target.close();
  }
});
