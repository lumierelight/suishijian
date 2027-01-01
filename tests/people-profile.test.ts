import test from 'node:test';
import assert from 'node:assert/strict';
import { Vault } from '../src/main/data/vault';
import { lifeAgeText, lifeDatesText, lifeFromRecord } from '../src/shared/personLife';
import type { PersonInput } from '../src/shared/types';

const basePerson: PersonInput = { name: '某位朋友', groupId: 'ungrouped', note: '' };

test('人物可以归入多个分组，主要分组决定归属与删除保护', () => {
  const vault = new Vault(':memory:');
  try {
    let snapshot = vault.createGroup({ name: '朋友', color: '#526986' });
    const friends = snapshot.groups.find((group) => group.name === '朋友')!.id;
    snapshot = vault.createGroup({ name: '同学', color: '#697d4d' });
    const classmates = snapshot.groups.find((group) => group.name === '同学')!.id;
    snapshot = vault.createPerson({ ...basePerson, name: '林清和', groupId: classmates, groupIds: [friends, classmates, friends] });
    let person = snapshot.people[0];
    assert.equal(person.groupId, classmates);
    assert.deepEqual(person.groupIds, [classmates, friends]);

    snapshot = vault.updatePerson(person.id, { ...basePerson, name: person.name, groupId: friends });
    person = snapshot.people[0];
    assert.equal(person.groupId, friends);
    assert.deepEqual(person.groupIds, [friends]);

    snapshot = vault.updatePerson(person.id, { ...basePerson, name: person.name, groupId: friends, groupIds: [friends, classmates] });
    assert.throws(() => vault.removeGroup(friends), /还有 1 位联系人/);
    snapshot = vault.updatePerson(person.id, { ...basePerson, name: person.name, groupId: classmates, groupIds: [classmates, friends] });
    snapshot = vault.removeGroup(friends);
    assert.deepEqual(snapshot.people[0].groupIds, [classmates]);
    assert.equal(vault.snapshot().groups.some((group) => group.id === friends), false);
  } finally {
    vault.close();
  }
});

test('生卒年与年龄：可留空、可清空、支持公元前，卒年不得早于生年', () => {
  const vault = new Vault(':memory:');
  try {
    let snapshot = vault.createPerson({ ...basePerson, name: '孔子', groupId: 'ungrouped', birthYear: -551, deathYear: -479 });
    const person = snapshot.people[0];
    assert.equal(person.birthYear, -551);
    assert.equal(person.deathYear, -479);
    assert.equal(lifeDatesText(person), '前 551 年—前 479 年');
    assert.equal(lifeAgeText(person, 2026), '享年 72 岁');
    assert.equal(lifeDatesText({ birthYear: 1996, deathYear: null }), '生于 1996 年');
    assert.equal(lifeAgeText({ birthYear: 1996, deathYear: null }, 2026), '约 30 岁');
    assert.equal(lifeAgeText({ birthYear: null, deathYear: 2020 }, 2026), '');
    assert.equal(lifeAgeText({ birthYear: 2027, deathYear: null }, 2026), '');
    assert.deepEqual(lifeFromRecord({ birthYear: null, deathYear: null }, 1996), { birthYear: 1996, deathYear: null });
    assert.deepEqual(lifeFromRecord({ birthYear: 1994, deathYear: null }, 1996), { birthYear: 1994, deathYear: null });

    assert.throws(() => vault.createPerson({ ...basePerson, name: '倒置', groupId: 'ungrouped', birthYear: 2000, deathYear: 1999 }), /卒年不能早于出生年/);
    assert.throws(() => vault.createPerson({ ...basePerson, name: '错年', groupId: 'ungrouped', birthYear: 99.5 }), /整数/);
    for (const field of ['birthYear', 'deathYear'] as const) {
      snapshot = vault.updatePersonProfile(person.id, { [field]: null });
    }
    assert.equal(snapshot.people[0].birthYear, null);
    assert.equal(snapshot.people[0].deathYear, null);
  } finally {
    vault.close();
  }
});

test('备份完整迁移多分组与生卒年；旧版人物仍能导入', () => {
  const source = new Vault(':memory:');
  const target = new Vault(':memory:');
  try {
    let snapshot = source.createGroup({ name: '故友', color: '#b5893d' });
    const oldFriends = snapshot.groups.find((group) => group.name === '故友')!.id;
    snapshot = source.createGroup({ name: '同窗', color: '#697d4d' });
    const classmates = snapshot.groups.find((group) => group.name === '同窗')!.id;
    snapshot = source.createPerson({ ...basePerson, name: '周晚晴', groupId: classmates, groupIds: [classmates, oldFriends], birthYear: 1998, deathYear: null });
    const envelope = JSON.parse(JSON.stringify(source.exportBackup('2.0.0-test')));
    target.importBackup(envelope.data);
    let imported = target.snapshot().people.find((person) => person.name === '周晚晴')!;
    assert.equal(imported.groupId, classmates);
    assert.deepEqual(imported.groupIds, [classmates, oldFriends]);
    assert.equal(imported.birthYear, 1998);

    const oldShape = JSON.parse(JSON.stringify(envelope.data));
    const legacyGroup = target.snapshot().groups.find((group) => group.name === '故友')!.id;
    oldShape.people = [{ ...oldShape.people[0], id: 'legacy', name: '旧册来客', groupId: legacyGroup, groupIds: undefined, birthYear: undefined, deathYear: undefined }];
    target.importBackup(oldShape);
    imported = target.snapshot().people.find((person) => person.name === '旧册来客')!;
    assert.deepEqual(imported.groupIds, [legacyGroup]);
    assert.equal(imported.birthYear, null);
  } finally { source.close(); target.close(); }
});
