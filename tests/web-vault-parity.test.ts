import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Vault } from '../src/main/data/vault';
import type { VaultSnapshot } from '../src/shared/types';

// 网页端数据层（suishijian-cloud/src/web/webVault.ts）与桌面 Vault 的一致性对照：
// 对同一组操作序列，比对两端快照的业务字段（忽略随机 id / 时间戳 / 路径）。
const WEB_VAULT_FILE = (() => { const local = path.resolve(__dirname, '..', 'web', 'src', 'web', 'webVault.ts'); return fs.existsSync(local) ? local : path.resolve(__dirname, '..', '..', 'suishijian-cloud', 'src', 'web', 'webVault.ts'); })();

async function loadWebVault(): Promise<any | null> {
  try {
    const mod = await import(pathToFileURL(WEB_VAULT_FILE).href);
    return mod.WebVault ?? null;
  } catch {
    return null;
  }
}

function normalize(snap: VaultSnapshot) {
  const people = new Map(snap.people.map((p) => [p.id, p.name]));
  const groups = new Map(snap.groups.map((g) => [g.id, g.name]));
  const fmt = (iso: string | null | undefined) => (iso ? String(iso) : null);
  return {
    meta: { careLabel: snap.meta.careLabel, careIcon: snap.meta.careIcon },
    groups: snap.groups.map((g) => ({ name: g.name, color: g.color, system: g.system })),
    people: snap.people.map((p) => ({
      name: p.name,
      group: groups.get(p.groupId),
      groupIds: p.groupIds.map((id) => groups.get(id)).sort(),
      birthYear: p.birthYear, birthMonth: p.birthMonth, birthDay: p.birthDay, birthTime: p.birthTime,
      deathYear: p.deathYear, deathMonth: p.deathMonth, deathDay: p.deathDay, deathTime: p.deathTime,
      note: p.note, status: p.status, occupation: p.occupation, location: p.location, bio: p.bio, cared: p.cared,
      careLabel: p.careLabel, careIcon: p.careIcon
    })),
    occasions: snap.occasions.map((o) => ({
      title: o.title, kind: o.kind, calendar: o.calendar, recurrence: o.recurrence,
      year: o.year, month: o.month, day: o.day, lunarLeap: o.lunarLeap, leapPolicy: o.leapPolicy,
      people: [...o.personIds].map((id) => people.get(id)).sort(),
      primary: o.personId ? people.get(o.personId) : null,
      care: o.carePersonIds.map((id) => people.get(id)),
      reminderEnabled: o.reminderEnabled, reminderOffsetDays: o.reminderOffsetDays, reminderTime: o.reminderTime, reminderSound: o.reminderSound,
      time: o.time, lifeSource: o.lifeSource,
      virtue: [o.virtuePath, o.virtueElement, o.virtueScene],
      careStyle: [o.careLabel, o.careIcon], note: o.note
    })).sort((a, b) => `${a.title}|${a.calendar}`.localeCompare(`${b.title}|${b.calendar}`)),
    todos: snap.todos.map((t) => ({
      title: t.title, note: t.note, startDate: t.startDate, endDate: t.endDate, allDay: t.allDay, startTime: t.startTime, endTime: t.endTime,
      completed: t.completed, completedAt: fmt(t.completedAt), reminderEnabled: t.reminderEnabled, reminderLeadMinutes: t.reminderLeadMinutes,
      reminderAt: t.reminderAt, reminderSound: t.reminderSound, cared: t.cared,
      care: t.carePersonIds.map((id) => people.get(id)), careStyle: [t.careLabel, t.careIcon],
      virtue: [t.virtuePath, t.virtueElement, t.virtueScene]
    })),
    // 关系的甲 / 乙按随机 id 排序，两端 id 不同会互换甲乙；按「谁怎么称呼谁」归一后再比对。
    relationships: snap.relationships.map((r) => {
      const a = people.get(r.personAId);
      const b = people.get(r.personBId);
      return {
        calls: [[a, b, r.aCallsB], [b, a, r.bCallsA]].map((item) => item.join('>')).sort(),
        note: r.note
      };
    }).sort((x, y) => JSON.stringify(x).localeCompare(JSON.stringify(y))),
    diary: snap.diary.map((d) => ({ date: d.date, title: d.title, excerpt: d.excerpt, imageCount: d.imageCount })),
    missed: snap.missedReminders.map((m) => ({ key: m.key.slice(0, 30), type: m.entityType, status: m.status }))
  };
}

