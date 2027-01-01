import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Vault } from '../src/main/data/vault';
import { seedDemo } from '../src/main/data/seed';
import { validateOccasionInput, validatePersonInput } from '../src/main/data/validation';
import { lifeAgeText, lifeDatesText } from '../src/shared/personLife';
import type { BackupData, Occasion, OccasionInput, Person, PersonInput } from '../src/shared/types';

const personInput = (name: string, patch: Partial<PersonInput> = {}): PersonInput => ({
  name,
  groupId: 'ungrouped',
  note: '',
  ...patch
});

function addPerson(vault: Vault, name: string, patch: Partial<PersonInput> = {}): Person {
  const snapshot = vault.createPerson(personInput(name, patch));
  const person = snapshot.people.find((item) => item.name === name);
  assert.ok(person, `未创建人物 ${name}`);
  return person;
}

const BASE_OCCASION: OccasionInput = {
  title: '自定义纪念',
  kind: 'other',
  personId: null,
  calendar: 'solar',
  recurrence: 'yearly',
  year: null,
  month: 1,
  day: 1,
  lunarLeap: false,
  leapPolicy: 'regular',
  reminderEnabled: false,
  reminderOffsetDays: 0,
  reminderTime: '09:00',
  note: ''
};

function occasionInputOf(occasion: Occasion, patch: Partial<OccasionInput> = {}): OccasionInput {
  return {
    title: occasion.title,
    kind: occasion.kind,
    personId: occasion.personId,
    personIds: occasion.personIds,
    carePersonIds: occasion.carePersonIds,
    calendar: occasion.calendar,
    recurrence: occasion.recurrence,
    year: occasion.year,
    month: occasion.month,
    day: occasion.day,
    lunarLeap: occasion.lunarLeap,
    leapPolicy: occasion.leapPolicy,
    reminderEnabled: occasion.reminderEnabled,
    reminderOffsetDays: occasion.reminderOffsetDays,
    reminderTime: occasion.reminderTime,
    reminderSound: occasion.reminderSound,
    time: occasion.time,
    lifeSource: occasion.lifeSource,
    note: occasion.note,
    ...patch
  };
}

function autoOccasions(vault: Vault, personId: string, source: 'birth' | 'death'): Occasion[] {
  return vault.snapshot().occasions.filter((item) => item.personId === personId && item.lifeSource === source);
}

test('完整生日 + 时刻：新建自动生辰，改期改名同步，清空日期删除', () => {
  const vault = new Vault(':memory:');
  const person = addPerson(vault, '林清和', { birthYear: 1996, birthMonth: 4, birthDay: 12, birthTime: '08:30' });
  assert.equal(person.birthMonth, 4);
  assert.equal(person.birthDay, 12);
  assert.equal(person.birthTime, '08:30');
  assert.equal(person.deathMonth, null);

  let auto = autoOccasions(vault, person.id, 'birth');
  assert.equal(auto.length, 1);
  const eventId = auto[0].id;
  assert.equal(auto[0].title, '林清和的生日');
  assert.equal(auto[0].kind, 'birthday');
  assert.equal(auto[0].calendar, 'solar');
  assert.equal(auto[0].recurrence, 'yearly');
  assert.equal(auto[0].year, 1996);
  assert.equal(auto[0].month, 4);
  assert.equal(auto[0].day, 12);
  assert.equal(auto[0].time, '08:30');
  assert.equal(auto[0].lifeSource, 'birth');
  assert.equal(auto[0].personId, person.id);
  assert.deepEqual(auto[0].personIds, [person.id]);
  assert.equal(auto[0].reminderEnabled, true);
  assert.equal(auto[0].reminderOffsetDays, 0);
  assert.equal(auto[0].reminderTime, '09:00');
  assert.equal(auto[0].note, '');
  assert.equal(vault.snapshot().occasions.length, 1);

  vault.updatePersonProfile(person.id, { birthMonth: 5, birthDay: 6, birthTime: '07:05' });
  auto = autoOccasions(vault, person.id, 'birth');
  assert.equal(auto.length, 1);
  assert.equal(auto[0].id, eventId);
  assert.equal(auto[0].year, 1996);
  assert.equal(auto[0].month, 5);
  assert.equal(auto[0].day, 6);
  assert.equal(auto[0].time, '07:05');

  // 只传姓名等旧字段时，新字段保持原值；默认标题跟随改名，同一条事件原地更新。
  const renamed = vault.updatePerson(person.id, { name: '林知夏', groupId: 'ungrouped', note: '改名' });
  const renamedPerson = renamed.people.find((item) => item.id === person.id);
  assert.ok(renamedPerson);
  assert.equal(renamedPerson.birthYear, 1996);
  assert.equal(renamedPerson.birthMonth, 5);
  assert.equal(renamedPerson.birthDay, 6);
  assert.equal(renamedPerson.birthTime, '07:05');
  auto = autoOccasions(vault, person.id, 'birth');
  assert.equal(auto.length, 1);
  assert.equal(auto[0].id, eventId);
  assert.equal(auto[0].title, '林知夏的生日');

  // 仅清时刻：日期完整，事件保留、time 为空。
  vault.updatePersonProfile(person.id, { birthTime: null });
  auto = autoOccasions(vault, person.id, 'birth');
  assert.equal(auto.length, 1);
  assert.equal(auto[0].time, null);
  assert.equal(auto[0].title, '林知夏的生日');

  // 局部更新只改传进来的字段；把日单独清空会造成月日不成对，被拒绝且不落库。
  assert.throws(() => vault.updatePersonProfile(person.id, { birthDay: null }), /成对/);
  assert.equal(autoOccasions(vault, person.id, 'birth')[0].month, 5);
  assert.equal(autoOccasions(vault, person.id, 'birth')[0].day, 6);
  vault.updatePersonProfile(person.id, { birthMonth: 4 });
  assert.equal(autoOccasions(vault, person.id, 'birth')[0].month, 4);
  assert.equal(autoOccasions(vault, person.id, 'birth')[0].day, 6);
  vault.updatePersonProfile(person.id, { birthMonth: 5 });

  // 时刻恢复后再清空月日：自动事件删除，仅保留年份。
  vault.updatePersonProfile(person.id, { birthTime: '21:15' });
  assert.equal(autoOccasions(vault, person.id, 'birth')[0].time, '21:15');
  vault.updatePersonProfile(person.id, { birthMonth: null, birthDay: null, birthTime: null });
  assert.equal(autoOccasions(vault, person.id, 'birth').length, 0);
  assert.equal(vault.snapshot().occasions.length, 0);
  const onlyYear = vault.snapshot().people.find((item) => item.id === person.id);
  assert.ok(onlyYear);
  assert.equal(onlyYear.birthYear, 1996);
  assert.equal(onlyYear.birthMonth, null);
  assert.equal(onlyYear.birthDay, null);
  assert.equal(onlyYear.birthTime, null);
});

