import { randomUUID, createHash } from 'node:crypto';
import { basename, dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  BackupCounts,
  BackupData,
  BackupEnvelope,
  CareIconId,
  CarePreferenceInput,
  DiaryBackupEntry,
  DiaryEntry,
  DiaryImage,
  DiaryImageBackup,
  DiaryImageInput,
  DiarySaveInput,
  DiarySummary,
  Group,
  GroupInput,
  Occasion,
  OccasionInput,
  Person,
  PersonInput,
  PersonProfilePatch,
  Relationship,
  RelationshipInput,
  ReminderDelivery,
  RosterImportResult,
  Todo,
  TodoInput,
  VaultMeta,
  VaultSnapshot,
  VirtueElement,
  VirtuePath
} from '../../shared/types';
import { CARE_ICON_IDS, GROUP_COLORS, UNGROUPED_ID, VIRTUE_ELEMENTS, VIRTUE_PATHS } from '../../shared/types';
import { parseIsoParts } from '../../shared/date';
import type { ReminderCandidate } from '../../shared/reminders';
import { ROSTER_HEADERS, parseRosterCsv, rosterImportInputs, rosterTemplateCsv, type ParsedRosterRow, type ParsedRoster } from './roster';
import {
  cleanText,
  validateGroupInput,
  validateOccasionInput,
  validatePersonInput,
  validateRelationshipInput,
  validateTodoInput
} from './validation';

type Row = Record<string, unknown>;

const SCHEMA_VERSION = 10;

export function sanitizeDiaryHtml(input: string): string {
  if (typeof input !== 'string') throw new Error('日记正文格式不正确');
  if (input.length > 600_000) throw new Error('这篇日记太长了，请分成几篇来写');
  const allowed = new Set(['p', 'br', 'strong', 'em', 'h2', 'h3', 'blockquote', 'ul', 'ol', 'li', 'code', 'pre', 'hr']);
  // 连标签带内容一起丢弃：只删 <script> 标签会把代码正文留下来。
  const tags = input.replace(/<!--[\s\S]*?-->/g, '').split(/(<[^>]*>)/g);
  let result = '';
  let suppressed: string | null = null;
  let openVirtueSpans = 0;
  for (const piece of tags) {
    if (!piece.startsWith('<')) { if (!suppressed) result += piece; continue; }
    const close = /^<\/\s*([a-z0-9]+)\s*>$/i.exec(piece);
    if (close) {
      const name = close[1].toLowerCase();
      if (suppressed) { if (name === suppressed) suppressed = null; continue; }
      if (name === 'span') {
        if (openVirtueSpans > 0) { openVirtueSpans -= 1; result += '</span>'; }
        continue;
      }
      if (allowed.has(name) && name !== 'br' && name !== 'hr') result += `</${name}>`;
      continue;
    }
    const open = /^<\s*([a-z0-9]+)([^>]*)>$/i.exec(piece);
    if (!open) continue;
    const name = open[1].toLowerCase();
    if (suppressed) continue;
    if (name === 'script' || name === 'style' || name === 'template') { suppressed = name; continue; }
    const attrs = open[2];
    if (name === 'img') {
      const src = /\bsrc\s*=\s*"([^"]*)"/i.exec(attrs)?.[1] ?? '';
      const id = src.startsWith('diary-image:') ? src.slice('diary-image:'.length) : '';
      if (/^[a-f0-9-]{36}$/i.test(id)) {
        const alt = /\balt\s*=\s*"([^"]*)"/i.exec(attrs)?.[1]?.replace(/[<>"]/g, '').slice(0, 200) ?? '';
        result += `<img src="diary-image:${id}" alt="${alt}">`;
      }
      continue;
    }
    if (name === 'a') {
      const href = /\bhref\s*=\s*"([^"]*)"/i.exec(attrs)?.[1] ?? '';
      if (/^https?:\/\//i.test(href)) result += `<a href="${href.replace(/"/g, '')}" target="_blank" rel="noreferrer">`;
      continue;
    }
    if (name === 'span') {
      // 只放行德性小印：固定的 data 属性、白名单枚举与短情境词，其余属性与 class 一律丢弃。
      const flagged = /\bdata-virtue-tag\s*=\s*"1"/i.test(attrs);
      const path = /\bdata-virtue-path\s*=\s*"(deed|thought)"/i.exec(attrs)?.[1]?.toLowerCase();
      const element = /\bdata-virtue-element\s*=\s*"(wood|fire|earth|metal|water|air)"/i.exec(attrs)?.[1]?.toLowerCase();
      if (flagged && path && element) {
        const scene = /\bdata-virtue-scene\s*=\s*"([^"<>]{0,12})"/i.exec(attrs)?.[1]?.replace(/&/g, '&amp;') ?? '';
        openVirtueSpans += 1;
        result += `<span data-virtue-tag="1" data-virtue-path="${path}" data-virtue-element="${element}" data-virtue-scene="${scene}">`;
      }
      continue;
    }
    if (allowed.has(name)) result += `<${name}>`;
  }
  return result;
}

export function diaryPlainText(html: string): string {
  return sanitizeDiaryHtml(html).replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
}

function affected(result: { changes?: number | bigint }): number {
  return Number(result.changes ?? 0);
}

function canonicalizeRelationship(value: RelationshipInput): RelationshipInput {
  if (value.personAId <= value.personBId) return value;
  return {
    ...value,
    personAId: value.personBId,
    personBId: value.personAId,
    aCallsB: value.bCallsA,
    bCallsA: value.aCallsB
  };
}

function careIdsFromJson(raw: unknown): string[] {
  try {
    const parsed: unknown = JSON.parse(String(raw ?? '[]'));
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((value): value is string => typeof value === 'string' && Boolean(value)))].slice(0, 2);
  } catch {
    return [];
  }
}

function optionalNumber(raw: unknown): number | null {
  return raw === null || raw === undefined ? null : Number(raw);
}

function optionalText(raw: unknown): string | null {
  return raw === null || raw === undefined || raw === '' ? null : String(raw);
}

function optionalCareIcon(raw: unknown): CareIconId | null {
  return typeof raw === 'string' && CARE_ICON_IDS.includes(raw as CareIconId) ? raw as CareIconId : null;
}

function optionalVirtuePath(raw: unknown): VirtuePath | null {
  return typeof raw === 'string' && VIRTUE_PATHS.includes(raw as VirtuePath) ? raw as VirtuePath : null;
}

function optionalVirtueElement(raw: unknown): VirtueElement | null {
  return typeof raw === 'string' && VIRTUE_ELEMENTS.includes(raw as VirtueElement) ? raw as VirtueElement : null;
}

export class Vault {
  readonly db: DatabaseSync;
  readonly path: string;
  readonly isMemory: boolean;

  constructor(dbPath: string) {
    this.path = dbPath;
    this.isMemory = dbPath === ':memory:';
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA foreign_keys = ON;');
    if (!this.isMemory) this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA synchronous = NORMAL;');
    try {
      this.migrate();
    } catch (error) {
      // 拒绝更高版本的册子或迁移失败时关闭句柄，避免锁住文件（Windows 上会导致文件无法清理/移动）。
      try {
        this.db.close();
      } catch {
        // 保留原始错误。
      }
      throw error;
    }
  }