test('网页数据层（WebVault）与桌面 Vault 对同一操作序列得到一致快照', async (t) => {
  const WebVault = await loadWebVault();
  if (!WebVault) {
    t.skip('未找到网页工程（suishijian-cloud），跳过一致性对照');
    return;
  }
  const desktop = new Vault(':memory:');
  const web = new WebVault();
  const run = (label: string, fn: (v: any) => unknown): void => {
    let a: unknown;
    let b: unknown;
    let errorA: unknown = null;
    let errorB: unknown = null;
    try { a = fn(desktop); } catch (error) { errorA = error; }
    try { b = fn(web); } catch (error) { errorB = error; }
    if (errorA || errorB) {
      assert.ok(errorA && errorB, `${label}：要么两端都失败，要么都成功（desktop=${errorA ? String(errorA) : 'ok'}，web=${errorB ? String(errorB) : 'ok'}）`);
      assert.equal((errorB as Error).message, (errorA as Error).message, `${label}：错误提示应一致`);
    }
  };

  const helpers = {
    group: (v: any, name: string) => v.snapshot().groups.find((g: { name: string }) => g.name === name).id,
    person: (v: any, name: string) => v.snapshot().people.find((p: { name: string }) => p.name === name).id,
    occasion: (v: any, title: string) => v.snapshot().occasions.find((o: { title: string }) => o.title === title).id,
    todo: (v: any, title: string) => v.snapshot().todos.find((t: { title: string }) => t.title === title).id
  };

  run('建分组', (v) => { v.createGroup({ name: '家人', color: '#b9523f' }); });
  run('重名分组报错', (v) => { v.createGroup({ name: '家人', color: '#547b72' }); });
  run('建人物（含完整公历生日，自动生成生辰纪念）', (v) => {
    const groupId = v.snapshot().groups.find((g: { name: string }) => g.name === '家人')!.id;
    v.createPerson({ name: '林晚', groupId, birthYear: 1990, birthMonth: 5, birthDay: 20, birthTime: '08:30', note: '旧友', status: '故人', occupation: '教师', location: '杭州', bio: '小传', cared: true, careLabel: '常念', careIcon: 'heart' });
  });
  run('改名 + 补忌日', (v) => {
    const groupId = helpers.group(v, '家人');
    const personId = helpers.person(v, '林晚');
    v.updatePerson(personId, { name: '林晚晴', groupId, note: '旧友', birthYear: 1990, birthMonth: 5, birthDay: 20, birthTime: '08:30', deathYear: 2020, deathMonth: 3, deathDay: 2, deathTime: '11:00', status: '故人', occupation: '教师', location: '杭州', bio: '小传', cared: true, careLabel: '常念', careIcon: 'heart' });
  });
  run('profile 补字段', (v) => { v.updatePersonProfile(helpers.person(v, '林晚晴'), { bio: '新小传', cared: false }); });
  run('建第二人（仅年份，多分组）', (v) => {
    const parent = helpers.group(v, '家人');
    const ungrouped = v.snapshot().groups.find((g: { id: string }) => g.id === 'ungrouped')!.id;
    v.createPerson({ name: '周行', groupId: ungrouped, groupIds: [ungrouped, parent], birthYear: 1988, note: '' });
  });
  run('建纪念（含德性、特别关心、时刻、提醒）', (v) => {
    const p2 = helpers.person(v, '周行');
    const p1 = helpers.person(v, '林晚晴');
    v.createOccasion({ title: '立春雅集', kind: 'other', personId: p2, personIds: [p2, p1], carePersonIds: [p1], careLabel: '雅集', careIcon: 'flower', calendar: 'lunar', recurrence: 'yearly', year: 2026, month: 1, day: 5, lunarLeap: false, leapPolicy: 'regular', reminderEnabled: true, reminderOffsetDays: 2, reminderTime: '08:15', reminderSound: 'chime', time: '14:00', note: '诗会', virtuePath: 'thought', virtueElement: 'wood', virtueScene: '松' });
  });
  run('改纪念（不传德性字段应保留原值）', (v) => {
    const o = v.snapshot().occasions.find((item: { title: string }) => item.title === '立春雅集');
    v.updateOccasion(o.id, { title: '立春雅集（改）', kind: 'other', personId: o.personId, personIds: o.personIds, carePersonIds: o.carePersonIds, calendar: o.calendar, recurrence: o.recurrence, year: o.year, month: o.month, day: o.day, lunarLeap: o.lunarLeap, leapPolicy: o.leapPolicy, reminderEnabled: o.reminderEnabled, reminderOffsetDays: o.reminderOffsetDays, reminderTime: o.reminderTime, note: o.note });
  });
  run('建待办', (v) => {
    v.createTodo({ title: '整理读书笔记', note: '每周整理', startDate: '2027-01-02', endDate: '2027-01-03', allDay: true, startTime: null, endTime: null, reminderEnabled: false, reminderLeadMinutes: 0, cared: true, carePersonIds: [helpers.person(v, '林晚晴')], virtuePath: 'deed', virtueElement: 'earth', virtueScene: '灯下' });
  });
  run('改待办（含提醒时刻）', (v) => {
    v.updateTodo(helpers.todo(v, '整理读书笔记'), { title: '整理读书笔记（改）', note: '每周整理', startDate: '2027-01-02', endDate: '2027-01-04', allDay: false, startTime: '09:00', endTime: '10:30', reminderEnabled: true, reminderLeadMinutes: 15, reminderAt: '2027-01-02T09:00', reminderSound: 'drop', cared: true, carePersonIds: [helpers.person(v, '林晚晴')] });
  });
  run('完成待办', (v) => { v.toggleTodo(helpers.todo(v, '整理读书笔记（改）'), true); });
  run('取消完成', (v) => { v.toggleTodo(helpers.todo(v, '整理读书笔记（改）'), false); });
  run('建关系（自动规范化甲乙）', (v) => {
    v.createRelationship({ personAId: helpers.person(v, '林晚晴'), personBId: helpers.person(v, '周行'), aCallsB: '行弟', bCallsA: '晚姐', note: '旧邻' });
  });
  run('改特别关心', (v) => { v.updateCare({ label: '常念', icon: 'moon' }); });
  run('写日省 + 加图', (v) => {
    const full = Buffer.from('parity-image-bytes').toString('base64');
    const thumb = Buffer.from('t').toString('base64');
    v.saveDiary({ date: '2027-01-01', title: '元旦', html: '<p>今日有雪<script>alert(1)</script><strong>好</strong></p><img src="diary-image:00000000-0000-4000-8000-000000000000" alt="注">' });
    v.addDiaryImage({ date: '2027-01-01', data: full, thumb, width: 6, height: 5, caption: '雪', byteSize: 18 });
  });
  run('改组顺序', (v) => { v.reorderGroups([...v.snapshot().groups.map((g: { id: string }) => g.id)].reverse()); });
  run('错删非空分组应报错', (v) => { v.removeGroup(helpers.group(v, '家人')); });
  run('错关联不存在的人应报错', (v) => { v.createRelationship({ personAId: 'missing', personBId: helpers.person(v, '林晚晴'), aCallsB: '', bCallsA: '', note: '' }); });
  run('删日省图片', (v) => {
    const entry = v.getDiary('2027-01-01');
    v.removeDiaryImage(entry.images[0].id);
  });

  const a = normalize(desktop.snapshot());
  const b = normalize(web.snapshot());
  assert.deepEqual(b, a, '同一串操作后，网页数据层与桌面端快照应逐字段一致');

  // 备份互导：web 导出 → 桌面 replaceFromBackup；桌面备份 → web replaceFromBackup
  const webBackup = web.exportBackup('2.2.0-test').data;
  const probe = new Vault(':memory:');
  probe.replaceFromBackup(webBackup);
  assert.deepEqual(normalize(probe.snapshot()), a, '网页端导出的备份被桌面端整册替换后应等价');
  const desktopBackup = desktop.exportBackup('2.2.0-test').data;
  const webProbe = new WebVault();
  webProbe.replaceFromBackup(desktopBackup);
  assert.deepEqual(normalize(webProbe.snapshot()), a, '桌面端导出的备份被网页端整册替换后应等价');
  desktop.close();
  probe.close();
});