test('完整忌日 + 时刻：自动建忌日、改期同步、清空删除；仅年不建', () => {
  const vault = new Vault(':memory:');
  const person = addPerson(vault, '沈念', { deathYear: 2020, deathMonth: 2, deathDay: 12, deathTime: '07:10' });
  let auto = autoOccasions(vault, person.id, 'death');
  assert.equal(auto.length, 1);
  const eventId = auto[0].id;
  assert.equal(auto[0].title, '沈念的忌日');
  assert.equal(auto[0].kind, 'memorial');
  assert.equal(auto[0].calendar, 'solar');
  assert.equal(auto[0].recurrence, 'yearly');
  assert.equal(auto[0].year, 2020);
  assert.equal(auto[0].month, 2);
  assert.equal(auto[0].day, 12);
  assert.equal(auto[0].time, '07:10');
  assert.equal(auto[0].lifeSource, 'death');
  assert.deepEqual(auto[0].personIds, [person.id]);
  assert.equal(autoOccasions(vault, person.id, 'birth').length, 0);

  vault.updatePersonProfile(person.id, { deathYear: 2021, deathMonth: 3, deathDay: 14, deathTime: '06:05' });
  auto = autoOccasions(vault, person.id, 'death');
  assert.equal(auto.length, 1);
  assert.equal(auto[0].id, eventId);
  assert.equal(auto[0].year, 2021);
  assert.equal(auto[0].month, 3);
  assert.equal(auto[0].day, 14);
  assert.equal(auto[0].time, '06:05');
  assert.equal(auto[0].kind, 'memorial');
  assert.equal(auto[0].title, '沈念的忌日');

  vault.updatePersonProfile(person.id, { deathMonth: null, deathDay: null, deathTime: null });
  assert.equal(autoOccasions(vault, person.id, 'death').length, 0);
  assert.equal(vault.snapshot().occasions.length, 0);
  assert.equal(vault.snapshot().people[0].deathYear, 2021);

  // 只有卒年时不能填时刻。
  assert.throws(() => vault.updatePersonProfile(person.id, { deathTime: '06:05' }), /完整的卒年、月、日/);
  assert.equal(vault.snapshot().people[0].deathTime, null);
});

test('已有同人同类型公历周年纪念被认领：不重复，保留标题、提醒与备注', () => {
  const vault = new Vault(':memory:');
  const person = addPerson(vault, '沈知远', { birthYear: 1996 });
  const created = vault.createOccasion({
    ...BASE_OCCASION,
    title: '知远的生辰',
    kind: 'birthday',
    personId: person.id,
    year: 1996,
    month: 4,
    day: 12,
    reminderEnabled: true,
    reminderOffsetDays: 3,
    reminderTime: '08:15',
    reminderSound: 'wood',
    note: '寄一张旧书签'
  });
  const manualId = created.occasions[0].id;

  vault.updatePersonProfile(person.id, { birthMonth: 4, birthDay: 12, birthTime: '08:30' });
  let snapshot = vault.snapshot();
  assert.equal(snapshot.occasions.length, 1);
  let claimed = snapshot.occasions[0];
  assert.equal(claimed.id, manualId);
  assert.equal(claimed.lifeSource, 'birth');
  assert.equal(claimed.time, '08:30');
  assert.equal(claimed.title, '知远的生辰');
  assert.equal(claimed.kind, 'birthday');
  assert.equal(claimed.calendar, 'solar');
  assert.equal(claimed.recurrence, 'yearly');
  assert.equal(claimed.personId, person.id);
  assert.deepEqual(claimed.personIds, [person.id]);
  assert.equal(claimed.reminderEnabled, true);
  assert.equal(claimed.reminderOffsetDays, 3);
  assert.equal(claimed.reminderTime, '08:15');
  assert.equal(claimed.reminderSound, 'wood');
  assert.equal(claimed.note, '寄一张旧书签');

  // 认领之后由自动联动管理：改期原地更新，自定义标题仍保留。
  vault.updatePersonProfile(person.id, { birthDay: 13 });
  claimed = autoOccasions(vault, person.id, 'birth')[0];
  assert.equal(vault.snapshot().occasions.length, 1);
  assert.equal(claimed.id, manualId);
  assert.equal(claimed.day, 13);
  assert.equal(claimed.title, '知远的生辰');
  assert.equal(claimed.reminderOffsetDays, 3);
  assert.equal(claimed.note, '寄一张旧书签');

  snapshot = vault.updatePersonProfile(person.id, { birthTime: null });
  claimed = autoOccasions(vault, person.id, 'birth')[0];
  assert.equal(claimed.id, manualId);
  assert.equal(claimed.time, null);
  assert.equal(claimed.title, '知远的生辰');

  // 清空月日后，认领的事件随自动管理一并删除。
  vault.updatePersonProfile(person.id, { birthMonth: null, birthDay: null });
  assert.equal(vault.snapshot().occasions.length, 0);
});

