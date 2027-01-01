import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Vault } from '../src/main/data/vault';

test('升级：v1 旧册原位迁移，原有人物、纪念、待办与提醒记录都在', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'suishijian-migrate-'));
  const file = path.join(dir, '旧册.suishijian');
  const old = new DatabaseSync(file);
  const now = '2026-01-02T03:04:05.000Z';
  old.exec(`
    CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE groups (
      id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, color TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0, system INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE people (
      id TEXT PRIMARY KEY, name TEXT NOT NULL,
      group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE RESTRICT,
      note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE occasions (
      id TEXT PRIMARY KEY, title TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('birthday','memorial','other')),
      person_id TEXT REFERENCES people(id) ON DELETE SET NULL,
      calendar TEXT NOT NULL CHECK(calendar IN ('solar','lunar')),
      recurrence TEXT NOT NULL CHECK(recurrence IN ('yearly','once')), year INTEGER,
      month INTEGER NOT NULL, day INTEGER NOT NULL, lunar_leap INTEGER NOT NULL DEFAULT 0,
      leap_policy TEXT NOT NULL DEFAULT 'regular', reminder_enabled INTEGER NOT NULL DEFAULT 0,
      reminder_offset_days INTEGER NOT NULL DEFAULT 0, reminder_time TEXT NOT NULL DEFAULT '09:00',
      note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE todos (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
      start_date TEXT NOT NULL, end_date TEXT NOT NULL, all_day INTEGER NOT NULL DEFAULT 1,
      start_time TEXT, end_time TEXT, completed INTEGER NOT NULL DEFAULT 0, completed_at TEXT,
      reminder_enabled INTEGER NOT NULL DEFAULT 0, reminder_lead_minutes INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE reminder_deliveries (
      key TEXT PRIMARY KEY, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL,
      occurrence_date TEXT NOT NULL, scheduled_at TEXT NOT NULL, delivered_at TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('delivered','missed')), dismissed_at TEXT,
      title TEXT NOT NULL, body TEXT NOT NULL, navigate_date TEXT NOT NULL
    );
  `);
  old.prepare('INSERT INTO meta(key,value) VALUES (?,?)').run('careLabel', '旧名');
  old.prepare('INSERT INTO groups(id,name,color,sort_order,system,created_at,updated_at) VALUES (?,?,?,?,?,?,?)')
    .run('g1', '故友', '#6a768d', 1, 0, now, now);
  old.prepare('INSERT INTO people(id,name,group_id,note,created_at,updated_at) VALUES (?,?,?,?,?,?)')
    .run('p1', '旧友', 'g1', '旧册里写下的备注。', now, now);
  old.prepare(`INSERT INTO occasions(id,title,kind,person_id,calendar,recurrence,year,month,day,lunar_leap,leap_policy,reminder_enabled,reminder_offset_days,reminder_time,note,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run('o1', '旧友的生日', 'birthday', 'p1', 'solar', 'yearly', 1990, 8, 9, 0, 'regular', 1, 2, '08:00', '旧日备忘', now, now);
  old.prepare(`INSERT INTO todos(id,title,note,start_date,end_date,all_day,start_time,end_time,completed,completed_at,reminder_enabled,reminder_lead_minutes,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run('t1', '旧日的待办', '把它做完。', '2026-01-02', '2026-01-03', 1, null, null, 1, now, 1, 1440, now, now);
  old.prepare(`INSERT INTO reminder_deliveries(key,entity_type,entity_id,occurrence_date,scheduled_at,delivered_at,status,dismissed_at,title,body,navigate_date)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
    .run('old-key', 'todo', 't1', '2026-01-01', now, now, 'missed', null, '旧提醒', '旧提醒正文', '2026-01-02');
  old.exec('PRAGMA user_version = 1');
  old.close();

  try {
    const vault = new Vault(file);
    try {
      assert.equal((vault.db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 10);
      assert.equal((vault.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'relationships'").get() as { name: string } | undefined)?.name, 'relationships');
      const snapshot = vault.snapshot();
      assert.equal(snapshot.groups.find((group) => group.id === 'g1')?.name, '故友');
      assert.equal(snapshot.people.length, 1);
      assert.equal(snapshot.people[0].note, '旧册里写下的备注。');
      assert.equal(snapshot.people[0].status, '');
      assert.equal(snapshot.people[0].cared, false);
      assert.deepEqual(snapshot.people[0].groupIds, ['g1']);
      assert.equal(snapshot.people[0].birthYear, null);
      assert.equal(snapshot.people[0].deathYear, null);
      assert.equal(snapshot.people[0].birthMonth, null);
      assert.equal(snapshot.people[0].birthDay, null);
      assert.equal(snapshot.people[0].birthTime, null);
      assert.equal(snapshot.people[0].deathMonth, null);
      assert.equal(snapshot.people[0].deathDay, null);
      assert.equal(snapshot.people[0].deathTime, null);
      assert.equal(snapshot.people[0].careLabel, null);
      assert.equal(snapshot.people[0].careIcon, null);
      assert.deepEqual(snapshot.occasions[0].personIds, ['p1']);
      assert.deepEqual(snapshot.occasions[0].carePersonIds, []);
      assert.equal(snapshot.occasions[0].reminderSound, null);
      assert.equal(snapshot.occasions[0].time, null);
      assert.equal(snapshot.occasions[0].lifeSource, null);
      assert.equal(snapshot.occasions[0].careLabel, null);
      assert.equal(snapshot.occasions[0].careIcon, null);
      assert.equal(snapshot.occasions[0].virtuePath, null);
      assert.equal(snapshot.occasions[0].virtueElement, null);
      assert.equal(snapshot.occasions[0].virtueScene, null);
      assert.equal(snapshot.todos[0].title, '旧日的待办');
      assert.equal(snapshot.todos[0].completed, true);
      assert.equal(snapshot.todos[0].cared, false);
      assert.equal(snapshot.todos[0].reminderAt, null);
      assert.deepEqual(snapshot.todos[0].carePersonIds, []);
      assert.equal(snapshot.todos[0].careLabel, null);
      assert.equal(snapshot.todos[0].careIcon, null);
      assert.equal(snapshot.todos[0].virtuePath, null);
      assert.equal(snapshot.todos[0].virtueElement, null);
      assert.equal(snapshot.todos[0].virtueScene, null);
      assert.equal(snapshot.missedReminders[0].key, 'old-key');
      assert.equal(snapshot.missedReminders[0].status, 'missed');
      assert.equal(snapshot.meta.isDemo, false);
      assert.equal(snapshot.relationships.length, 0);
      const withFriend = vault.createPerson({
        name: '后来认识的人', groupId: 'g1', note: '', status: '刚搬来', occupation: '', location: '', bio: '', cared: false
      });
      const addedFriend = withFriend.people.find((person) => person.name === '后来认识的人')!;
      const withRelationship = vault.createRelationship({ personAId: 'p1', personBId: addedFriend.id, aCallsB: '老友', bCallsA: '旧识', note: '升级后补记。' });
      assert.equal(withRelationship.relationships.length, 1);
      assert.ok(vault.saveDiary({ date: '2026-01-03', title: '升级后第一页', html: '<p>旧册续写。</p>' }));
      const backup = vault.exportBackup('2.0.0-test');
      assert.equal(backup.formatVersion, 3);
      assert.equal(backup.data.diaries.length, 1);
    } finally {
      vault.close();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
