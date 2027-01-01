import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Vault, sanitizeDiaryHtml, diaryPlainText } from '../src/main/data/vault';
import { PreferencesStore } from '../src/main/settings';
import { computeDueReminderCandidates, localTime } from '../src/shared/reminders';
import type { Occasion, OccasionInput, TodoInput } from '../src/shared/types';

const baseOccasion: OccasionInput = {
  title: '一起看过的海', kind: 'other', personId: null, calendar: 'solar', recurrence: 'yearly',
  year: 2024, month: 5, day: 20, lunarLeap: false, leapPolicy: 'regular',
  reminderEnabled: true, reminderOffsetDays: 0, reminderTime: '08:30', note: ''
};

const baseTodo: TodoInput = {
  title: '寄一封信', note: '', startDate: '2026-04-10', endDate: '2026-04-10', allDay: true,
  startTime: null, endTime: null, reminderEnabled: true, reminderLeadMinutes: 10
};

test('日记：保存、清洗与删除，只留下安全的正文和站内图片', () => {
  const vault = new Vault(':memory:');
  try {
    const cleaned = sanitizeDiaryHtml('<h2 onclick="bad()">一页</h2><script>alert(1)</script><p style="color:red">写着<script>偷走</script>的字</p><a href="javascript:bad()">点</a>');
    assert.equal(cleaned, '<h2>一页</h2><p>写着的字</p>点');
    assert.equal(diaryPlainText('<p>春日&nbsp;小记</p><img src="x">'), '春日 小记');

    let entry = vault.saveDiary({ date: '2026-04-11', title: '第一页', html: '<p>檐下有雨。</p><blockquote>慢慢走。</blockquote>' });
    assert.ok(entry);
    assert.equal(vault.snapshot().diary[0].date, '2026-04-11');
    assert.ok(entry!.excerpt.includes('檐下有雨'));

    const image = vault.addDiaryImage({
      date: '2026-04-11', data: Buffer.from('full-image').toString('base64'),
      thumb: Buffer.from('thumb').toString('base64'), width: 320, height: 180, caption: '窗外的雨'
    });
    const added = image.images[0];
    assert.equal(added.caption, '窗外的雨');
    assert.match(vault.diaryImage(added.id, 'thumb') ?? '', /^data:image\/webp;base64,/);
    entry = vault.saveDiary({ date: '2026-04-11', title: '第一页', html: `<p>檐下有雨。</p><img src="diary-image:${added.id}" alt="雨窗">` });
    assert.equal(entry!.images.length, 1);
    assert.ok(vault.snapshot().diary[0].imageCount === 1);

    const afterRemove = vault.removeDiaryImage(added.id);
    assert.equal(afterRemove!.images.length, 0);
    assert.ok(!afterRemove!.html.includes('<img'));
    assert.equal(vault.saveDiary({ date: '2026-04-11', title: '', html: '<p></p>' }), null);
    assert.equal(vault.snapshot().diary.length, 0);
    assert.throws(() => vault.saveDiary({ date: '2026-02-30', title: '', html: '<p>x</p>' }), /日期/);
    assert.throws(() => vault.addDiaryImage({ date: '2026-04-11', data: '不是图片', thumb: '', width: 1, height: 1, caption: '' }), /图片/);
  } finally {
    vault.close();
  }
});

test('日记：备份携带正文与图片，导入另一本册后可完整读回且不重复', () => {
  const source = new Vault(':memory:');
  const target = new Vault(':memory:');
  try {
    source.saveDiary({ date: '2026-06-01', title: '儿童节', html: '<p>买了一只纸鸢。</p>' });
    const image = source.addDiaryImage({
      date: '2026-06-01', data: Buffer.from('photo-bytes').toString('base64'),
      thumb: Buffer.from('tiny').toString('base64'), width: 800, height: 600, caption: '纸鸢'
    });
    source.saveDiary({ date: '2026-06-01', title: '儿童节', html: `<p>买了一只纸鸢。</p><img src="diary-image:${image.images[0].id}" alt="纸鸢">` });
    source.updateCare({ label: '珍藏', icon: 'lamp' });
    const envelope = JSON.parse(JSON.stringify(source.exportBackup('2.0.0')));
    assert.equal(envelope.formatVersion, 3);
    const added = target.importBackup(envelope.data);
    assert.equal(added.diaries, 1);
    assert.equal(added.diaryImages, 1);
    assert.equal(target.getDiary('2026-06-01')!.title, '儿童节');
    assert.equal(target.getDiary('2026-06-01')!.images[0].caption, '纸鸢');
    assert.equal(target.getDiary('2026-06-01')!.html, source.getDiary('2026-06-01')!.html);
    assert.equal(target.snapshot().meta.careLabel, '珍藏');
    assert.equal(target.snapshot().meta.careIcon, 'lamp');
    assert.deepEqual(target.importBackup(envelope.data), { groups: 0, people: 0, occasions: 0, relationships: 0, todos: 0, reminderDeliveries: 0, diaries: 0, diaryImages: 0 });
    assert.equal(target.counts().diaries, 1);
    assert.equal(target.counts().diaryImages, 1);
  } finally {
    source.close();
    target.close();
  }
});