test('仅同人同类型但历法/日期不同，或未关联此人的手工纪念不被认领，也不误删', () => {
  const vault = new Vault(':memory:');
  const person = addPerson(vault, '周晚晴', { birthYear: 1998 });
  const lunar = vault.createOccasion({
    ...BASE_OCCASION,
    title: '阿晴的农历生辰',
    kind: 'birthday',
    personId: person.id,
    calendar: 'lunar',
    year: 1998,
    month: 8,
    day: 15
  }).occasions[0];
  const otherDay = vault.createOccasion({
    ...BASE_OCCASION,
    title: '阿晴的公历生辰旧记',
    kind: 'birthday',
    personId: person.id,
    year: 1998,
    month: 8,
    day: 16
  }).occasions[0];

  vault.updatePersonProfile(person.id, { birthMonth: 8, birthDay: 15, birthTime: '09:00' });
  let snapshot = vault.snapshot();
  assert.equal(snapshot.occasions.length, 3);
  const auto = autoOccasions(vault, person.id, 'birth');
  assert.equal(auto.length, 1);
  assert.equal(auto[0].month, 8);
  assert.equal(auto[0].day, 15);
  assert.equal(auto[0].time, '09:00');
  assert.equal(auto[0].calendar, 'solar');
  assert.equal(snapshot.occasions.find((item) => item.id === lunar.id)?.lifeSource, null);
  assert.equal(snapshot.occasions.find((item) => item.id === otherDay.id)?.lifeSource, null);

  // 未关联人物、但同类型同日的手工纪念也不被认领。
  const unlinked = vault.createOccasion({
    ...BASE_OCCASION,
    title: '不属于她的生辰',
    kind: 'birthday',
    personId: null,
    year: 1998,
    month: 8,
    day: 15
  }).occasions.find((item) => item.title === '不属于她的生辰');
  assert.ok(unlinked);
  vault.updatePersonProfile(person.id, { birthTime: '09:30' });
  snapshot = vault.snapshot();
  assert.equal(snapshot.occasions.length, 4);
  assert.equal(autoOccasions(vault, person.id, 'birth')[0].time, '09:30');
  const unlinkedAfter = snapshot.occasions.find((item) => item.id === unlinked.id);
  assert.ok(unlinkedAfter);
  assert.equal(unlinkedAfter.lifeSource, null);
  assert.equal(unlinkedAfter.personId, null);
  assert.equal(unlinkedAfter.time, null);

  // 清空完整日期：只删除自动事件，三条手工纪念都保留。
  vault.updatePersonProfile(person.id, { birthMonth: null, birthDay: null, birthTime: null });
  snapshot = vault.snapshot();
  assert.equal(autoOccasions(vault, person.id, 'birth').length, 0);
  assert.equal(snapshot.occasions.length, 3);
  for (const id of [lunar.id, otherDay.id, unlinked.id]) {
    const kept = snapshot.occasions.find((item) => item.id === id);
    assert.ok(kept);
    assert.equal(kept.lifeSource, null);
  }
});

test('removePerson：自动管理的生辰/忌日随人物删除，手动事件走旧逻辑，不影响他人', () => {
  const vault = new Vault(':memory:');
  const a = addPerson(vault, '阿棠', {
    birthYear: 1996,
    birthMonth: 4,
    birthDay: 12,
    birthTime: '08:30',
    deathYear: 2060,
    deathMonth: 1,
    deathDay: 2,
    deathTime: '03:04'
  });
  assert.equal(autoOccasions(vault, a.id, 'birth').length, 1);
  assert.equal(autoOccasions(vault, a.id, 'death').length, 1);
  const manualA = vault.createOccasion({
    ...BASE_OCCASION,
    title: '与阿棠的约定',
    personId: a.id,
    year: 2024,
    month: 4,
    day: 12
  }).occasions.find((item) => item.title === '与阿棠的约定');
  assert.ok(manualA);

  const b = addPerson(vault, '小满', { birthYear: 2000, birthMonth: 5, birthDay: 5, birthTime: '05:05' });
  const autoB = autoOccasions(vault, b.id, 'birth')[0];
  assert.ok(autoB);

  let snapshot = vault.removePerson(a.id, false);
  assert.equal(snapshot.people.some((item) => item.id === a.id), false);
  assert.equal(snapshot.occasions.filter((item) => item.personId === a.id).length, 0);
  const keptManual = snapshot.occasions.find((item) => item.id === manualA.id);
  assert.ok(keptManual);
  assert.equal(keptManual.lifeSource, null);
  assert.equal(keptManual.personId, null);
  const keptB = snapshot.occasions.find((item) => item.id === autoB.id);
  assert.ok(keptB);
  assert.equal(keptB.lifeSource, 'birth');
  assert.equal(keptB.time, '05:05');
  assert.equal(keptB.personId, b.id);
  assert.deepEqual(keptB.personIds, [b.id]);
  assert.equal(snapshot.occasions.length, 2);

  const c = addPerson(vault, '阿澜', { birthYear: 1990, birthMonth: 1, birthDay: 1 });
  const manualC = vault.createOccasion({
    ...BASE_OCCASION,
    title: '阿澜的手工纪念',
    personId: c.id
  }).occasions.find((item) => item.title === '阿澜的手工纪念');
  assert.ok(manualC);
  snapshot = vault.removePerson(c.id, true);
  assert.equal(snapshot.occasions.some((item) => item.id === manualC.id), false);
  assert.equal(snapshot.occasions.some((item) => item.personId === c.id), false);
  assert.equal(snapshot.occasions.find((item) => item.id === autoB.id)?.lifeSource, 'birth');
  assert.equal(snapshot.occasions.length, 2);
});