  private migrate(): void {
    const versionRow = this.db.prepare('PRAGMA user_version').get() as Row | undefined;
    const version = Number(versionRow?.user_version ?? 0);
    if (version > SCHEMA_VERSION) {
      throw new Error('这份数据来自更新版本的岁时笺，请升级软件后再打开');
    }
    if (version === SCHEMA_VERSION) return;
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS meta (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS groups (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL UNIQUE COLLATE NOCASE,
          color TEXT NOT NULL,
          sort_order INTEGER NOT NULL DEFAULT 0,
          system INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS people (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE RESTRICT,
          birth_year INTEGER,
          birth_month INTEGER,
          birth_day INTEGER,
          birth_time TEXT,
          death_year INTEGER,
          death_month INTEGER,
          death_day INTEGER,
          death_time TEXT,
          note TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT '',
          occupation TEXT NOT NULL DEFAULT '',
          location TEXT NOT NULL DEFAULT '',
          bio TEXT NOT NULL DEFAULT '',
          cared INTEGER NOT NULL DEFAULT 0,
          care_label TEXT,
          care_icon TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS occasions (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          kind TEXT NOT NULL CHECK(kind IN ('birthday','memorial','other')),
          person_id TEXT REFERENCES people(id) ON DELETE SET NULL,
          calendar TEXT NOT NULL CHECK(calendar IN ('solar','lunar')),
          recurrence TEXT NOT NULL CHECK(recurrence IN ('yearly','once')),
          year INTEGER,
          month INTEGER NOT NULL,
          day INTEGER NOT NULL,
          lunar_leap INTEGER NOT NULL DEFAULT 0,
          leap_policy TEXT NOT NULL DEFAULT 'regular',
          reminder_enabled INTEGER NOT NULL DEFAULT 0,
          reminder_offset_days INTEGER NOT NULL DEFAULT 0,
          reminder_time TEXT NOT NULL DEFAULT '09:00',
          reminder_sound TEXT,
          time TEXT,
          life_source TEXT,
          care_person_ids TEXT NOT NULL DEFAULT '[]',
          care_label TEXT,
          care_icon TEXT,
          virtue_path TEXT,
          virtue_element TEXT,
          virtue_scene TEXT,
          note TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS todos (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          note TEXT NOT NULL DEFAULT '',
          start_date TEXT NOT NULL,
          end_date TEXT NOT NULL,
          all_day INTEGER NOT NULL DEFAULT 1,
          start_time TEXT,
          end_time TEXT,
          completed INTEGER NOT NULL DEFAULT 0,
          completed_at TEXT,
          reminder_enabled INTEGER NOT NULL DEFAULT 0,
          reminder_lead_minutes INTEGER NOT NULL DEFAULT 0,
          reminder_at TEXT,
          reminder_sound TEXT,
          cared INTEGER NOT NULL DEFAULT 0,
          care_person_ids TEXT NOT NULL DEFAULT '[]',
          care_label TEXT,
          care_icon TEXT,
          virtue_path TEXT,
          virtue_element TEXT,
          virtue_scene TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS reminder_deliveries (
          key TEXT PRIMARY KEY,
          entity_type TEXT NOT NULL,
          entity_id TEXT NOT NULL,
          occurrence_date TEXT NOT NULL,
          scheduled_at TEXT NOT NULL,
          delivered_at TEXT NOT NULL,
          status TEXT NOT NULL CHECK(status IN ('delivered','missed')),
          dismissed_at TEXT,
          title TEXT NOT NULL,
          body TEXT NOT NULL,
          navigate_date TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_people_group ON people(group_id);
        CREATE TABLE IF NOT EXISTS person_groups (
          person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
          group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
          PRIMARY KEY (person_id, group_id)
        );
        CREATE INDEX IF NOT EXISTS idx_person_groups_group ON person_groups(group_id);
        CREATE INDEX IF NOT EXISTS idx_occasions_person ON occasions(person_id);
        CREATE INDEX IF NOT EXISTS idx_todos_dates ON todos(start_date, end_date);
        CREATE INDEX IF NOT EXISTS idx_deliveries_entity ON reminder_deliveries(entity_type, entity_id);
        CREATE INDEX IF NOT EXISTS idx_deliveries_missed ON reminder_deliveries(dismissed_at, status);
        CREATE TABLE IF NOT EXISTS occasion_people (
          occasion_id TEXT NOT NULL REFERENCES occasions(id) ON DELETE CASCADE,
          person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
          PRIMARY KEY (occasion_id, person_id)
        );
        CREATE INDEX IF NOT EXISTS idx_occasion_people_person ON occasion_people(person_id);
        CREATE TABLE IF NOT EXISTS relationships (
          id TEXT PRIMARY KEY,
          person_a_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
          person_b_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
          a_calls_b TEXT NOT NULL DEFAULT '',
          b_calls_a TEXT NOT NULL DEFAULT '',
          note TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          CHECK (person_a_id <> person_b_id)
        );
        CREATE INDEX IF NOT EXISTS idx_relationships_a ON relationships(person_a_id);
        CREATE INDEX IF NOT EXISTS idx_relationships_b ON relationships(person_b_id);
        CREATE TABLE IF NOT EXISTS diaries (
          date TEXT PRIMARY KEY,
          title TEXT NOT NULL DEFAULT '',
          html TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS diary_images (
          id TEXT PRIMARY KEY,
          diary_date TEXT NOT NULL REFERENCES diaries(date) ON DELETE CASCADE,
          mime TEXT NOT NULL,
          width INTEGER NOT NULL,
          height INTEGER NOT NULL,
          byte_size INTEGER NOT NULL,
          caption TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL,
          data TEXT NOT NULL,
          thumb TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_diary_images_date ON diary_images(diary_date);
      `);
      if (version === 1) {
        const add = (sql: string) => this.db.exec(sql);
        add("ALTER TABLE people ADD COLUMN status TEXT NOT NULL DEFAULT ''");
        add("ALTER TABLE people ADD COLUMN occupation TEXT NOT NULL DEFAULT ''");
        add("ALTER TABLE people ADD COLUMN location TEXT NOT NULL DEFAULT ''");
        add("ALTER TABLE people ADD COLUMN bio TEXT NOT NULL DEFAULT ''");
        add('ALTER TABLE people ADD COLUMN cared INTEGER NOT NULL DEFAULT 0');
        add('ALTER TABLE occasions ADD COLUMN reminder_sound TEXT');
        add('ALTER TABLE todos ADD COLUMN reminder_at TEXT');
        add('ALTER TABLE todos ADD COLUMN reminder_sound TEXT');
        add('ALTER TABLE todos ADD COLUMN cared INTEGER NOT NULL DEFAULT 0');
        this.db.exec('INSERT OR IGNORE INTO occasion_people(occasion_id, person_id) SELECT id, person_id FROM occasions WHERE person_id IS NOT NULL');
      }
      if (version === 2) {
        this.db.exec('ALTER TABLE todos ADD COLUMN cared INTEGER NOT NULL DEFAULT 0');
      }
      if (version > 0 && version < 5) {
        const hasColumn = (table: string, column: string) => (this.db.prepare(`PRAGMA table_info(${table})`).all() as Row[]).some((row) => row.name === column);
        if (!hasColumn('occasions', 'care_person_ids')) this.db.exec("ALTER TABLE occasions ADD COLUMN care_person_ids TEXT NOT NULL DEFAULT '[]'");
        if (!hasColumn('todos', 'care_person_ids')) this.db.exec("ALTER TABLE todos ADD COLUMN care_person_ids TEXT NOT NULL DEFAULT '[]'");
      }
      if (version > 0 && version < 6) {
        const hasColumn = (table: string, column: string) => (this.db.prepare(`PRAGMA table_info(${table})`).all() as Row[]).some((row) => row.name === column);
        if (!hasColumn('people', 'birth_year')) this.db.exec('ALTER TABLE people ADD COLUMN birth_year INTEGER');
        if (!hasColumn('people', 'death_year')) this.db.exec('ALTER TABLE people ADD COLUMN death_year INTEGER');
        this.db.exec(`
          CREATE TABLE IF NOT EXISTS person_groups (
            person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
            group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
            PRIMARY KEY (person_id, group_id)
          );
          CREATE INDEX IF NOT EXISTS idx_person_groups_group ON person_groups(group_id);
          INSERT OR IGNORE INTO person_groups(person_id, group_id) SELECT id, group_id FROM people;
        `);
      }
      if (version > 0 && version < 7) {
        // v7：同一对人可以分别记下几段关系（如同学、诗友），不必压成一段。
        // 旧表带 UNIQUE(person_a_id, person_b_id)，SQLite 不能直接删约束，只能重建。
        this.db.exec(`
          CREATE TABLE relationships_v7 (
            id TEXT PRIMARY KEY,
            person_a_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
            person_b_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
            a_calls_b TEXT NOT NULL DEFAULT '',
            b_calls_a TEXT NOT NULL DEFAULT '',
            note TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            CHECK (person_a_id <> person_b_id)
          );
          INSERT INTO relationships_v7(id, person_a_id, person_b_id, a_calls_b, b_calls_a, note, created_at, updated_at)
            SELECT id, person_a_id, person_b_id, a_calls_b, b_calls_a, note, created_at, updated_at FROM relationships;
          DROP TABLE relationships;
          ALTER TABLE relationships_v7 RENAME TO relationships;
          CREATE INDEX IF NOT EXISTS idx_relationships_a ON relationships(person_a_id);
          CREATE INDEX IF NOT EXISTS idx_relationships_b ON relationships(person_b_id);
        `);
      }
      if (version > 0 && version < 8) {
        // v8：生卒从「只有年份」细化到公历月日与可选时刻；纪念日记录时刻与自动管理来源。
        const hasColumn = (table: string, column: string) => (this.db.prepare(`PRAGMA table_info(${table})`).all() as Row[]).some((row) => row.name === column);
        if (!hasColumn('people', 'birth_month')) this.db.exec('ALTER TABLE people ADD COLUMN birth_month INTEGER');
        if (!hasColumn('people', 'birth_day')) this.db.exec('ALTER TABLE people ADD COLUMN birth_day INTEGER');
        if (!hasColumn('people', 'birth_time')) this.db.exec('ALTER TABLE people ADD COLUMN birth_time TEXT');
        if (!hasColumn('people', 'death_month')) this.db.exec('ALTER TABLE people ADD COLUMN death_month INTEGER');
        if (!hasColumn('people', 'death_day')) this.db.exec('ALTER TABLE people ADD COLUMN death_day INTEGER');
        if (!hasColumn('people', 'death_time')) this.db.exec('ALTER TABLE people ADD COLUMN death_time TEXT');
        if (!hasColumn('occasions', 'time')) this.db.exec('ALTER TABLE occasions ADD COLUMN time TEXT');
        if (!hasColumn('occasions', 'life_source')) this.db.exec('ALTER TABLE occasions ADD COLUMN life_source TEXT');
      }
      if (version > 0 && version < 9) {
        // v9：特别关心可逐项覆盖名称与图标；两列留空时沿用册页的全局默认。
        const hasColumn = (table: string, column: string) => (this.db.prepare(`PRAGMA table_info(${table})`).all() as Row[]).some((row) => row.name === column);
        for (const table of ['people', 'occasions', 'todos']) {
          if (!hasColumn(table, 'care_label')) this.db.exec(`ALTER TABLE ${table} ADD COLUMN care_label TEXT`);
          if (!hasColumn(table, 'care_icon')) this.db.exec(`ALTER TABLE ${table} ADD COLUMN care_icon TEXT`);
        }
      }
      if (version > 0 && version < 10) {
        // v10：德性标签（事/思 + 元素 + 情境词）挂在纪念与待办上；旧行保持未标注。
        const hasColumn = (table: string, column: string) => (this.db.prepare(`PRAGMA table_info(${table})`).all() as Row[]).some((row) => row.name === column);
        for (const table of ['occasions', 'todos']) {
          if (!hasColumn(table, 'virtue_path')) this.db.exec(`ALTER TABLE ${table} ADD COLUMN virtue_path TEXT`);
          if (!hasColumn(table, 'virtue_element')) this.db.exec(`ALTER TABLE ${table} ADD COLUMN virtue_element TEXT`);
          if (!hasColumn(table, 'virtue_scene')) this.db.exec(`ALTER TABLE ${table} ADD COLUMN virtue_scene TEXT`);
        }
      }
      const now = new Date().toISOString();
      const metaCount = Number((this.db.prepare('SELECT COUNT(*) AS count FROM meta').get() as Row).count);
      if (metaCount === 0) {
        this.db.prepare('INSERT INTO meta(key, value) VALUES (?, ?)').run('createdAt', now);
        this.db.prepare('INSERT INTO meta(key, value) VALUES (?, ?)').run('isDemo', 'false');
        this.db.prepare('INSERT INTO meta(key, value) VALUES (?, ?)').run('careLabel', '特别关心');
        this.db.prepare('INSERT INTO meta(key, value) VALUES (?, ?)').run('careIcon', 'star');
      }
      const root = this.db.prepare('SELECT id FROM groups WHERE id = ?').get(UNGROUPED_ID);
      if (!root) {
        this.db
          .prepare('INSERT INTO groups(id, name, color, sort_order, system, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)')
          .run(UNGROUPED_ID, '未分组', GROUP_COLORS[7].value, 0, now, now);
      }
      this.db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  close(): void {
    try {
      this.db.close();
    } catch {
      // 已关闭时无需再报错。
    }
  }

  private transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  private meta(): VaultMeta {
    const rows = this.db.prepare('SELECT key, value FROM meta').all() as Row[];
    const map = Object.fromEntries(rows.map((row) => [String(row.key), String(row.value)]));
    return {
      createdAt: map.createdAt ?? new Date().toISOString(),
      isDemo: map.isDemo === 'true',
      careLabel: map.careLabel || '特别关心',
      careIcon: (CARE_ICON_IDS.includes(map.careIcon as CareIconId) ? map.careIcon : 'star') as CareIconId
    };
  }

  setDemoFlag(isDemo: boolean): void {
    this.db.prepare('INSERT INTO meta(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run('isDemo', isDemo ? 'true' : 'false');
  }

  updateCare(input: CarePreferenceInput): VaultSnapshot {
    const label = cleanText(input?.label ?? '', '特别关心的名称', 12) || '特别关心';
    const icon = CARE_ICON_IDS.includes(input?.icon) ? input.icon : 'star';
    const put = this.db.prepare('INSERT INTO meta(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
    put.run('careLabel', label);
    put.run('careIcon', icon);
    return this.snapshot();
  }

  private groups(): Group[] {
    const rows = this.db
      .prepare('SELECT id, name, color, sort_order, system, created_at, updated_at FROM groups ORDER BY sort_order, created_at')
      .all() as Row[];
    return rows.map((row) => ({
      id: String(row.id),
      name: String(row.name),
      color: String(row.color),
      sortOrder: Number(row.sort_order),
      system: Boolean(row.system),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at)
    }));
  }

  private people(): Person[] {
    const rows = this.db
      .prepare('SELECT id, name, group_id, birth_year, birth_month, birth_day, birth_time, death_year, death_month, death_day, death_time, note, status, occupation, location, bio, cared, care_label, care_icon, created_at, updated_at FROM people ORDER BY created_at, name')
      .all() as Row[];
    const memberships = this.db.prepare('SELECT group_id FROM person_groups WHERE person_id = ? ORDER BY rowid');
    return rows.map((row) => ({
      id: String(row.id), name: String(row.name), groupId: String(row.group_id),
      groupIds: (() => {
        const primary = String(row.group_id);
        const stored = (memberships.all(primary === '' ? '' : String(row.id)) as Row[]).map((item) => String(item.group_id));
        return [primary, ...stored.filter((id) => id !== primary)];
      })(),
      birthYear: optionalNumber(row.birth_year),
      birthMonth: optionalNumber(row.birth_month),
      birthDay: optionalNumber(row.birth_day),
      birthTime: optionalText(row.birth_time),
      deathYear: optionalNumber(row.death_year),
      deathMonth: optionalNumber(row.death_month),
      deathDay: optionalNumber(row.death_day),
      deathTime: optionalText(row.death_time),
      note: String(row.note), status: String(row.status ?? ''), occupation: String(row.occupation ?? ''),
      location: String(row.location ?? ''), bio: String(row.bio ?? ''), cared: Boolean(row.cared),
      careLabel: optionalText(row.care_label), careIcon: optionalCareIcon(row.care_icon),
      createdAt: String(row.created_at), updatedAt: String(row.updated_at)
    }));
  }

  private occasions(): Occasion[] {
    const rows = this.db
      .prepare(
        `SELECT id, title, kind, person_id, calendar, recurrence, year, month, day, lunar_leap, leap_policy,
                reminder_enabled, reminder_offset_days, reminder_time, reminder_sound, time, life_source, care_person_ids, note, created_at, updated_at
                , care_label, care_icon, virtue_path, virtue_element, virtue_scene
         FROM occasions ORDER BY created_at, title`
      )
      .all() as Row[];
    return rows.map((row) => ({
      id: String(row.id),
      title: String(row.title),
      kind: String(row.kind) as Occasion['kind'],
      personId: row.person_id === null ? null : String(row.person_id),
      personIds: (() => {
        const linked = (this.db.prepare('SELECT person_id FROM occasion_people WHERE occasion_id = ? ORDER BY rowid').all(String(row.id)) as Row[]).map((item) => String(item.person_id));
        const primary = row.person_id === null ? [] : [String(row.person_id)];
        return [...primary, ...linked.filter((id) => id !== primary[0])];
      })(),
      carePersonIds: careIdsFromJson(row.care_person_ids),
      careLabel: optionalText(row.care_label),
      careIcon: optionalCareIcon(row.care_icon),
      virtuePath: optionalVirtuePath(row.virtue_path),
      virtueElement: optionalVirtueElement(row.virtue_element),
      virtueScene: optionalText(row.virtue_scene),
      calendar: String(row.calendar) as Occasion['calendar'],
      recurrence: String(row.recurrence) as Occasion['recurrence'],
      year: row.year === null || row.year === undefined ? null : Number(row.year),
      month: Number(row.month),
      day: Number(row.day),
      lunarLeap: Boolean(row.lunar_leap),
      leapPolicy: String(row.leap_policy) === 'leap_only' ? 'leap_only' : 'regular',
      reminderEnabled: Boolean(row.reminder_enabled),
      reminderOffsetDays: Number(row.reminder_offset_days),
      reminderTime: String(row.reminder_time),
      reminderSound: row.reminder_sound === null || row.reminder_sound === undefined ? null : String(row.reminder_sound) as Occasion['reminderSound'],
      time: optionalText(row.time),
      lifeSource: row.life_source === 'birth' || row.life_source === 'death' ? row.life_source : null,
      note: String(row.note),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at)
    }));
  }

  private todos(): Todo[] {
    const rows = this.db
      .prepare(
        `SELECT id, title, note, start_date, end_date, all_day, start_time, end_time, completed, completed_at,
                reminder_enabled, reminder_lead_minutes, reminder_at, reminder_sound, cared, care_person_ids, created_at, updated_at
                , care_label, care_icon, virtue_path, virtue_element, virtue_scene
         FROM todos ORDER BY start_date, created_at`
      )
      .all() as Row[];
    return rows.map((row) => ({
      id: String(row.id),
      title: String(row.title),
      note: String(row.note),
      startDate: String(row.start_date),
      endDate: String(row.end_date),
      allDay: Boolean(row.all_day),
      startTime: row.start_time === null ? null : String(row.start_time),
      endTime: row.end_time === null ? null : String(row.end_time),
      completed: Boolean(row.completed),
      completedAt: row.completed_at === null ? null : String(row.completed_at),
      reminderEnabled: Boolean(row.reminder_enabled),
      reminderLeadMinutes: Number(row.reminder_lead_minutes),
      reminderAt: row.reminder_at === null || row.reminder_at === undefined ? null : String(row.reminder_at),
      reminderSound: row.reminder_sound === null || row.reminder_sound === undefined ? null : String(row.reminder_sound) as Todo['reminderSound'],
      cared: Boolean(row.cared),
      carePersonIds: careIdsFromJson(row.care_person_ids),
      careLabel: optionalText(row.care_label),
      careIcon: optionalCareIcon(row.care_icon),
      virtuePath: optionalVirtuePath(row.virtue_path),
      virtueElement: optionalVirtueElement(row.virtue_element),
      virtueScene: optionalText(row.virtue_scene),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at)
    }));
  }

  private diarySummaries(): DiarySummary[] {
    const rows = this.db.prepare(
      `SELECT d.date, d.title, d.html, d.updated_at,
              (SELECT COUNT(*) FROM diary_images i WHERE i.diary_date = d.date) AS image_count
       FROM diaries d ORDER BY d.date DESC`
    ).all() as Row[];
    return rows.map((row) => ({
      date: String(row.date),
      title: String(row.title),
      excerpt: diaryPlainText(String(row.html)).slice(0, 90),
      imageCount: Number(row.image_count),
      updatedAt: String(row.updated_at)
    }));
  }

  private missedReminders(): ReminderDelivery[] {
    const rows = this.db
      .prepare(
        `SELECT key, entity_type, entity_id, occurrence_date, scheduled_at, delivered_at, status, dismissed_at,
                title, body, navigate_date
         FROM reminder_deliveries
         WHERE status = 'missed' AND dismissed_at IS NULL
         ORDER BY scheduled_at DESC`
      )
      .all() as Row[];
    return rows.map((row) => ({
      key: String(row.key),
      entityType: String(row.entity_type) as ReminderDelivery['entityType'],
      entityId: String(row.entity_id),
      occurrenceDate: String(row.occurrence_date),
      scheduledAt: String(row.scheduled_at),
      deliveredAt: String(row.delivered_at),
      status: 'missed',
      dismissedAt: null,
      title: String(row.title),
      body: String(row.body),
      navigateDate: String(row.navigate_date)
    }));
  }

  private relationships(): Relationship[] {
    const rows = this.db.prepare(
      `SELECT id, person_a_id, person_b_id, a_calls_b, b_calls_a, note, created_at, updated_at
       FROM relationships ORDER BY created_at, id`
    ).all() as Row[];
    return rows.map((row) => ({
      id: String(row.id),
      personAId: String(row.person_a_id),
      personBId: String(row.person_b_id),
      aCallsB: String(row.a_calls_b),
      bCallsA: String(row.b_calls_a),
      note: String(row.note),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at)
    }));
  }

  snapshot(): VaultSnapshot {
    const name = this.isMemory ? '岁时笺' : basename(dirname(this.path)) || basename(this.path);
    return {
      path: this.isMemory ? '演示数据' : this.path,
      name,
      meta: this.meta(),
      groups: this.groups(),
      people: this.people(),
      occasions: this.occasions(),
      relationships: this.relationships(),
      todos: this.todos(),
      missedReminders: this.missedReminders(),
      diary: this.diarySummaries()
    };
  }

  private requireGroup(id: string): void {
    if (!this.db.prepare('SELECT 1 FROM groups WHERE id = ?').get(id)) throw new Error('分组不存在，可能已被删除');
  }

  private requirePerson(id: string): void {
    if (!this.db.prepare('SELECT 1 FROM people WHERE id = ?').get(id)) throw new Error('联系人不存在，可能已被删除');
  }

  private setPersonGroups(personId: string, groupIds: string[]): void {
    this.db.prepare('DELETE FROM person_groups WHERE person_id = ?').run(personId);
    const insert = this.db.prepare('INSERT OR IGNORE INTO person_groups(person_id, group_id) VALUES (?, ?)');
    for (const groupId of groupIds) insert.run(personId, groupId);
  }

  createGroup(input: GroupInput): VaultSnapshot {
    const value = validateGroupInput(input);
    const duplicate = this.db.prepare('SELECT 1 FROM groups WHERE name = ? COLLATE NOCASE').get(value.name);
    if (duplicate) throw new Error(`已有名为「${value.name}」的分组`);
    const id = randomUUID();
    const now = new Date().toISOString();
    const sort = Number((this.db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS value FROM groups').get() as Row).value) + 1;
    this.db
      .prepare('INSERT INTO groups(id, name, color, sort_order, system, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)')
      .run(id, value.name, value.color, sort, now, now);
    return this.snapshot();
  }

  updateGroup(id: string, input: GroupInput): VaultSnapshot {
    this.requireGroup(id);
    const value = validateGroupInput(input);
    const duplicate = this.db.prepare('SELECT 1 FROM groups WHERE name = ? COLLATE NOCASE AND id <> ?').get(value.name, id);
    if (duplicate) throw new Error(`已有名为「${value.name}」的分组`);
    this.db
      .prepare('UPDATE groups SET name = ?, color = ?, updated_at = ? WHERE id = ?')
      .run(value.name, value.color, new Date().toISOString(), id);
    return this.snapshot();
  }

  /** 依界面拖拽后的顺序重排分组；必须恰好给出当前全部分组一次。 */
  reorderGroups(ids: string[]): VaultSnapshot {
    const rows = this.db.prepare('SELECT id FROM groups').all() as Row[];
    const existing = new Set(rows.map((row) => String(row.id)));
    if (!Array.isArray(ids) || ids.length !== existing.size) throw new Error('分组顺序已变化，请重新排序');
    const seen = new Set<string>();
    for (const id of ids) {
      if (typeof id !== 'string' || !existing.has(id) || seen.has(id)) throw new Error('分组顺序已变化，请重新排序');
      seen.add(id);
    }
    const now = new Date().toISOString();
    const update = this.db.prepare('UPDATE groups SET sort_order = ?, updated_at = ? WHERE id = ?');
    this.transaction(() => {
      ids.forEach((id, index) => update.run(index + 1, now, id));
    });
    return this.snapshot();
  }
  removeGroup(id: string): VaultSnapshot {
    const row = this.db.prepare('SELECT system FROM groups WHERE id = ?').get(id) as Row | undefined;
    if (!row) throw new Error('分组不存在');
    if (Number(row.system) === 1) throw new Error('「未分组」是默认分组，不能删除');
    const count = Number((this.db.prepare('SELECT COUNT(*) AS count FROM people WHERE group_id = ?').get(id) as Row).count);
    if (count > 0) throw new Error(`这个分组里还有 ${count} 位联系人，请先把他们移到其他分组`);
    this.db.prepare('DELETE FROM groups WHERE id = ?').run(id);
    return this.snapshot();
  }

  /** 删除一条由人物生卒自动管理的纪念，并让它的旧提醒失效。手工纪念不走这里。 */
  private deleteLifeOccasion(occasionId: string, personId: string): void {
    const now = new Date().toISOString();
    this.db
      .prepare("UPDATE reminder_deliveries SET dismissed_at = COALESCE(dismissed_at, ?) WHERE entity_type = 'occasion' AND entity_id = ?")
      .run(now, occasionId);
    this.db.prepare('DELETE FROM occasions WHERE id = ? AND person_id = ? AND life_source IS NOT NULL').run(occasionId, personId);
  }

  /**
   * 把人物的完整公历生日/忌日同步到「月历纪念」：
   * - 已有 lifeSource 事件：原地更新年月日与时刻，默认标题跟随改名，保留提醒与备注；
   * - 同人同类型、公历、每年、年月日相同的手工纪念：认领复用，不重复创建，保留其提醒/备注/标题；
   * - 完整日期被清空（只剩年份或未填）：只删除自己管理的对应事件，不动手工事件；
   * - 仅年份不建事件。
   */
  private syncLifeOccasions(personId: string, previousName?: string | null): void {
    const person = this.people().find((item) => item.id === personId);
    if (!person) return;
    for (const source of ['birth', 'death'] as const) {
      const year = source === 'birth' ? person.birthYear : person.deathYear;
      const month = source === 'birth' ? person.birthMonth : person.deathMonth;
      const day = source === 'birth' ? person.birthDay : person.deathDay;
      const time = source === 'birth' ? person.birthTime : person.deathTime;
      const managed = this.db
        .prepare('SELECT id FROM occasions WHERE life_source = ? AND person_id = ? ORDER BY created_at, id')
        .all(source, person.id) as Row[];
      // 纪念日格式只支持公历 1–9999 年；人物可以保留公元前或更远的年份，
      // 但不为它们建自动纪念（否则月历/编辑校验无法维护），已有的管理事件也随之移除。
      if (year === null || month === null || day === null || year < 1 || year > 9999) {
        for (const row of managed) this.deleteLifeOccasion(String(row.id), person.id);
        continue;
      }
      const now = new Date().toISOString();
      const label = source === 'birth' ? '生日' : '忌日';
      const kind = source === 'birth' ? 'birthday' : 'memorial';
      const defaultTitle = `${person.name}的${label}`;
      const oldDefaultTitle = previousName ? `${previousName}的${label}` : null;
      if (managed.length > 0) {
        const keepId = String(managed[0].id);
        for (const extra of managed.slice(1)) this.deleteLifeOccasion(String(extra.id), person.id);
        const current = this.db.prepare('SELECT title FROM occasions WHERE id = ?').get(keepId) as Row | undefined;
        if (!current) continue;
        const currentTitle = String(current.title);
        // 只有空标题或仍是（旧/新）默认标题时才跟随改名，用户自定义标题保持不动。
        const followRename = currentTitle === '' || currentTitle === oldDefaultTitle || currentTitle === defaultTitle;
        const title = followRename ? defaultTitle : currentTitle;
        this.db
          .prepare(
            `UPDATE occasions SET title = ?, kind = ?, person_id = ?, calendar = 'solar', recurrence = 'yearly',
               year = ?, month = ?, day = ?, time = ?, updated_at = ? WHERE id = ?`
          )
          .run(title, kind, person.id, year, month, day, time, now, keepId);
        this.db.prepare('INSERT OR IGNORE INTO occasion_people(occasion_id, person_id) VALUES (?, ?)').run(keepId, person.id);
        continue;
      }
      const candidate = this.db
        .prepare(
          `SELECT id FROM occasions
           WHERE person_id = ? AND life_source IS NULL AND kind = ? AND calendar = 'solar' AND recurrence = 'yearly'
             AND year = ? AND month = ? AND day = ?
           ORDER BY created_at, id LIMIT 1`
        )
        .get(person.id, kind, year, month, day) as Row | undefined;
      if (candidate) {
        const id = String(candidate.id);
        this.db
          .prepare('UPDATE occasions SET life_source = ?, time = ?, person_id = ?, updated_at = ? WHERE id = ?')
          .run(source, time, person.id, now, id);
        this.db.prepare('INSERT OR IGNORE INTO occasion_people(occasion_id, person_id) VALUES (?, ?)').run(id, person.id);
        continue;
      }
      const id = randomUUID();
      this.db
        .prepare(
          `INSERT INTO occasions(id, title, kind, person_id, calendar, recurrence, year, month, day, lunar_leap, leap_policy,
             reminder_enabled, reminder_offset_days, reminder_time, reminder_sound, time, life_source, care_person_ids, note, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'solar', 'yearly', ?, ?, ?, 0, 'regular', 1, 0, '09:00', NULL, ?, ?, '[]', '', ?, ?)`
        )
        .run(id, defaultTitle, kind, person.id, year, month, day, time, source, now, now);
      this.setOccasionPeople(id, [person.id]);
    }
  }

  createPerson(input: PersonInput): VaultSnapshot {
    const value = validatePersonInput(input);
    for (const groupId of value.groupIds) this.requireGroup(groupId);
    const id = randomUUID();
    const now = new Date().toISOString();
    this.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO people(id, name, group_id, birth_year, birth_month, birth_day, birth_time, death_year, death_month, death_day, death_time,
             note, status, occupation, location, bio, cared, care_label, care_icon, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id, value.name, value.groupId, value.birthYear, value.birthMonth, value.birthDay, value.birthTime,
          value.deathYear, value.deathMonth, value.deathDay, value.deathTime,
          value.note, value.status, value.occupation, value.location, value.bio, value.cared ? 1 : 0, value.careLabel, value.careIcon, now, now
        );
      this.setPersonGroups(id, value.groupIds);
      this.syncLifeOccasions(id);
    });
    return this.snapshot();
  }

  updatePerson(id: string, input: PersonInput): VaultSnapshot {
    this.requirePerson(id);
    const existing = this.people().find((person) => person.id === id);
    const previousName = existing?.name ?? null;
    // 新字段未传时保持原值（显式传 null 才清空）；旧调用只传 birthYear/deathYear 也能沿用。
    const value = validatePersonInput({
      ...input,
      birthYear: input.birthYear !== undefined ? input.birthYear : existing?.birthYear ?? null,
      birthMonth: input.birthMonth !== undefined ? input.birthMonth : existing?.birthMonth ?? null,
      birthDay: input.birthDay !== undefined ? input.birthDay : existing?.birthDay ?? null,
      birthTime: input.birthTime !== undefined ? input.birthTime : existing?.birthTime ?? null,
      deathYear: input.deathYear !== undefined ? input.deathYear : existing?.deathYear ?? null,
      deathMonth: input.deathMonth !== undefined ? input.deathMonth : existing?.deathMonth ?? null,
      deathDay: input.deathDay !== undefined ? input.deathDay : existing?.deathDay ?? null,
      deathTime: input.deathTime !== undefined ? input.deathTime : existing?.deathTime ?? null,
      careLabel: input.careLabel !== undefined ? input.careLabel : existing?.careLabel ?? null,
      careIcon: input.careIcon !== undefined ? input.careIcon : existing?.careIcon ?? null
    });
    for (const groupId of value.groupIds) this.requireGroup(groupId);
    this.transaction(() => {
      this.db
        .prepare(
          `UPDATE people SET name = ?, group_id = ?, birth_year = ?, birth_month = ?, birth_day = ?, birth_time = ?,
             death_year = ?, death_month = ?, death_day = ?, death_time = ?,
             note = ?, status = ?, occupation = ?, location = ?, bio = ?, cared = ?, care_label = ?, care_icon = ?, updated_at = ? WHERE id = ?`
        )
        .run(
          value.name, value.groupId, value.birthYear, value.birthMonth, value.birthDay, value.birthTime,
          value.deathYear, value.deathMonth, value.deathDay, value.deathTime,
          value.note, value.status, value.occupation, value.location, value.bio, value.cared ? 1 : 0, value.careLabel, value.careIcon, new Date().toISOString(), id
        );
      this.setPersonGroups(id, value.groupIds);
      this.syncLifeOccasions(id, previousName);
    });
    return this.snapshot();
  }

  updatePersonProfile(id: string, patch: PersonProfilePatch): VaultSnapshot {
    const row = this.db.prepare('SELECT * FROM people WHERE id = ?').get(id) as Row | undefined;
    if (!row) throw new Error('联系人不存在，可能已被删除');
    const existing = this.people().find((person) => person.id === id);
    if (!existing) throw new Error('联系人不存在');
    const merged = validatePersonInput({
      name: existing.name, groupId: existing.groupId, groupIds: existing.groupIds,
      birthYear: patch.birthYear !== undefined ? patch.birthYear : existing.birthYear,
      birthMonth: patch.birthMonth !== undefined ? patch.birthMonth : existing.birthMonth,
      birthDay: patch.birthDay !== undefined ? patch.birthDay : existing.birthDay,
      birthTime: patch.birthTime !== undefined ? patch.birthTime : existing.birthTime,
      deathYear: patch.deathYear !== undefined ? patch.deathYear : existing.deathYear,
      deathMonth: patch.deathMonth !== undefined ? patch.deathMonth : existing.deathMonth,
      deathDay: patch.deathDay !== undefined ? patch.deathDay : existing.deathDay,
      deathTime: patch.deathTime !== undefined ? patch.deathTime : existing.deathTime,
      note: existing.note,
      status: patch.status ?? existing.status,
      occupation: patch.occupation ?? existing.occupation,
      location: patch.location ?? existing.location,
      bio: patch.bio ?? existing.bio,
      cared: patch.cared ?? existing.cared,
      careLabel: patch.careLabel !== undefined ? patch.careLabel : existing.careLabel,
      careIcon: patch.careIcon !== undefined ? patch.careIcon : existing.careIcon
    });
    this.transaction(() => {
      this.db
        .prepare(
          `UPDATE people SET birth_year = ?, birth_month = ?, birth_day = ?, birth_time = ?,
             death_year = ?, death_month = ?, death_day = ?, death_time = ?,
             status = ?, occupation = ?, location = ?, bio = ?, cared = ?, care_label = ?, care_icon = ?, updated_at = ? WHERE id = ?`
        )
        .run(
          merged.birthYear, merged.birthMonth, merged.birthDay, merged.birthTime,
          merged.deathYear, merged.deathMonth, merged.deathDay, merged.deathTime,
          merged.status, merged.occupation, merged.location, merged.bio, merged.cared ? 1 : 0, merged.careLabel, merged.careIcon, new Date().toISOString(), id
        );
      this.syncLifeOccasions(id);
    });
    return this.snapshot();
  }

  removePerson(id: string, deleteOccasions: boolean): VaultSnapshot {
    this.requirePerson(id);
    this.transaction(() => {
      const now = new Date().toISOString();
      // 自动管理的生辰/忌日随人物一起删除，不受 deleteOccasions 影响；手工关联纪念仍按旧规则处理。
      const managed = this.db.prepare('SELECT id FROM occasions WHERE life_source IS NOT NULL AND person_id = ?').all(id) as Row[];
      for (const row of managed) this.deleteLifeOccasion(String(row.id), id);
      if (deleteOccasions) {
        const occasionIds = [...new Set((this.db.prepare('SELECT id FROM occasions WHERE person_id = ? UNION SELECT occasion_id AS id FROM occasion_people WHERE person_id = ?').all(id, id) as Row[]).map((row) => String(row.id)))];
        for (const occasionId of occasionIds) {
          this.db.prepare("UPDATE reminder_deliveries SET dismissed_at = COALESCE(dismissed_at, ?) WHERE entity_type = 'occasion' AND entity_id = ?").run(now, occasionId);
        }
        this.db.prepare('DELETE FROM occasions WHERE person_id = ?').run(id);
      } else {
        const affected = this.db.prepare('SELECT occasion_id FROM occasion_people WHERE person_id = ?').all(id) as Row[];
        this.db.prepare('DELETE FROM occasion_people WHERE person_id = ?').run(id);
        for (const item of affected) {
          const occasionId = String(item.occasion_id);
          const linked = this.db.prepare('SELECT person_id FROM occasion_people WHERE occasion_id = ? ORDER BY rowid').all(occasionId) as Row[];
          const next = linked.length ? String(linked[0].person_id) : null;
          this.db.prepare('UPDATE occasions SET person_id = ?, updated_at = ? WHERE id = ? AND person_id = ?').run(next, now, occasionId, id);
          if (next) this.db.prepare('UPDATE occasions SET person_id = ? WHERE id = ? AND person_id IS NULL').run(next, occasionId);
        }
      }
      for (const table of ['occasions', 'todos'] as const) {
        const rows = this.db.prepare(`SELECT id, care_person_ids FROM ${table}`).all() as Row[];
        const update = this.db.prepare(`UPDATE ${table} SET care_person_ids = ?, updated_at = ? WHERE id = ?`);
        for (const row of rows) {
          const ids = careIdsFromJson(row.care_person_ids);
          if (!ids.includes(id)) continue;
          update.run(JSON.stringify(ids.filter((personId) => personId !== id)), now, String(row.id));
        }
      }
      this.db.prepare('DELETE FROM people WHERE id = ?').run(id);
    });
    return this.snapshot();
  }

  private checkedOccasion(input: OccasionInput): OccasionInput {
    const value = validateOccasionInput(input);
    for (const personId of value.personIds ?? []) this.requirePerson(personId);
    return value;
  }

  private setOccasionPeople(occasionId: string, personIds: string[]): void {
    this.db.prepare('DELETE FROM occasion_people WHERE occasion_id = ?').run(occasionId);
    const insert = this.db.prepare('INSERT OR IGNORE INTO occasion_people(occasion_id, person_id) VALUES (?, ?)');
    for (const personId of personIds) insert.run(occasionId, personId);
  }

  createOccasion(input: OccasionInput): VaultSnapshot {
    const value = this.checkedOccasion(input);
    const id = randomUUID();
    const now = new Date().toISOString();
    this.transaction(() => {
      this.db.prepare(
        `INSERT INTO occasions(id, title, kind, person_id, calendar, recurrence, year, month, day, lunar_leap, leap_policy,
           reminder_enabled, reminder_offset_days, reminder_time, reminder_sound, time, life_source, care_person_ids, care_label, care_icon, virtue_path, virtue_element, virtue_scene, note, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id, value.title, value.kind, value.personId, value.calendar, value.recurrence, value.year, value.month, value.day,
        value.lunarLeap ? 1 : 0, value.leapPolicy, value.reminderEnabled ? 1 : 0, value.reminderOffsetDays, value.reminderTime,
        value.reminderSound ?? null, value.time ?? null, value.lifeSource ?? null, JSON.stringify(value.carePersonIds ?? []), value.careLabel ?? null, value.careIcon ?? null, value.virtuePath ?? null, value.virtueElement ?? null, value.virtueScene ?? null, value.note, now, now
      );
      this.setOccasionPeople(id, value.personIds ?? []);
    });
    return this.snapshot();
  }

  updateOccasion(id: string, input: OccasionInput): VaultSnapshot {
    if (!this.db.prepare('SELECT 1 FROM occasions WHERE id = ?').get(id)) throw new Error('纪念日不存在，可能已被删除');
    const value = this.checkedOccasion(input);
    const previous = this.occasions().find((item) => item.id === id);
    const careLabel = input.careLabel !== undefined ? value.careLabel ?? null : previous?.careLabel ?? null;
    const careIcon = input.careIcon !== undefined ? value.careIcon ?? null : previous?.careIcon ?? null;
    const virtuePath = input.virtuePath !== undefined ? value.virtuePath ?? null : previous?.virtuePath ?? null;
    const virtueElement = input.virtueElement !== undefined ? value.virtueElement ?? null : previous?.virtueElement ?? null;
    const virtueScene = input.virtueScene !== undefined ? value.virtueScene ?? null : previous?.virtueScene ?? null;
    this.transaction(() => {
      this.db.prepare(
        `UPDATE occasions SET title = ?, kind = ?, person_id = ?, calendar = ?, recurrence = ?, year = ?, month = ?, day = ?,
           lunar_leap = ?, leap_policy = ?, reminder_enabled = ?, reminder_offset_days = ?, reminder_time = ?, reminder_sound = ?, time = ?, life_source = ?, care_person_ids = ?, care_label = ?, care_icon = ?, virtue_path = ?, virtue_element = ?, virtue_scene = ?, note = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        value.title, value.kind, value.personId, value.calendar, value.recurrence, value.year, value.month, value.day,
        value.lunarLeap ? 1 : 0, value.leapPolicy, value.reminderEnabled ? 1 : 0, value.reminderOffsetDays, value.reminderTime,
        value.reminderSound ?? null, value.time ?? null, value.lifeSource ?? null, JSON.stringify(value.carePersonIds ?? []), careLabel, careIcon, virtuePath, virtueElement, virtueScene, value.note, new Date().toISOString(), id
      );
      this.setOccasionPeople(id, value.personIds ?? []);
    });
    return this.snapshot();
  }

  removeOccasion(id: string): VaultSnapshot {
    this.transaction(() => {
      this.db.prepare('DELETE FROM occasions WHERE id = ?').run(id);
      this.db.prepare("UPDATE reminder_deliveries SET dismissed_at = COALESCE(dismissed_at, ?) WHERE entity_type = 'occasion' AND entity_id = ?").run(new Date().toISOString(), id);
    });
    return this.snapshot();
  }

  private checkedRelationship(input: RelationshipInput): RelationshipInput {
    const value = canonicalizeRelationship(validateRelationshipInput(input));
    this.requirePerson(value.personAId);
    this.requirePerson(value.personBId);
    return value;
  }

  createRelationship(input: RelationshipInput): VaultSnapshot {
    const value = this.checkedRelationship(input);
    const now = new Date().toISOString();
    this.db.prepare(
      `INSERT INTO relationships(id, person_a_id, person_b_id, a_calls_b, b_calls_a, note, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(randomUUID(), value.personAId, value.personBId, value.aCallsB, value.bCallsA, value.note, now, now);
    return this.snapshot();
  }

  updateRelationship(id: string, input: RelationshipInput): VaultSnapshot {
    if (!this.db.prepare('SELECT 1 FROM relationships WHERE id = ?').get(id)) throw new Error('这段关系已不存在，可能已被移除');
    const value = this.checkedRelationship(input);
    this.db.prepare(
      `UPDATE relationships SET person_a_id = ?, person_b_id = ?, a_calls_b = ?, b_calls_a = ?, note = ?, updated_at = ?
       WHERE id = ?`
    ).run(value.personAId, value.personBId, value.aCallsB, value.bCallsA, value.note, new Date().toISOString(), id);
    return this.snapshot();
  }

  removeRelationship(id: string): VaultSnapshot {
    this.db.prepare('DELETE FROM relationships WHERE id = ?').run(id);
    return this.snapshot();
  }

  createTodo(input: TodoInput): VaultSnapshot {
    const value = validateTodoInput(input);
    for (const personId of value.carePersonIds) this.requirePerson(personId);
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO todos(id, title, note, start_date, end_date, all_day, start_time, end_time, completed, completed_at,
           reminder_enabled, reminder_lead_minutes, reminder_at, reminder_sound, cared, care_person_ids, care_label, care_icon, virtue_path, virtue_element, virtue_scene, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        randomUUID(), value.title, value.note, value.startDate, value.endDate, value.allDay ? 1 : 0, value.startTime, value.endTime,
        value.reminderEnabled ? 1 : 0, value.reminderLeadMinutes, value.reminderAt ?? null, value.reminderSound ?? null, value.cared ? 1 : 0, JSON.stringify(value.carePersonIds), value.careLabel, value.careIcon, value.virtuePath, value.virtueElement, value.virtueScene, now, now
      );
    return this.snapshot();
  }

  updateTodo(id: string, input: TodoInput): VaultSnapshot {
    if (!this.db.prepare('SELECT 1 FROM todos WHERE id = ?').get(id)) throw new Error('待办不存在，可能已被删除');
    const value = validateTodoInput(input);
    for (const personId of value.carePersonIds) this.requirePerson(personId);
    const previous = this.todos().find((item) => item.id === id);
    const careLabel = input.careLabel !== undefined ? value.careLabel : previous?.careLabel ?? null;
    const careIcon = input.careIcon !== undefined ? value.careIcon : previous?.careIcon ?? null;
    const virtuePath = input.virtuePath !== undefined ? value.virtuePath ?? null : previous?.virtuePath ?? null;
    const virtueElement = input.virtueElement !== undefined ? value.virtueElement ?? null : previous?.virtueElement ?? null;
    const virtueScene = input.virtueScene !== undefined ? value.virtueScene ?? null : previous?.virtueScene ?? null;
    this.db
      .prepare(
        `UPDATE todos SET title = ?, note = ?, start_date = ?, end_date = ?, all_day = ?, start_time = ?, end_time = ?,
           reminder_enabled = ?, reminder_lead_minutes = ?, reminder_at = ?, reminder_sound = ?, cared = ?, care_person_ids = ?, care_label = ?, care_icon = ?, virtue_path = ?, virtue_element = ?, virtue_scene = ?, updated_at = ? WHERE id = ?`
      )
      .run(
        value.title, value.note, value.startDate, value.endDate, value.allDay ? 1 : 0, value.startTime, value.endTime,
        value.reminderEnabled ? 1 : 0, value.reminderLeadMinutes, value.reminderAt ?? null, value.reminderSound ?? null, value.cared ? 1 : 0, JSON.stringify(value.carePersonIds), careLabel, careIcon, virtuePath, virtueElement, virtueScene, new Date().toISOString(), id
      );
    return this.snapshot();
  }

  toggleTodo(id: string, completed: boolean): VaultSnapshot {
    const row = this.db.prepare('SELECT completed FROM todos WHERE id = ?').get(id) as Row | undefined;
    if (!row) throw new Error('待办不存在，可能已被删除');
    const now = new Date().toISOString();
    this.transaction(() => {
      this.db
        .prepare('UPDATE todos SET completed = ?, completed_at = ?, updated_at = ? WHERE id = ?')
        .run(completed ? 1 : 0, completed ? now : null, now, id);
      if (completed) {
        this.db.prepare("UPDATE reminder_deliveries SET dismissed_at = COALESCE(dismissed_at, ?) WHERE entity_type = 'todo' AND entity_id = ?").run(now, id);
      }
    });
    return this.snapshot();
  }

  removeTodo(id: string): VaultSnapshot {
    this.transaction(() => {
      this.db.prepare('DELETE FROM todos WHERE id = ?').run(id);
      this.db.prepare("UPDATE reminder_deliveries SET dismissed_at = COALESCE(dismissed_at, ?) WHERE entity_type = 'todo' AND entity_id = ?").run(new Date().toISOString(), id);
    });
    return this.snapshot();
  }

  dismissReminder(key: string): VaultSnapshot {
    this.db.prepare('UPDATE reminder_deliveries SET dismissed_at = ? WHERE key = ? AND dismissed_at IS NULL').run(new Date().toISOString(), key);
    return this.snapshot();
  }

  private checkedDiaryDate(value: string): string {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('日记日期无效');
    const parts = parseIsoParts(value);
    if (!parts) throw new Error('日记日期无效');
    return value;
  }

  private diaryImageMeta(date: string): DiaryImage[] {
    return (this.db.prepare('SELECT id, mime, width, height, byte_size, caption, created_at FROM diary_images WHERE diary_date = ? ORDER BY created_at').all(date) as Row[]).map((row) => ({
      id: String(row.id), mime: String(row.mime), width: Number(row.width), height: Number(row.height),
      byteSize: Number(row.byte_size), caption: String(row.caption), createdAt: String(row.created_at)
    }));
  }

  getDiary(date: string): DiaryEntry | null {
    const day = this.checkedDiaryDate(date);
    const row = this.db.prepare('SELECT date, title, html, updated_at FROM diaries WHERE date = ?').get(day) as Row | undefined;
    if (!row) return null;
    const images = this.diaryImageMeta(day);
    return {
      id: String(row.date), date: String(row.date), title: String(row.title), html: String(row.html),
      excerpt: diaryPlainText(String(row.html)).slice(0, 90), imageCount: images.length,
      images, updatedAt: String(row.updated_at)
    };
  }

  saveDiary(input: DiarySaveInput): DiaryEntry | null {
    const date = this.checkedDiaryDate(input?.date);
    const title = cleanText(input?.title ?? '', '日记标题', 80);
    const html = sanitizeDiaryHtml(input?.html ?? '');
    const hasImage = /<img\s/.test(html);
    if (!title && !diaryPlainText(html) && !hasImage) {
      this.db.prepare('DELETE FROM diaries WHERE date = ?').run(date);
      return null;
    }
    const now = new Date().toISOString();
    this.db.prepare(
      `INSERT INTO diaries(date, title, html, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(date) DO UPDATE SET title = excluded.title, html = excluded.html, updated_at = excluded.updated_at`
    ).run(date, title, html, now, now);
    return this.getDiary(date);
  }

  addDiaryImage(input: DiaryImageInput): DiaryEntry {
    const date = this.checkedDiaryDate(input?.date);
    const decode = (raw: unknown, limit: number, label: string): Buffer => {
      if (typeof raw !== 'string' || !raw || raw.length > limit || !/^[A-Za-z0-9+/]+={0,2}$/.test(raw)) throw new Error(`${label}数据无效`);
      const buffer = Buffer.from(raw, 'base64');
      if (!buffer.length) throw new Error(`${label}数据为空`);
      return buffer;
    };
    const full = decode(input?.data, 9_000_000, '图片');
    const thumb = decode(input?.thumb, 600_000, '缩略图');
    if (full.length > 5 * 1024 * 1024) throw new Error('单张图片不能超过 5 MB，请再压缩一些');
    const width = Number(input?.width), height = Number(input?.height);
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > 20000 || height > 20000) throw new Error('图片尺寸无效');
    const caption = cleanText(input?.caption ?? '', '图片题注', 120);
    const now = new Date().toISOString();
    const id = randomUUID();
    this.transaction(() => {
      this.db.prepare('INSERT OR IGNORE INTO diaries(date, title, html, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(date, '', '', now, now);
      this.db.prepare('INSERT INTO diary_images(id, diary_date, mime, width, height, byte_size, caption, created_at, data, thumb) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(id, date, 'image/webp', width, height, full.length, caption, now, full.toString('base64'), thumb.toString('base64'));
      this.db.prepare('UPDATE diaries SET updated_at = ? WHERE date = ?').run(now, date);
    });
    return this.getDiary(date)!;
  }

  diaryImage(id: string, kind: 'full' | 'thumb'): string | null {
    if (!/^[a-f0-9-]{36}$/i.test(id)) return null;
    const row = this.db.prepare('SELECT mime, data, thumb FROM diary_images WHERE id = ?').get(id) as Row | undefined;
    if (!row) return null;
    return `data:${String(row.mime)};base64,${String(kind === 'thumb' ? row.thumb : row.data)}`;
  }

  updateDiaryImageCaption(id: string, caption: string): VaultSnapshot {
    const value = cleanText(caption ?? '', '图片题注', 120);
    this.db.prepare('UPDATE diary_images SET caption = ? WHERE id = ?').run(value, id);
    return this.snapshot();
  }

  removeDiaryImage(id: string): DiaryEntry | null {
    const row = this.db.prepare('SELECT diary_date FROM diary_images WHERE id = ?').get(id) as Row | undefined;
    if (!row) return null;
    const date = String(row.diary_date);
    this.transaction(() => {
      this.db.prepare('DELETE FROM diary_images WHERE id = ?').run(id);
      const diary = this.db.prepare('SELECT html FROM diaries WHERE date = ?').get(date) as Row | undefined;
      if (diary) {
        const cleaned = String(diary.html).replace(new RegExp(`<img[^>]*src="diary-image:${id}"[^>]*>`, 'g'), '');
        this.db.prepare('UPDATE diaries SET html = ?, updated_at = ? WHERE date = ?').run(cleaned, new Date().toISOString(), date);
      }
    });
    return this.getDiary(date);
  }

  removeDiary(date: string): VaultSnapshot {
    this.db.prepare('DELETE FROM diaries WHERE date = ?').run(this.checkedDiaryDate(date));
    return this.snapshot();
  }

  hasReminderDelivery(key: string): boolean {
    return Boolean(this.db.prepare('SELECT 1 FROM reminder_deliveries WHERE key = ?').get(key));
  }

  recordReminderDelivery(candidate: ReminderCandidate, status: 'delivered' | 'missed', deliveredAt: Date = new Date()): boolean {
    const result = this.db
      .prepare(
        `INSERT OR IGNORE INTO reminder_deliveries
          (key, entity_type, entity_id, occurrence_date, scheduled_at, delivered_at, status, dismissed_at, title, body, navigate_date)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`
      )
      .run(
        candidate.key, candidate.entityType, candidate.entityId, candidate.occurrenceDate, candidate.scheduledAt,
        deliveredAt.toISOString(), status, candidate.title, candidate.body, candidate.navigateDate
      );
    return affected(result) > 0;
  }

  reminderDeliveries(): ReminderDelivery[] {
    const rows = this.db.prepare(
      `SELECT key, entity_type, entity_id, occurrence_date, scheduled_at, delivered_at, status, dismissed_at, title, body, navigate_date
       FROM reminder_deliveries ORDER BY delivered_at`
    ).all() as Row[];
    return rows.map((row) => ({
      key: String(row.key),
      entityType: String(row.entity_type) as ReminderDelivery['entityType'],
      entityId: String(row.entity_id),
      occurrenceDate: String(row.occurrence_date),
      scheduledAt: String(row.scheduled_at),
      deliveredAt: String(row.delivered_at),
      status: String(row.status) as ReminderDelivery['status'],
      dismissedAt: row.dismissed_at === null ? null : String(row.dismissed_at),
      title: String(row.title),
      body: String(row.body),
      navigateDate: String(row.navigate_date)
    }));
  }

  backupData(): BackupData {
    const meta = this.meta();
    const diaries: DiaryBackupEntry[] = (this.db.prepare('SELECT date, title, html, created_at, updated_at FROM diaries ORDER BY date').all() as Row[]).map((row) => ({
      id: String(row.date), date: String(row.date), title: String(row.title), html: String(row.html),
      createdAt: String(row.created_at), updatedAt: String(row.updated_at)
    }));
    const diaryImages: DiaryImageBackup[] = (this.db.prepare('SELECT id, diary_date, mime, width, height, byte_size, caption, created_at, data, thumb FROM diary_images ORDER BY created_at').all() as Row[]).map((row) => ({
      id: String(row.id), date: String(row.diary_date), mime: String(row.mime), width: Number(row.width), height: Number(row.height),
      byteSize: Number(row.byte_size), caption: String(row.caption), createdAt: String(row.created_at),
      data: String(row.data), thumb: String(row.thumb)
    }));
    return {
      groups: this.groups(),
      people: this.people(),
      occasions: this.occasions(),
      relationships: this.relationships(),
      todos: this.todos(),
      reminderDeliveries: this.reminderDeliveries(),
      diaries,
      diaryImages,
      careLabel: meta.careLabel,
      careIcon: meta.careIcon
    };
  }

  exportBackup(appVersion: string): BackupEnvelope {
    return {
      format: 'suishijian-backup',
      formatVersion: 3,
      exportedAt: new Date().toISOString(),
      appVersion,
      data: this.backupData()
    };
  }

  counts(): BackupCounts {
    const data = this.backupData();
    return {
      groups: data.groups.length,
      people: data.people.length,
      occasions: data.occasions.length,
      relationships: data.relationships?.length ?? 0,
      todos: data.todos.length,
      reminderDeliveries: data.reminderDeliveries.length,
      diaries: data.diaries?.length ?? 0,
      diaryImages: data.diaryImages?.length ?? 0
    };
  }

  /** 合并备份中的记录；同 id 更新，不存在的引用视为损坏的备份。 */
  importBackup(data: BackupData): BackupCounts {
    if (!data || !Array.isArray(data.groups) || !Array.isArray(data.people) || !Array.isArray(data.occasions) || !Array.isArray(data.todos)) {
      throw new Error('备份文件的结构不完整');
    }
    const ids = (values: { id?: unknown }[], label: string): Set<string> => {
      const set = new Set<string>();
      for (const value of values) {
        if (typeof value.id !== 'string' || !value.id || value.id.length > 120) throw new Error(`${label}里有无效的编号`);
        if (set.has(value.id)) throw new Error(`${label}里有重复的编号`);
        set.add(value.id);
      }
      return set;
    };
    const groupIds = ids(data.groups, '分组');
    const personIds = ids(data.people, '联系人');
    const occasionIds = ids(data.occasions, '纪念日');
    const relationshipIds = ids(data.relationships ?? [], '关系');
    ids(data.todos, '待办');
    for (const group of data.groups) {
      if (group.id !== UNGROUPED_ID) this.requireGroupForImport(group.id, groupIds);
    }
    for (const person of data.people) {
      const valid = validatePersonInput(person);
      for (const groupId of valid.groupIds) {
        if (!groupIds.has(groupId) && !this.db.prepare('SELECT 1 FROM groups WHERE id = ?').get(groupId)) {
          throw new Error(`联系人「${person.name}」指向了不存在的分组`);
        }
      }
    }
    const validRelationships: Relationship[] = [];
    for (const relationship of data.relationships ?? []) {
      const valid = canonicalizeRelationship(validateRelationshipInput(relationship));
      for (const linkedId of [valid.personAId, valid.personBId]) {
        if (!personIds.has(linkedId) && !this.db.prepare('SELECT 1 FROM people WHERE id = ?').get(linkedId)) {
          throw new Error('备份里有一段关系指向了不存在的联系人');
        }
      }
      if (!relationshipIds.has(relationship.id)) throw new Error('备份里有无效的关系编号');
      validRelationships.push({ ...valid, id: relationship.id, createdAt: relationship.createdAt, updatedAt: relationship.updatedAt });
    }
    for (const occasion of data.occasions) {
      const valid = validateOccasionInput(occasion);
      for (const linkedId of valid.personIds ?? []) {
        if (!personIds.has(linkedId) && !this.db.prepare('SELECT 1 FROM people WHERE id = ?').get(linkedId)) {
          throw new Error(`纪念日「${occasion.title}」指向了不存在的联系人`);
        }
      }
    }
    for (const todo of data.todos) {
      const valid = validateTodoInput(todo);
      for (const linkedId of valid.carePersonIds) {
        if (!personIds.has(linkedId) && !this.db.prepare('SELECT 1 FROM people WHERE id = ?').get(linkedId)) {
          throw new Error(`待办「${todo.title}」关联了不存在的联系人`);
        }
      }
    }
    const diaryDates = new Set<string>();
    for (const diary of data.diaries ?? []) {
      if (!diary || typeof diary.date !== 'string') throw new Error('备份里有无效的日记日期');
      this.checkedDiaryDate(diary.date);
      if (diaryDates.has(diary.date)) throw new Error('备份里有重复的日记日期');
      diaryDates.add(diary.date);
      sanitizeDiaryHtml(diary.html ?? '');
    }
    const imageIds = new Set<string>();
    for (const image of data.diaryImages ?? []) {
      if (!image || typeof image.id !== 'string' || !/^[a-f0-9-]{36}$/i.test(image.id) || imageIds.has(image.id)) throw new Error('备份里有无效的图片编号');
      if (typeof image.date !== 'string' || !diaryDates.has(image.date)) throw new Error('备份里的图片没有对应的日记');
      if (typeof image.data !== 'string' || image.data.length > 9_000_000 || typeof image.thumb !== 'string' || image.thumb.length > 600_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(image.data) || !/^[A-Za-z0-9+/]+={0,2}$/.test(image.thumb)) throw new Error('备份里的图片数据损坏');
      if (Buffer.from(image.data, 'base64').length > 5 * 1024 * 1024) throw new Error('备份里的图片超过 5 MB');
      imageIds.add(image.id);
    }
    const counts = this.counts();
    const added: BackupCounts = { groups: 0, people: 0, occasions: 0, relationships: 0, todos: 0, reminderDeliveries: 0, diaries: 0, diaryImages: 0 };
    for (const group of data.groups) if (!this.hasRow('groups', group.id)) added.groups++;
    for (const person of data.people) if (!this.hasRow('people', person.id)) added.people++;
    for (const occasion of data.occasions) if (!this.hasRow('occasions', occasion.id)) added.occasions++;
    for (const relationship of validRelationships) if (!this.hasRow('relationships', relationship.id)) added.relationships++;
    for (const todo of data.todos) if (!this.hasRow('todos', todo.id)) added.todos++;
    for (const diary of data.diaries ?? []) if (!this.hasRow('diaries', diary.date)) added.diaries++;
    for (const image of data.diaryImages ?? []) if (!this.hasRow('diary_images', image.id)) added.diaryImages++;
    void counts;

    this.transaction(() => {
      const now = new Date().toISOString();
      const g = this.db.prepare(
        `INSERT INTO groups(id, name, color, sort_order, system, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, color = excluded.color, sort_order = excluded.sort_order,
           system = excluded.system, updated_at = excluded.updated_at`
      );
      for (const group of data.groups) {
        const valid = validateGroupInput(group);
        g.run(group.id, valid.name, valid.color, Number(group.sortOrder) || 0, group.system ? 1 : 0, group.createdAt || now, now);
      }
      const p = this.db.prepare(
        `INSERT INTO people(id, name, group_id, birth_year, birth_month, birth_day, birth_time, death_year, death_month, death_day, death_time,
           note, status, occupation, location, bio, cared, care_label, care_icon, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, group_id = excluded.group_id, note = excluded.note, status = excluded.status,
           birth_year = excluded.birth_year, birth_month = excluded.birth_month, birth_day = excluded.birth_day, birth_time = excluded.birth_time,
           death_year = excluded.death_year, death_month = excluded.death_month, death_day = excluded.death_day, death_time = excluded.death_time,
           occupation = excluded.occupation,
           location = excluded.location, bio = excluded.bio, cared = excluded.cared,
           care_label = excluded.care_label, care_icon = excluded.care_icon, updated_at = excluded.updated_at`
      );
      for (const person of data.people) {
        const valid = validatePersonInput(person);
        p.run(
          person.id, valid.name, valid.groupId, valid.birthYear, valid.birthMonth, valid.birthDay, valid.birthTime,
          valid.deathYear, valid.deathMonth, valid.deathDay, valid.deathTime,
          valid.note, valid.status, valid.occupation, valid.location, valid.bio, valid.cared ? 1 : 0,
          valid.careLabel, valid.careIcon, person.createdAt || now, now
        );
        this.setPersonGroups(person.id, valid.groupIds);
      }
      const r = this.db.prepare(
        `INSERT INTO relationships(id, person_a_id, person_b_id, a_calls_b, b_calls_a, note, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET person_a_id = excluded.person_a_id, person_b_id = excluded.person_b_id,
           a_calls_b = excluded.a_calls_b, b_calls_a = excluded.b_calls_a, note = excluded.note, updated_at = excluded.updated_at`
      );
      for (const relationship of validRelationships) {
        r.run(relationship.id, relationship.personAId, relationship.personBId, relationship.aCallsB, relationship.bCallsA,
          relationship.note, relationship.createdAt || now, now);
      }
      const o = this.db.prepare(
        `INSERT INTO occasions(id, title, kind, person_id, calendar, recurrence, year, month, day, lunar_leap, leap_policy,
           reminder_enabled, reminder_offset_days, reminder_time, reminder_sound, time, life_source, care_person_ids, care_label, care_icon, virtue_path, virtue_element, virtue_scene, note, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET title = excluded.title, kind = excluded.kind, person_id = excluded.person_id,
           calendar = excluded.calendar, recurrence = excluded.recurrence, year = excluded.year, month = excluded.month,
           day = excluded.day, lunar_leap = excluded.lunar_leap, leap_policy = excluded.leap_policy,
           reminder_enabled = excluded.reminder_enabled, reminder_offset_days = excluded.reminder_offset_days,
           reminder_time = excluded.reminder_time, reminder_sound = excluded.reminder_sound,
           time = excluded.time, life_source = excluded.life_source, care_person_ids = excluded.care_person_ids,
           care_label = excluded.care_label, care_icon = excluded.care_icon, virtue_path = excluded.virtue_path, virtue_element = excluded.virtue_element, virtue_scene = excluded.virtue_scene,
          note = excluded.note, updated_at = excluded.updated_at`
      );
      for (const occasion of data.occasions) {
        const valid = validateOccasionInput(occasion);
        o.run(occasion.id, valid.title, valid.kind, valid.personId, valid.calendar, valid.recurrence, valid.year, valid.month, valid.day,
          valid.lunarLeap ? 1 : 0, valid.leapPolicy, valid.reminderEnabled ? 1 : 0, valid.reminderOffsetDays, valid.reminderTime,
          valid.reminderSound ?? null, valid.time ?? null, valid.lifeSource ?? null, JSON.stringify(valid.carePersonIds ?? []),
          valid.careLabel, valid.careIcon, valid.virtuePath, valid.virtueElement, valid.virtueScene, valid.note, occasion.createdAt || now, now);
        this.setOccasionPeople(occasion.id, valid.personIds ?? []);
      }
      // 导入后把人物生卒与自动纪念对齐：已有 lifeSource 事件原地更新（不会重复建），
      // 缺失的按备份内匹配的手工纪念认领或补建；旧备份没有新字段时按「未填」处理。
      const syncIds = new Set<string>(data.people.map((person) => person.id));
      for (const occasion of data.occasions) {
        if (occasion.lifeSource === 'birth' || occasion.lifeSource === 'death') {
          if (typeof occasion.personId === 'string' && occasion.personId) syncIds.add(occasion.personId);
        }
      }
      for (const personId of syncIds) this.syncLifeOccasions(personId);
      const t = this.db.prepare(
        `INSERT INTO todos(id, title, note, start_date, end_date, all_day, start_time, end_time, completed, completed_at,
           reminder_enabled, reminder_lead_minutes, reminder_at, reminder_sound, cared, care_person_ids, care_label, care_icon, virtue_path, virtue_element, virtue_scene, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET title = excluded.title, note = excluded.note, start_date = excluded.start_date,
           end_date = excluded.end_date, all_day = excluded.all_day, start_time = excluded.start_time, end_time = excluded.end_time,
           completed = excluded.completed, completed_at = excluded.completed_at, reminder_enabled = excluded.reminder_enabled,
           reminder_lead_minutes = excluded.reminder_lead_minutes, reminder_at = excluded.reminder_at,
           reminder_sound = excluded.reminder_sound, cared = excluded.cared, care_person_ids = excluded.care_person_ids,
           care_label = excluded.care_label, care_icon = excluded.care_icon, virtue_path = excluded.virtue_path, virtue_element = excluded.virtue_element, virtue_scene = excluded.virtue_scene,
          updated_at = excluded.updated_at`
      );
      for (const todo of data.todos) {
        const valid = validateTodoInput(todo);
        t.run(todo.id, valid.title, valid.note, valid.startDate, valid.endDate, valid.allDay ? 1 : 0, valid.startTime, valid.endTime,
          todo.completed ? 1 : 0, todo.completed ? todo.completedAt || now : null, valid.reminderEnabled ? 1 : 0, valid.reminderLeadMinutes,
          valid.reminderAt ?? null, valid.reminderSound ?? null, valid.cared ? 1 : 0, JSON.stringify(valid.carePersonIds),
          valid.careLabel, valid.careIcon, valid.virtuePath, valid.virtueElement, valid.virtueScene, todo.createdAt || now, now);
      }
      const diary = this.db.prepare(
        `INSERT INTO diaries(date, title, html, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(date) DO UPDATE SET title = excluded.title, html = excluded.html, updated_at = excluded.updated_at`
      );
      for (const entry of data.diaries ?? []) {
        diary.run(entry.date, cleanText(entry.title ?? '', '日记标题', 80), sanitizeDiaryHtml(entry.html ?? ''), entry.createdAt || now, entry.updatedAt || now);
      }
      const image = this.db.prepare(
        `INSERT INTO diary_images(id, diary_date, mime, width, height, byte_size, caption, created_at, data, thumb)
         VALUES (?, ?, 'image/webp', ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET diary_date = excluded.diary_date, width = excluded.width, height = excluded.height,
           byte_size = excluded.byte_size, caption = excluded.caption, created_at = excluded.created_at, data = excluded.data, thumb = excluded.thumb`
      );
      for (const item of data.diaryImages ?? []) {
        image.run(item.id, item.date, Number(item.width) || 1, Number(item.height) || 1, Buffer.from(item.data, 'base64').length,
          cleanText(item.caption ?? '', '图片题注', 120), item.createdAt || now, item.data, item.thumb);
      }
      if (data.careLabel !== undefined && typeof data.careLabel === 'string') this.db.prepare("INSERT INTO meta(key, value) VALUES ('careLabel', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(cleanText(data.careLabel, '名称', 12) || '特别关心');
      if (data.careIcon && CARE_ICON_IDS.includes(data.careIcon)) this.db.prepare("INSERT INTO meta(key, value) VALUES ('careIcon', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(data.careIcon);
      const d = this.db.prepare(
        `INSERT INTO reminder_deliveries(key, entity_type, entity_id, occurrence_date, scheduled_at, delivered_at, status, dismissed_at, title, body, navigate_date)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET dismissed_at = excluded.dismissed_at, delivered_at = excluded.delivered_at, status = excluded.status`
      );
      for (const delivery of data.reminderDeliveries ?? []) {
        if (!delivery || typeof delivery.key !== 'string' || typeof delivery.title !== 'string' || typeof delivery.body !== 'string') continue;
        if (delivery.status !== 'delivered' && delivery.status !== 'missed') continue;
        d.run(delivery.key, delivery.entityType, delivery.entityId, delivery.occurrenceDate, delivery.scheduledAt, delivery.deliveredAt,
          delivery.status, delivery.dismissedAt ?? null, delivery.title, delivery.body, delivery.navigateDate);
      }
      const root = this.db.prepare('SELECT id FROM groups WHERE id = ?').get(UNGROUPED_ID);
      if (!root) {
        g.run(UNGROUPED_ID, '未分组', GROUP_COLORS[7].value, 0, 1, now, now);
      }
    });
    return added;
  }

  /**
   * 用一份完整备份整册替换当前册页（云同步拉取远端时使用）。
   * 先在临时内存库里完整校验一遍，校验通过才清空现有数据再导入，避免半途失败留下空册。
   */
  replaceFromBackup(data: BackupData): BackupCounts {
    const probe = new Vault(':memory:');
    try {
      probe.importBackup(data);
    } finally {
      probe.close();
    }
    this.transaction(() => {
      this.db.exec(
        `DELETE FROM reminder_deliveries;
         DELETE FROM diary_images;
         DELETE FROM diaries;
         DELETE FROM todos;
         DELETE FROM relationships;
         DELETE FROM occasion_people;
         DELETE FROM occasions;
         DELETE FROM person_groups;
         DELETE FROM people;
         DELETE FROM groups;`
      );
    });
    this.importBackup(data);
    return this.counts();
  }

  private requireGroupForImport(_id: string, _groupIds: Set<string>): void {
    // 分组本身的合法性由其字段校验负责。
  }

  private hasRow(table: 'groups' | 'people' | 'occasions' | 'relationships' | 'todos' | 'diaries' | 'diary_images', id: string): boolean {
    const column = table === 'diaries' ? 'date' : 'id';
    return Boolean(this.db.prepare(`SELECT 1 FROM ${table} WHERE ${column} = ?`).get(id));
  }

  previewRoster(parsed: ParsedRoster): {
    rows: { row: number; name: string; group: string; birthday: string; calendar: string; action: 'new' | 'duplicate' | 'invalid'; message: string }[];
    summary: { total: number; new: number; duplicate: number; invalid: number };
  } {
    const groups = new Map(this.groups().map((group) => [group.name.toLowerCase(), group]));
    const people = this.people();
    const occasions = this.occasions();
    const rows: ReturnType<Vault['previewRoster']>['rows'] = [];
    const incoming = new Set<string>();
    for (const invalid of parsed.invalid) {
      rows.push({ row: invalid.line, name: invalid.name || '（空）', group: '', birthday: '', calendar: '', action: 'invalid', message: invalid.message });
    }
    for (const row of parsed.valid) {
      const group = groups.get(row.group.toLowerCase());
      const duplicatePerson = people.find((person) => person.name === row.name && group && person.groupId === group.id);
      const duplicateOccasion =
        duplicatePerson &&
        occasions.some(
          (occasion) =>
            occasion.personId === duplicatePerson.id && occasion.kind === row.kind && occasion.calendar === row.calendar &&
            occasion.month === row.month && occasion.day === row.day && (occasion.lunarLeap === row.lunarLeap || row.calendar !== 'lunar')
        );
      const signature = `${row.group.toLowerCase()}|${row.name}|${row.kind}|${row.calendar}|${row.recurrence}|${row.month}-${row.day}|${row.lunarLeap}`;
      const duplicate = Boolean(duplicateOccasion) || incoming.has(signature);
      if (!duplicate) incoming.add(signature);
      rows.push({
        row: row.line,
        name: row.name,
        group: row.group,
        birthday: row.dateLabel,
        calendar: row.calendarLabel,
        action: duplicate ? 'duplicate' : 'new',
        message: duplicate ? '花名册里已有这个人，将跳过' : '将新建联系人与纪念日'
      });
    }
    rows.sort((a, b) => a.row - b.row);
    return {
      rows,
      summary: {
        total: rows.length,
        new: rows.filter((row) => row.action === 'new').length,
        duplicate: rows.filter((row) => row.action === 'duplicate').length,
        invalid: rows.filter((row) => row.action === 'invalid').length
      }
    };
  }

  importRoster(parsed: ParsedRoster): RosterImportResult {
    const preview = this.previewRoster(parsed);
    const invalidLines = new Set(parsed.invalid.map((row) => row.line));
    const duplicateLines = new Set(preview.rows.filter((row) => row.action === 'duplicate').map((row) => row.row));
    const result: RosterImportResult = { addedGroups: 0, addedPeople: 0, addedOccasions: 0, skipped: 0 };
    this.transaction(() => {
      const now = new Date().toISOString();
      const usedColors = this.groups().map((group) => group.color.toLowerCase());
      let paletteIndex = 0;
      const findOrCreateGroup = (name: string): string => {
        if (name === '未分组') return UNGROUPED_ID;
        const existing = this.db.prepare('SELECT id FROM groups WHERE name = ? COLLATE NOCASE').get(name) as Row | undefined;
        if (existing) return String(existing.id);
        let color = GROUP_COLORS[paletteIndex % GROUP_COLORS.length].value;
        for (let i = 0; i < GROUP_COLORS.length; i++) {
          const candidate = GROUP_COLORS[(paletteIndex + i) % GROUP_COLORS.length].value;
          if (!usedColors.includes(candidate.toLowerCase())) {
            color = candidate;
            paletteIndex = (paletteIndex + i + 1) % GROUP_COLORS.length;
            break;
          }
        }
        usedColors.push(color.toLowerCase());
        const sort = Number((this.db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS value FROM groups').get() as Row).value) + 1;
        this.db.prepare('INSERT INTO groups(id, name, color, sort_order, system, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)')
          .run(randomUUID(), name, color, sort, now, now);
        result.addedGroups++;
        return String((this.db.prepare('SELECT id FROM groups WHERE name = ? COLLATE NOCASE').get(name) as Row).id);
      };
      for (const row of parsed.valid) {
        if (invalidLines.has(row.line) || duplicateLines.has(row.line)) {
          result.skipped++;
          continue;
        }
        const groupId = findOrCreateGroup(row.group);
        const existingPerson = this.db.prepare('SELECT id FROM people WHERE name = ? AND group_id = ?').get(row.name, groupId) as Row | undefined;
        let personId: string;
        if (existingPerson) {
          personId = String(existingPerson.id);
        } else {
          personId = randomUUID();
          this.db.prepare('INSERT INTO people(id, name, group_id, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
            .run(personId, row.name, groupId, '', now, now);
          this.setPersonGroups(personId, [groupId]);
          result.addedPeople++;
        }
        const { occasion } = rosterImportInputs(row, groupId, personId);
        const value = validateOccasionInput(occasion);
        this.db.prepare(
          `INSERT INTO occasions(id, title, kind, person_id, calendar, recurrence, year, month, day, lunar_leap, leap_policy,
             reminder_enabled, reminder_offset_days, reminder_time, note, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          randomUUID(), value.title, value.kind, value.personId, value.calendar, value.recurrence, value.year, value.month, value.day,
          value.lunarLeap ? 1 : 0, value.leapPolicy, value.reminderEnabled ? 1 : 0, value.reminderOffsetDays, value.reminderTime,
          value.note, now, now
        );
        result.addedOccasions++;
      }
    });
    return result;
  }

  clearForTests(): void {
    this.transaction(() => {
      this.db.exec("DELETE FROM reminder_deliveries; DELETE FROM todos; DELETE FROM occasions; DELETE FROM people; DELETE FROM groups WHERE system = 0;");
    });
  }

  templateCsv(): string {
    return rosterTemplateCsv().replace('\uFEFF', '');
  }
}

export function parseBackupJson(text: string): BackupEnvelope {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('这不是有效的 JSON 备份文件');
  }
  const envelope = parsed as Partial<BackupEnvelope>;
  if (envelope?.format !== 'suishijian-backup' || (envelope.formatVersion !== 1 && envelope.formatVersion !== 2 && envelope.formatVersion !== 3) || !envelope.data) {
    throw new Error('无法识别这个备份文件：格式或版本不符');
  }
  return envelope as BackupEnvelope;
}

export function parseBackupRoster(text: string): ParsedRoster {
  return parseRosterCsv(text);
}

export function previewBackupAgainstVault(vault: Vault, data: BackupData): {
  counts: BackupCounts;
  newCounts: BackupCounts;
  duplicateTotal: number;
} {
  const has = (table: string, id: string): boolean => Boolean(vault.db.prepare(`SELECT 1 FROM ${table} WHERE id = ?`).get(id));
  const count = <T extends { id: string }>(rows: T[], table: string): number => rows.filter((row) => !has(table, row.id)).length;
  const current = vault.counts();
  const newCounts: BackupCounts = {
    groups: count(data.groups, 'groups'),
    people: count(data.people, 'people'),
    occasions: count(data.occasions, 'occasions'),
    relationships: count(data.relationships ?? [], 'relationships'),
    todos: count(data.todos, 'todos'),
    reminderDeliveries: Math.max(0, (data.reminderDeliveries?.length ?? 0) - current.reminderDeliveries),
    diaries: (data.diaries ?? []).filter((entry) => !has('diaries', entry.date)).length,
    diaryImages: (data.diaryImages ?? []).filter((entry) => !has('diary_images', entry.id)).length
  };
  return {
    counts: {
      groups: data.groups.length,
      people: data.people.length,
      occasions: data.occasions.length,
      relationships: data.relationships?.length ?? 0,
      todos: data.todos.length,
      reminderDeliveries: data.reminderDeliveries?.length ?? 0,
      diaries: data.diaries?.length ?? 0,
      diaryImages: data.diaryImages?.length ?? 0
    },
    newCounts,
    duplicateTotal: Math.max(0,
      data.groups.length + data.people.length + data.occasions.length + (data.relationships?.length ?? 0) + data.todos.length -
      (newCounts.groups + newCounts.people + newCounts.occasions + newCounts.relationships + newCounts.todos))
  };
}