test('人物与纪念：人物状态、更多资料和特别关心可保存，纪念可同时关联两人', () => {
  const vault = new Vault(':memory:');
  try {
    let snapshot = vault.snapshot();
    const group = snapshot.groups.find((item) => !item.system) ?? snapshot.groups[0];
    snapshot = vault.createPerson({ name: '阿岚', groupId: group.id, note: '', status: '在读研究生', occupation: '哲学', location: '杭州', bio: '', cared: false });
    const first = snapshot.people.find((item) => item.name === '阿岚')!;
    snapshot = vault.createPerson({ name: '阿岑', groupId: group.id, note: '', status: '刚搬来', occupation: '', location: '', bio: '', cared: false });
    const second = snapshot.people.find((item) => item.name === '阿岑')!;
    snapshot = vault.updatePersonProfile(first.id, { cared: true, status: '在写论文' });
    assert.equal(snapshot.people.find((item) => item.id === first.id)!.cared, true);
    assert.equal(snapshot.people.find((item) => item.id === first.id)!.status, '在写论文');
    assert.equal(snapshot.people.find((item) => item.id === first.id)!.location, '杭州');
    snapshot = vault.updateCare({ label: '放在心尖', icon: 'lumos' as never });
    assert.equal(snapshot.meta.careLabel, '放在心尖');
    assert.equal(snapshot.meta.careIcon, 'star');
    snapshot = vault.updateCare({ label: '珍藏', icon: 'lamp' });
    assert.equal(snapshot.meta.careIcon, 'lamp');

    snapshot = vault.createOccasion({ ...baseOccasion, personId: first.id, personIds: [first.id, second.id] });
    const occasion = snapshot.occasions.find((item) => item.title === baseOccasion.title)!;
    assert.deepEqual(new Set(occasion.personIds), new Set([first.id, second.id]));
    assert.equal(occasion.personId, first.id);
    assert.equal(vault.people().find((item) => item.id === second.id)!.cared, false);
    assert.equal(snapshot.people.find((item) => item.id === first.id)!.cared, true);
    // Removing a linked person without deleting shared occasions keeps the occasion under the other person.
    snapshot = vault.removePerson(first.id, false);
    assert.deepEqual(snapshot.occasions.find((item) => item.id === occasion.id)!.personIds, [second.id]);
    assert.equal(snapshot.occasions.find((item) => item.id === occasion.id)!.personId, second.id);
  } finally {
    vault.close();
  }
});

test('提醒：待办可指定准确时刻与声音，到点前不触发，到点后只给出一次候选', () => {
  const todo: TodoInput = {
    ...baseTodo, reminderAt: '2026-04-11T19:35', reminderSound: 'drop', cared: true
  };
  const before = computeDueReminderCandidates([], [{ ...baseTodo, ...todo, id: 't1', completed: false, completedAt: null, createdAt: '', updatedAt: '' }], localTime('2026-04-11', '19:34'), 7);
  assert.equal(before.length, 0);
  const due = computeDueReminderCandidates([], [{ ...baseTodo, ...todo, id: 't1', completed: false, completedAt: null, createdAt: '', updatedAt: '' }], localTime('2026-04-11', '19:35'), 7);
  assert.equal(due.length, 1);
  assert.equal(due[0].scheduledAt, localTime('2026-04-11', '19:35').toISOString());
  assert.equal(due[0].sound, 'drop');
  assert.equal(due[0].occurrenceDate, '2026-04-10');
  assert.ok(due[0].body.includes('指定的时刻'));

  const occasion: Occasion = {
    ...baseOccasion, id: 'o1', personIds: [], carePersonIds: [], personId: null, reminderSound: 'wood',
    time: null, lifeSource: null, createdAt: '', updatedAt: ''
  };
  const occasionDue = computeDueReminderCandidates([occasion], [], localTime('2026-05-20', '08:30'), 7);
  assert.equal(occasionDue.length, 1);
  assert.equal(occasionDue[0].sound, 'wood');
});

test('偏好：主题、提示音与悬浮窗设置写入后能读回，非法值被忽略或收敛', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'suishijian-settings-'));
  try {
    const store = new PreferencesStore(dir);
    assert.equal(store.publicSettings().theme, 'chinese');
    assert.equal(store.publicSettings().defaultReminderSound, 'chime');
    store.update({ theme: 'greek', defaultReminderSound: 'lyre', reminderVolume: 4, widgetOpen: true, widgetPinned: false, widgetBounds: { x: 10, y: 20, width: 50, height: 9999 } });
    store.update({ theme: 'unknown' as never, defaultReminderSound: 'noise' as never, reminderVolume: Number.NaN });
    const again = new PreferencesStore(dir);
    const p = again.publicSettings();
    assert.equal(p.theme, 'greek');
    assert.equal(p.defaultReminderSound, 'lyre');
    assert.equal(p.reminderVolume, 1);
    assert.equal(p.widgetOpen, true);
    assert.equal(p.widgetPinned, false);
    assert.deepEqual(p.widgetBounds, { x: 10, y: 20, width: 300, height: 760 });
    assert.equal('vaultPath' in p, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