test('validatePersonInput：旧式只写年份合法，月日、闰年、时刻、先后校验', () => {
  const oldStyle = validatePersonInput(personInput('旧式人物', { birthYear: 1996, deathYear: 2020 }));
  assert.equal(oldStyle.birthMonth, null);
  assert.equal(oldStyle.birthDay, null);
  assert.equal(oldStyle.birthTime, null);
  assert.equal(oldStyle.deathMonth, null);
  assert.equal(oldStyle.deathDay, null);
  assert.equal(oldStyle.deathTime, null);
  assert.equal(validatePersonInput(personInput('空白人物')).birthMonth, null);

  const full = validatePersonInput(personInput('完整人物', {
    birthYear: 1996,
    birthMonth: 4,
    birthDay: 12,
    birthTime: '08:30',
    deathYear: 2060,
    deathMonth: 1,
    deathDay: 2,
    deathTime: '03:04'
  }));
  assert.equal(full.birthMonth, 4);
  assert.equal(full.birthDay, 12);
  assert.equal(full.birthTime, '08:30');
  assert.equal(full.deathMonth, 1);
  assert.equal(full.deathDay, 2);
  assert.equal(full.deathTime, '03:04');

  const bad = (patch: Partial<PersonInput>, message: RegExp) => {
    assert.throws(() => validatePersonInput(personInput('校验', patch)), message);
  };

  // 月日成对，且只有有年份才能填。
  bad({ birthYear: 1996, birthMonth: 4 }, /出生月份和日期需要成对填写/);
  bad({ birthYear: 1996, birthDay: 12 }, /出生月份和日期需要成对填写/);
  bad({ deathYear: 2020, deathMonth: 2 }, /去世月份和日期需要成对填写/);
  bad({ deathYear: 2020, deathDay: 12 }, /去世月份和日期需要成对填写/);
  bad({ birthMonth: 4, birthDay: 12 }, /请先填写出生年/);
  bad({ deathMonth: 2, deathDay: 12 }, /请先填写卒年/);
  bad({ birthYear: 1996, deathMonth: 2, deathDay: 12 }, /请先填写卒年/);

  // 月份 1..12、整数；日按公历闰年校验。
  bad({ birthYear: 1996, birthMonth: 0, birthDay: 1 }, /出生月份需在 1–12 之间/);
  bad({ birthYear: 1996, birthMonth: 13, birthDay: 1 }, /出生月份需在 1–12 之间/);
  bad({ birthYear: 1996, birthMonth: 4.5, birthDay: 1 }, /出生月份需为整数/);
  bad({ birthYear: 1996, birthMonth: 4, birthDay: 0 }, /出生日期不正确/);
  bad({ birthYear: 1996, birthMonth: 4, birthDay: 31 }, /1996年4月只有 30 天/);
  bad({ birthYear: 1996, birthMonth: 2, birthDay: 30 }, /1996年2月只有 29 天/);
  bad({ birthYear: 2025, birthMonth: 2, birthDay: 29 }, /2025年2月只有 28 天/);
  bad({ deathYear: 2020, deathMonth: 2, deathDay: 30 }, /2020年2月只有 29 天/);
  bad({ deathYear: 2020, deathMonth: 13, deathDay: 1 }, /去世月份需在 1–12 之间/);
  assert.doesNotThrow(() => validatePersonInput(personInput('闰日', { birthYear: 2024, birthMonth: 2, birthDay: 29 })));
  assert.doesNotThrow(() => validatePersonInput(personInput('闰日', { birthYear: 2000, birthMonth: 2, birthDay: 29 })));

  // 严格 HH:mm，且填时刻必须有完整年月日。
  for (const value of ['8:30', '24:00', '12:60', '08:30:00', ' 08:30', '0830', '08：30']) {
    bad({ birthYear: 1996, birthMonth: 4, birthDay: 12, birthTime: value }, /出生时刻格式不正确，请使用 HH:mm/);
    bad({ deathYear: 2020, deathMonth: 2, deathDay: 12, deathTime: value }, /去世时刻格式不正确，请使用 HH:mm/);
  }
  assert.doesNotThrow(() => validatePersonInput(personInput('零点', { birthYear: 1996, birthMonth: 4, birthDay: 12, birthTime: '00:00' })));
  assert.doesNotThrow(() => validatePersonInput(personInput('末刻', { deathYear: 2020, deathMonth: 2, deathDay: 12, deathTime: '23:59' })));
  bad({ birthYear: 1996, birthTime: '08:30' }, /请先填写完整的出生年、月、日/);
  bad({ deathYear: 2020, deathTime: '06:00' }, /请先填写完整的卒年、月、日/);
  bad({ birthYear: 1996, birthMonth: 4, birthDay: 12, deathYear: 2020, deathTime: '06:00' }, /请先填写完整的卒年、月、日/);

  // 生卒先后：双方完整时先按日期，同日再比时刻。
  bad({ birthYear: 2000, birthMonth: 5, birthDay: 5, deathYear: 2000, deathMonth: 5, deathDay: 4 }, /卒日不能早于出生日期/);
  bad({ birthYear: 2000, birthMonth: 5, birthDay: 5, deathYear: 1999, deathMonth: 12, deathDay: 31 }, /卒日不能早于出生日期/);
  bad({
    birthYear: 2000, birthMonth: 5, birthDay: 5, birthTime: '08:00',
    deathYear: 2000, deathMonth: 5, deathDay: 5, deathTime: '07:59'
  }, /卒时时刻不能早于出生时刻/);
  assert.doesNotThrow(() => validatePersonInput(personInput('同日同时', {
    birthYear: 2000, birthMonth: 5, birthDay: 5, birthTime: '08:00',
    deathYear: 2000, deathMonth: 5, deathDay: 5, deathTime: '08:00'
  })));
  assert.doesNotThrow(() => validatePersonInput(personInput('同日无卒时', {
    birthYear: 2000, birthMonth: 5, birthDay: 5, birthTime: '08:00',
    deathYear: 2000, deathMonth: 5, deathDay: 5
  })));
  assert.doesNotThrow(() => validatePersonInput(personInput('同日无生时', {
    birthYear: 2000, birthMonth: 5, birthDay: 5,
    deathYear: 2000, deathMonth: 5, deathDay: 5, deathTime: '00:00'
  })));

  // 信息不全时退回旧的年份比较。
  bad({ birthYear: 2000, deathYear: 1999 }, /卒年不能早于出生年/);
  bad({ birthYear: 2000, birthMonth: 5, birthDay: 5, deathYear: 1999 }, /卒年不能早于出生年/);
  assert.doesNotThrow(() => validatePersonInput(personInput('生完整卒仅年', {
    birthYear: 2000, birthMonth: 5, birthDay: 5, deathYear: 2000
  })));
  assert.doesNotThrow(() => validatePersonInput(personInput('无生年有卒年',  { deathYear: 1999 })));
});

test('validateOccasionInput 与 Vault：time/lifeSource 默认 null、严格校验，非法输入不落库', () => {
  const defaults = validateOccasionInput(BASE_OCCASION);
  assert.equal(defaults.time, null);
  assert.equal(defaults.lifeSource, null);

  const filled = validateOccasionInput({ ...BASE_OCCASION, time: '18:30', lifeSource: 'death' });
  assert.equal(filled.time, '18:30');
  assert.equal(filled.lifeSource, 'death');
  for (const source of ['birth', 'death'] as const) {
    assert.equal(validateOccasionInput({ ...BASE_OCCASION, lifeSource: source }).lifeSource, source);
  }
  assert.equal(validateOccasionInput({ ...BASE_OCCASION, time: '', lifeSource: null }).time, null);
  assert.equal(validateOccasionInput({ ...BASE_OCCASION, lifeSource: '' as unknown as null }).lifeSource, null);

  for (const value of ['8:30', '24:00', '12:60', '18:30:00', ' 18:30']) {
    assert.throws(() => validateOccasionInput({ ...BASE_OCCASION, time: value }), /纪念日时刻格式不正确/);
  }
  assert.throws(
    () => validateOccasionInput({ ...BASE_OCCASION, lifeSource: 'other' as unknown as 'birth' }),
    /纪念日来源只能为 birth、death 或留空/
  );

  const vault = new Vault(':memory:');
  const before = vault.snapshot();
  assert.throws(() => vault.createPerson(personInput('非法月日', { birthYear: 2025, birthMonth: 2, birthDay: 29 })), /2025年2月只有 28 天/);
  assert.throws(() => vault.createPerson(personInput('非法时刻', { birthYear: 2000, birthMonth: 1, birthDay: 1, birthTime: '8:00' })), /出生时刻格式不正确/);
  assert.throws(() => vault.createPerson(personInput('无日期有时刻', { birthYear: 2000, birthTime: '08:00' })), /请先填写完整的出生年、月、日/);
  assert.throws(() => vault.createPerson(personInput('先后颠倒', {
    birthYear: 2000, birthMonth: 5, birthDay: 5, deathYear: 2000, deathMonth: 5, deathDay: 4
  })), /卒日不能早于出生日期/);
  let snapshot = vault.snapshot();
  assert.equal(snapshot.people.length, before.people.length);
  assert.equal(snapshot.occasions.length, 0);

  const person = addPerson(vault, '落库校验', { birthYear: 2000, birthMonth: 5, birthDay: 5 });
  assert.throws(() => vault.updatePersonProfile(person.id, { deathYear: 2000, deathMonth: 5, deathDay: 5, deathTime: '25:00' }), /去世时刻格式不正确/);
  assert.throws(() => vault.createOccasion({ ...BASE_OCCASION, title: '坏时刻', time: '9:00' }), /纪念日时刻格式不正确/);
  assert.throws(() => vault.createOccasion({ ...BASE_OCCASION, title: '坏来源', lifeSource: 'other' as unknown as 'birth' }), /纪念日来源只能为/);
  snapshot = vault.snapshot();
  assert.equal(snapshot.people.find((item) => item.id === person.id)?.deathDay, null);
  assert.equal(snapshot.occasions.some((item) => item.title === '坏时刻' || item.title === '坏来源'), false);
  assert.equal(snapshot.occasions.length, 1);
});

test('公元前完整生卒：人物保留，但不建自动纪念；年份变为公元后时再建，回到公元前时清理', () => {
  const vault = new Vault(':memory:');
  const person = addPerson(vault, '古贤', { birthYear: -551, birthMonth: 9, birthDay: 28, birthTime: '08:00' });
  assert.equal(person.birthYear, -551);
  assert.equal(person.birthMonth, 9);
  assert.equal(person.birthDay, 28);
  assert.equal(autoOccasions(vault, person.id, 'birth').length, 0);
  assert.equal(vault.snapshot().occasions.length, 0);

  // 年份 1 起才在纪念日格式（1..9999）范围内，可维护。
  vault.updatePersonProfile(person.id, { birthYear: 100, birthMonth: 9, birthDay: 28, birthTime: '08:00' });
  const auto = autoOccasions(vault, person.id, 'birth');
  assert.equal(auto.length, 1);
  assert.equal(auto[0].year, 100);
  assert.equal(auto[0].time, '08:00');

  vault.updatePersonProfile(person.id, { birthYear: -551 });
  assert.equal(autoOccasions(vault, person.id, 'birth').length, 0);
  assert.equal(vault.snapshot().occasions.length, 0);
  assert.equal(vault.snapshot().people.find((item) => item.id === person.id)?.birthYear, -551);
});

test('v7→v10 原位迁移：补列幂等，旧数据新字段为 null，旧纪念可被认领', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'suishijian-life-migrate-'));
  const file = path.join(dir, 'v7旧册.suishijian');
  const now = '2026-01-02T03:04:05.000Z';
  try {
    // 先用当前代码建出 v10 结构，再删掉 v8/v9/v10 新增列并写回 user_version=7，得到与 v7 一致的旧库。
    const fresh = new Vault(file);
    fresh.close();
    const old = new DatabaseSync(file);
    old.exec('PRAGMA foreign_keys = OFF');
    for (const column of ['birth_month', 'birth_day', 'birth_time', 'death_month', 'death_day', 'death_time']) {
      old.exec(`ALTER TABLE people DROP COLUMN ${column}`);
    }
    for (const column of ['time', 'life_source']) {
      old.exec(`ALTER TABLE occasions DROP COLUMN ${column}`);
    }
    for (const table of ['people', 'occasions', 'todos']) {
      old.exec(`ALTER TABLE ${table} DROP COLUMN care_label`);
      old.exec(`ALTER TABLE ${table} DROP COLUMN care_icon`);
    }
    for (const table of ['occasions', 'todos']) {
      for (const column of ['virtue_path', 'virtue_element', 'virtue_scene']) old.exec(`ALTER TABLE ${table} DROP COLUMN ${column}`);
    }
    old.prepare('INSERT INTO groups(id,name,color,sort_order,system,created_at,updated_at) VALUES (?,?,?,?,?,?,?)')
      .run('g-old', '故友', '#6a768d', 1, 0, now, now);
    old.prepare(`INSERT INTO people(id,name,group_id,birth_year,death_year,note,status,occupation,location,bio,cared,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run('p-old', '旧友', 'g-old', 1990, null, '旧册备注', '', '', '', '', 0, now, now);
    old.prepare(`INSERT INTO occasions(id,title,kind,person_id,calendar,recurrence,year,month,day,lunar_leap,leap_policy,reminder_enabled,reminder_offset_days,reminder_time,reminder_sound,care_person_ids,note,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run('o-old', '旧友的生日', 'birthday', 'p-old', 'solar', 'yearly', 1990, 8, 9, 0, 'regular', 1, 2, '08:00', null, '[]', '旧日备忘', now, now);
    old.exec('PRAGMA user_version = 7');
    old.close();

    let vault = new Vault(file);
    try {
      assert.equal((vault.db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 10);
      for (const table of ['people', 'occasions', 'todos']) {
        const columns = (vault.db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((item) => item.name);
        assert.ok(columns.includes('care_label'), `${table} 缺少 care_label`);
        assert.ok(columns.includes('care_icon'), `${table} 缺少 care_icon`);
      }
      const peopleColumns = (vault.db.prepare('PRAGMA table_info(people)').all() as { name: string }[]).map((item) => item.name);
      for (const column of ['birth_month', 'birth_day', 'birth_time', 'death_month', 'death_day', 'death_time']) {
        assert.ok(peopleColumns.includes(column), `people 缺少列 ${column}`);
      }
      const occasionColumns = (vault.db.prepare('PRAGMA table_info(occasions)').all() as { name: string }[]).map((item) => item.name);
      assert.ok(occasionColumns.includes('time'));
      assert.ok(occasionColumns.includes('life_source'));

      let snapshot = vault.snapshot();
      const migratedPerson = snapshot.people.find((item) => item.id === 'p-old');
      assert.ok(migratedPerson);
      assert.equal(migratedPerson.birthYear, 1990);
      assert.equal(migratedPerson.birthMonth, null);
      assert.equal(migratedPerson.birthDay, null);
      assert.equal(migratedPerson.birthTime, null);
      assert.equal(migratedPerson.deathMonth, null);
      assert.equal(migratedPerson.deathDay, null);
      assert.equal(migratedPerson.deathTime, null);
      assert.equal(migratedPerson.careLabel, null);
      assert.equal(migratedPerson.careIcon, null);
      const migratedOccasion = snapshot.occasions.find((item) => item.id === 'o-old');
      assert.ok(migratedOccasion);
      assert.equal(migratedOccasion.time, null);
      assert.equal(migratedOccasion.lifeSource, null);
      assert.equal(migratedOccasion.careLabel, null);
      assert.equal(migratedOccasion.careIcon, null);
      assert.equal(migratedOccasion.virtuePath, null);
      assert.equal(migratedOccasion.virtueElement, null);
      assert.equal(migratedOccasion.virtueScene, null);
      assert.equal(migratedOccasion.note, '旧日备忘');
      assert.equal(migratedOccasion.reminderOffsetDays, 2);
      assert.equal(snapshot.occasions.length, 1);

      // 补上月日后，旧的手工生日被 sync 认领，不新增重复事件。
      snapshot = vault.updatePersonProfile('p-old', { birthMonth: 8, birthDay: 9, birthTime: '08:30' });
      assert.equal(snapshot.occasions.length, 1);
      const claimed = snapshot.occasions[0];
      assert.equal(claimed.id, 'o-old');
      assert.equal(claimed.lifeSource, 'birth');
      assert.equal(claimed.time, '08:30');
      assert.equal(claimed.title, '旧友的生日');
      assert.equal(claimed.note, '旧日备忘');
      assert.equal(claimed.reminderOffsetDays, 2);
      assert.equal(claimed.reminderTime, '08:00');
    } finally {
      vault.close();
    }

    // 再次打开：迁移不重复加列、不报错，数据仍在。
    vault = new Vault(file);
    try {
      const snapshot = vault.snapshot();
      assert.equal(snapshot.occasions.length, 1);
      assert.equal(snapshot.occasions[0].lifeSource, 'birth');
      assert.equal(snapshot.occasions[0].time, '08:30');
      assert.equal(snapshot.people.find((item) => item.id === 'p-old')?.birthMonth, 8);
    } finally {
      vault.close();
    }

    // 更新版本的册子仍被拒绝。
    const newer = new DatabaseSync(file);
    newer.exec('PRAGMA user_version = 11');
    newer.close();
    assert.throws(() => new Vault(file), /更高版本|更新版本|版本/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function asLegacyBackup(data: BackupData): BackupData {
  const legacy = JSON.parse(JSON.stringify(data)) as BackupData;
  for (const person of legacy.people) {
    for (const key of ['birthMonth', 'birthDay', 'birthTime', 'deathMonth', 'deathDay', 'deathTime']) {
      delete (person as unknown as Record<string, unknown>)[key];
    }
  }
  for (const occasion of legacy.occasions) {
    delete (occasion as unknown as Record<string, unknown>).time;
    delete (occasion as unknown as Record<string, unknown>).lifeSource;
  }
  return legacy;
}

test('旧备份（缺新字段）可导入：视为 null，无自动事件也不报错；再次补全日期可认领', () => {
  const source = new Vault(':memory:');
  const person = addPerson(source, '旧册来客', { birthYear: 1980, birthMonth: 6, birthDay: 1, birthTime: '08:00' });
  const autoId = autoOccasions(source, person.id, 'birth')[0].id;
  const legacy = asLegacyBackup(source.exportBackup('1.2.0').data);
  assert.equal('birthMonth' in legacy.people[0], false);
  assert.equal('time' in legacy.occasions[0], false);
  assert.equal('lifeSource' in legacy.occasions[0], false);
  source.close();

  const target = new Vault(':memory:');
  const result = target.importBackup(legacy);
  assert.equal(result.people, 1);
  assert.equal(result.occasions, 1);
  let snapshot = target.snapshot();
  const importedPerson = snapshot.people[0];
  assert.equal(importedPerson.id, person.id);
  assert.equal(importedPerson.birthYear, 1980);
  assert.equal(importedPerson.birthMonth, null);
  assert.equal(importedPerson.birthDay, null);
  assert.equal(importedPerson.birthTime, null);
  assert.equal(importedPerson.deathMonth, null);
  assert.equal(importedPerson.deathDay, null);
  assert.equal(importedPerson.deathTime, null);
  // 旧备份里没有 lifeSource 的那条生辰只是手工纪念，不会凭空多出自动事件。
  assert.equal(snapshot.occasions.length, 1);
  let importedOccasion = snapshot.occasions[0];
  assert.equal(importedOccasion.id, autoId);
  assert.equal(importedOccasion.time, null);
  assert.equal(importedOccasion.lifeSource, null);

  // 给旧册人物补全生日：认领该手工纪念，不重复。
  snapshot = target.updatePersonProfile(importedPerson.id, { birthMonth: 6, birthDay: 1, birthTime: '08:30' });
  assert.equal(snapshot.occasions.length, 1);
  importedOccasion = snapshot.occasions[0];
  assert.equal(importedOccasion.id, autoId);
  assert.equal(importedOccasion.lifeSource, 'birth');
  assert.equal(importedOccasion.time, '08:30');

  // 再次导入同一份旧备份：不报错，旧数据状态如实恢复，不残留失效的自动事件。
  target.importBackup(legacy);
  snapshot = target.snapshot();
  assert.equal(snapshot.occasions.length, 1);
  assert.equal(snapshot.occasions[0].id, autoId);
  assert.equal(snapshot.occasions[0].time, null);
  assert.equal(snapshot.occasions[0].lifeSource, null);
  assert.equal(snapshot.people[0].birthMonth, null);
  target.close();
});

test('新字段与 lifeSource 备份往返；备份内自动事件保持一致、手工数据完整保留', () => {
  const source = new Vault(':memory:');
  const person = addPerson(source, '备份人物', {
    birthYear: 1990,
    birthMonth: 5,
    birthDay: 20,
    birthTime: '06:45',
    deathYear: 2060,
    deathMonth: 7,
    deathDay: 8,
    deathTime: '23:10'
  });
  const birthAuto = autoOccasions(source, person.id, 'birth')[0];
  const deathAuto = autoOccasions(source, person.id, 'death')[0];
  source.updateOccasion(birthAuto.id, occasionInputOf(birthAuto, {
    title: '备份人物的自定义生辰',
    note: '备一束栀子',
    reminderOffsetDays: 2,
    reminderTime: '08:15',
    reminderSound: 'chime'
  }));
  source.createOccasion({
    ...BASE_OCCASION,
    title: '完全手工的纪念',
    kind: 'other',
    personId: person.id,
    year: 2024,
    month: 5,
    day: 20,
    reminderEnabled: true,
    reminderOffsetDays: 5,
    reminderTime: '10:00',
    note: '手工备注'
  });

  const exported = source.exportBackup('1.2.0');
  const data = JSON.parse(JSON.stringify(exported.data)) as BackupData;
  const exportedPerson = data.people.find((item) => item.id === person.id);
  assert.ok(exportedPerson);
  assert.equal(exportedPerson.birthMonth, 5);
  assert.equal(exportedPerson.birthDay, 20);
  assert.equal(exportedPerson.birthTime, '06:45');
  assert.equal(exportedPerson.deathMonth, 7);
  assert.equal(exportedPerson.deathDay, 8);
  assert.equal(exportedPerson.deathTime, '23:10');
  assert.equal(data.occasions.length, 3);
  assert.equal(data.occasions.find((item) => item.id === birthAuto.id)?.lifeSource, 'birth');
  assert.equal(data.occasions.find((item) => item.id === birthAuto.id)?.time, '06:45');
  assert.equal(data.occasions.find((item) => item.id === deathAuto.id)?.lifeSource, 'death');
  assert.equal(data.occasions.find((item) => item.id === deathAuto.id)?.time, '23:10');
  const exportedManual = data.occasions.find((item) => item.title === '完全手工的纪念');
  assert.ok(exportedManual);
  assert.equal(exportedManual.lifeSource, null);
  assert.equal(exportedManual.time, null);
  source.close();

  const target = new Vault(':memory:');
  const result = target.importBackup(data);
  assert.equal(result.people, 1);
  assert.equal(result.occasions, 3);
  const snapshot = target.snapshot();
  const restoredPerson = snapshot.people.find((item) => item.id === person.id);
  assert.ok(restoredPerson);
  assert.equal(restoredPerson.birthMonth, 5);
  assert.equal(restoredPerson.birthDay, 20);
  assert.equal(restoredPerson.birthTime, '06:45');
  assert.equal(restoredPerson.deathMonth, 7);
  assert.equal(restoredPerson.deathDay, 8);
  assert.equal(restoredPerson.deathTime, '23:10');

  // 自动事件不重复，id 与字段原样往返。
  assert.equal(snapshot.occasions.length, 3);
  const restoredBirth = snapshot.occasions.find((item) => item.id === birthAuto.id);
  assert.ok(restoredBirth);
  assert.equal(restoredBirth.lifeSource, 'birth');
  assert.equal(restoredBirth.time, '06:45');
  assert.equal(restoredBirth.title, '备份人物的自定义生辰');
  assert.equal(restoredBirth.note, '备一束栀子');
  assert.equal(restoredBirth.reminderOffsetDays, 2);
  assert.equal(restoredBirth.reminderTime, '08:15');
  assert.equal(restoredBirth.reminderSound, 'chime');
  assert.deepEqual(restoredBirth.personIds, [person.id]);
  const restoredDeath = snapshot.occasions.find((item) => item.id === deathAuto.id);
  assert.ok(restoredDeath);
  assert.equal(restoredDeath.lifeSource, 'death');
  assert.equal(restoredDeath.time, '23:10');
  assert.equal(restoredDeath.kind, 'memorial');
  const restoredManual = snapshot.occasions.find((item) => item.title === '完全手工的纪念');
  assert.ok(restoredManual);
  assert.equal(restoredManual.id, exportedManual.id);
  assert.equal(restoredManual.lifeSource, null);
  assert.equal(restoredManual.time, null);
  assert.equal(restoredManual.note, '手工备注');
  assert.equal(restoredManual.reminderOffsetDays, 5);

  // 导入后继续更新人物：沿用备份中的事件，不重复建立。
  const updated = target.updatePersonProfile(person.id, { birthDay: 21, birthTime: '05:55' });
  assert.equal(updated.occasions.length, 3);
  const movedBirth = updated.occasions.find((item) => item.id === birthAuto.id);
  assert.equal(movedBirth?.day, 21);
  assert.equal(movedBirth?.time, '05:55');
  assert.equal(movedBirth?.title, '备份人物的自定义生辰');
  target.close();
});

test('两套 seed：完整生卒日期与自动生辰/忌日一致，不重复且含带时刻样例', () => {
  for (const theme of ['chinese', 'greek'] as const) {
    const vault = new Vault(':memory:');
    seedDemo(vault, theme);
    const snapshot = vault.snapshot();
    const auto = snapshot.occasions.filter((item) => item.lifeSource !== null);
    assert.ok(auto.length >= 4, `${theme} seed 至少应有 4 条自动联动的生辰/忌日`);
    assert.ok(auto.some((item) => item.lifeSource === 'birth' && item.time !== null), `${theme} seed 应有带时刻的生日`);
    if (theme === 'greek') {
      assert.ok(auto.some((item) => item.lifeSource === 'death' && item.time !== null), 'greek seed 应有带时刻的忌日');
    } else {
      // 中文 seed 里唯一有卒年的人物「外婆」的旧纪念是农历，人物保持仅年份，不额外生成公历忌日。
      const grandmother = snapshot.people.find((item) => item.name === '外婆');
      assert.ok(grandmother);
      assert.equal(grandmother.deathYear, 2020);
      assert.equal(grandmother.deathMonth, null);
      assert.equal(grandmother.deathDay, null);
      const lunarMemorial = snapshot.occasions.find((item) => item.title === '外婆的忌日');
      assert.ok(lunarMemorial);
      assert.equal(lunarMemorial.calendar, 'lunar');
      assert.equal(lunarMemorial.lifeSource, null);
    }

    for (const occasion of auto) {
      const owner = snapshot.people.find((item) => item.id === occasion.personId);
      assert.ok(owner, `${theme} seed 自动事件缺少人物`);
      const source = occasion.lifeSource!;
      const year = source === 'birth' ? owner.birthYear : owner.deathYear;
      const month = source === 'birth' ? owner.birthMonth : owner.deathMonth;
      const day = source === 'birth' ? owner.birthDay : owner.deathDay;
      const time = source === 'birth' ? owner.birthTime : owner.deathTime;
      assert.equal(occasion.year, year);
      assert.equal(occasion.month, month);
      assert.equal(occasion.day, day);
      assert.equal(occasion.time, time);
      assert.equal(occasion.kind, source === 'birth' ? 'birthday' : 'memorial');
      assert.equal(occasion.calendar, 'solar');
      assert.equal(occasion.recurrence, 'yearly');
      assert.ok(occasion.personIds.includes(owner.id));
    }

    for (const owner of snapshot.people) {
      for (const source of ['birth', 'death'] as const) {
        const complete = (source === 'birth' ? owner.birthYear : owner.deathYear) !== null
          && (source === 'birth' ? owner.birthMonth : owner.deathMonth) !== null
          && (source === 'birth' ? owner.birthDay : owner.deathDay) !== null;
        const count = auto.filter((item) => item.personId === owner.id && item.lifeSource === source).length;
        assert.equal(count, complete ? 1 : 0, `${theme} seed 人物 ${owner.name} 的 ${source} 自动事件数量不正确`);
      }
    }
    vault.close();
  }
});

test('personLife：完整日期与时刻文案；仅年文案和年龄保持旧行为', () => {
  assert.equal(lifeDatesText({ birthYear: 1996, deathYear: null, birthMonth: 4, birthDay: 12, birthTime: '08:30' }), '生于 1996 年 4 月 12 日 · 08:30');
  assert.equal(lifeDatesText({ birthYear: 1996, deathYear: null, birthMonth: 4, birthDay: 12 }), '生于 1996 年 4 月 12 日');
  assert.equal(lifeDatesText({ birthYear: null, deathYear: 2020, deathMonth: 2, deathDay: 12, deathTime: '07:10' }), '卒于 2020 年 2 月 12 日 · 07:10');
  assert.equal(
    lifeDatesText({
      birthYear: 1996, birthMonth: 4, birthDay: 12, birthTime: '08:30',
      deathYear: 2060, deathMonth: 1, deathDay: 2, deathTime: '03:04'
    }),
    '1996 年 4 月 12 日 · 08:30—2060 年 1 月 2 日 · 03:04'
  );
  // 旧测试的纯年份用例结果不变。
  assert.equal(lifeDatesText({ birthYear: 1996, deathYear: null }), '生于 1996 年');
  assert.equal(lifeDatesText({ birthYear: 1996, deathYear: 2020 }), '1996 年—2020 年');
  assert.equal(lifeDatesText({ birthYear: null, deathYear: 2020 }), '卒于 2020 年');
  assert.equal(lifeDatesText({ birthYear: null, deathYear: null }), '');
  assert.equal(lifeAgeText({ birthYear: 1996, deathYear: null }, 2026), '约 30 岁');
  assert.equal(lifeAgeText({ birthYear: 1996, deathYear: 2020 }, 2026), '享年 24 岁');
});
