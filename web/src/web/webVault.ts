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
  VaultSnapshot
} from '../shared/types';
import { CARE_ICON_IDS, GROUP_COLORS, UNGROUPED_ID } from '../shared/types';
import { parseIsoParts } from '../shared/date';
import { parseRosterCsv, rosterImportInputs, rosterTemplateCsv, type ParsedRoster } from '../main/data/roster';
import {
  cleanText,
  validateGroupInput,
  validateOccasionInput,
  validatePersonInput,
  validateRelationshipInput,
  validateTodoInput
} from '../main/data/validation';
import { base64ByteLength, diaryPlainText, sanitizeDiaryHtml } from './sanitize';

export { sanitizeDiaryHtml, diaryPlainText };

function nowIso(): string {
  return new Date().toISOString();
}

export function newId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch {
    // 非安全上下文没有 randomUUID，退回下方手工生成 v4。
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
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

export interface FullBackupData extends BackupData {
  relationships: Relationship[];
  diaries: DiaryBackupEntry[];
  diaryImages: DiaryImageBackup[];
}

export function emptyBackupData(): FullBackupData {
  return {
    groups: [],
    people: [],
    occasions: [],
    relationships: [],
    todos: [],
    reminderDeliveries: [],
    diaries: [],
    diaryImages: [],
    careLabel: '特别关心',
    careIcon: 'star'
  };
}

/** 把任意来源（旧版网页数据 / 备份 / 云端文档）的数组字段补全并排序，不抛错。 */
function normalizeLoaded(data: Partial<BackupData> | null | undefined): FullBackupData {
  const base = emptyBackupData();
  const source = (data ?? {}) as Partial<BackupData>;
  const arr = <T>(value: T[] | undefined): T[] => (Array.isArray(value) ? value : []);
  return {
    groups: arr(source.groups),
    people: arr(source.people),
    occasions: arr(source.occasions),
    relationships: arr(source.relationships),
    todos: arr(source.todos),
    reminderDeliveries: arr(source.reminderDeliveries),
    diaries: arr(source.diaries),
    diaryImages: arr(source.diaryImages),
    careLabel: typeof source.careLabel === 'string' && source.careLabel ? source.careLabel : '特别关心',
    careIcon: CARE_ICON_IDS.includes(source.careIcon as CareIconId) ? (source.careIcon as CareIconId) : 'star'
  };
}

/**
 * 浏览器版册页数据层：与桌面端 Vault（SQLite）对外语义一一对应，内存里保存整册（含图片 base64），
 * 每次写入成功后由使用方持久化到 IndexedDB 并调度云端同步。校验复用桌面端同一份 validation.ts。
 */
export class WebVault {
  private meta: VaultMeta;
  private data: FullBackupData;

  constructor(initial?: Partial<BackupData> | null, options: { meta?: Partial<VaultMeta> } = {}) {
    this.data = normalizeLoaded(initial);
    this.meta = {
      createdAt: options.meta?.createdAt ?? nowIso(),
      isDemo: Boolean(options.meta?.isDemo),
      careLabel: this.data.careLabel || '特别关心',
      careIcon: (CARE_ICON_IDS.includes(this.data.careIcon as CareIconId) ? this.data.careIcon : 'star') as CareIconId
    };
    this.ensureRootGroup();
  }

  private ensureRootGroup(): void {
    if (!this.data.groups.some((group) => group.id === UNGROUPED_ID)) {
      const now = nowIso();
      this.data.groups.unshift({ id: UNGROUPED_ID, name: '未分组', color: GROUP_COLORS[7].value, sortOrder: 0, system: true, createdAt: now, updatedAt: now });
    }
  }

  // ── 序列化 ──────────────────────────────────────────────────────────────

  backupData(): BackupData {
    return {
      groups: clone(this.data.groups),
      people: clone(this.data.people),
      occasions: clone(this.data.occasions),
      relationships: clone(this.data.relationships),
      todos: clone(this.data.todos),
      reminderDeliveries: clone(this.data.reminderDeliveries),
      diaries: clone(this.data.diaries),
      diaryImages: clone(this.data.diaryImages),
      careLabel: this.meta.careLabel,
      careIcon: this.meta.careIcon
    };
  }

  metaInfo(): VaultMeta {
    return { ...this.meta };
  }

  exportBackup(appVersion: string): BackupEnvelope {
    return { format: 'suishijian-backup', formatVersion: 3, exportedAt: nowIso(), appVersion, data: this.backupData() };
  }

  counts(): BackupCounts {
    const data = this.data;
    return {
      groups: data.groups.length,
      people: data.people.length,
      occasions: data.occasions.length,
      relationships: data.relationships.length,
      todos: data.todos.length,
      reminderDeliveries: data.reminderDeliveries.length,
      diaries: data.diaries.length,
      diaryImages: data.diaryImages.length
    };
  }

  private sortedGroups(): Group[] {
    return clone(this.data.groups).sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
  }

  private sortedPeople(): Person[] {
    return clone(this.data.people).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name));
  }

  private sortedOccasions(): Occasion[] {
    return clone(this.data.occasions).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.title.localeCompare(b.title));
  }

  private sortedTodos(): Todo[] {
    return clone(this.data.todos).sort((a, b) => a.startDate.localeCompare(b.startDate) || a.createdAt.localeCompare(b.createdAt));
  }

  private sortedRelationships(): Relationship[] {
    return clone(this.data.relationships).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  }

  private diarySummaries(): DiarySummary[] {
    return clone(this.data.diaries)
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((entry) => ({
        date: entry.date,
        title: entry.title,
        excerpt: diaryPlainText(entry.html).slice(0, 90),
        imageCount: this.data.diaryImages.filter((image) => image.date === entry.date).length,
        updatedAt: entry.updatedAt
      }));
  }

  private missedReminders(): ReminderDelivery[] {
    return clone(this.data.reminderDeliveries)
      .filter((delivery) => delivery.status === 'missed' && delivery.dismissedAt === null)
      .sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt))
      .map((delivery) => ({ ...delivery, status: 'missed' as const, dismissedAt: null }));
  }

  snapshot(): VaultSnapshot {
    return {
      path: '云端册页',
      name: '岁时笺',
      meta: this.metaInfo(),
      groups: this.sortedGroups(),
      people: this.sortedPeople(),
      occasions: this.sortedOccasions(),
      relationships: this.sortedRelationships(),
      todos: this.sortedTodos(),
      missedReminders: this.missedReminders(),
      diary: this.diarySummaries()
    };
  }

  // ── 内部引用检查 ────────────────────────────────────────────────────────

  private requireGroup(id: string): void {
    if (!this.data.groups.some((group) => group.id === id)) throw new Error('分组不存在，可能已被删除');
  }

  private requirePerson(id: string): void {
    if (!this.data.people.some((person) => person.id === id)) throw new Error('联系人不存在，可能已被删除');
  }

  private dismissDeliveries(entityType: 'occasion' | 'todo', entityId: string, at = nowIso()): void {
    for (const delivery of this.data.reminderDeliveries) {
      if (delivery.entityType === entityType && delivery.entityId === entityId && delivery.dismissedAt === null) delivery.dismissedAt = at;
    }
  }

  private findPerson(id: string): Person | undefined {
    return this.data.people.find((person) => person.id === id);
  }

  // ── 分组 ────────────────────────────────────────────────────────────────

  createGroup(input: GroupInput): VaultSnapshot {
    const value = validateGroupInput(input);
    if (this.data.groups.some((group) => group.name.toLowerCase() === value.name.toLowerCase())) throw new Error(`已有名为「${value.name}」的分组`);
    const now = nowIso();
    const sort = this.data.groups.reduce((max, group) => Math.max(max, group.sortOrder), 0) + 1;
    this.data.groups.push({ id: newId(), name: value.name, color: value.color, sortOrder: sort, system: false, createdAt: now, updatedAt: now });
    return this.snapshot();
  }

  updateGroup(id: string, input: GroupInput): VaultSnapshot {
    const group = this.data.groups.find((item) => item.id === id);
    if (!group) throw new Error('分组不存在，可能已被删除');
    const value = validateGroupInput(input);
    if (this.data.groups.some((item) => item.id !== id && item.name.toLowerCase() === value.name.toLowerCase())) throw new Error(`已有名为「${value.name}」的分组`);
    group.name = value.name;
    group.color = value.color;
    group.updatedAt = nowIso();
    return this.snapshot();
  }

  reorderGroups(ids: string[]): VaultSnapshot {
    const existing = new Set(this.data.groups.map((group) => group.id));
    if (!Array.isArray(ids) || ids.length !== existing.size) throw new Error('分组顺序已变化，请重新排序');
    const seen = new Set<string>();
    for (const id of ids) {
      if (typeof id !== 'string' || !existing.has(id) || seen.has(id)) throw new Error('分组顺序已变化，请重新排序');
      seen.add(id);
    }
    const now = nowIso();
    ids.forEach((id, index) => {
      const group = this.data.groups.find((item) => item.id === id)!;
      group.sortOrder = index + 1;
      group.updatedAt = now;
    });
    return this.snapshot();
  }

  removeGroup(id: string): VaultSnapshot {
    const group = this.data.groups.find((item) => item.id === id);
    if (!group) throw new Error('分组不存在');
    if (group.system) throw new Error('「未分组」是默认分组，不能删除');
    const count = this.data.people.filter((person) => person.groupId === id).length;
    if (count > 0) throw new Error(`这个分组里还有 ${count} 位联系人，请先把他们移到其他分组`);
    this.data.groups = this.data.groups.filter((item) => item.id !== id);
    for (const person of this.data.people) person.groupIds = person.groupIds.filter((groupId) => groupId !== id);
    return this.snapshot();
  }

  updateCare(input: CarePreferenceInput): VaultSnapshot {
    const label = cleanText(input?.label ?? '', '特别关心的名称', 12) || '特别关心';
    const icon = CARE_ICON_IDS.includes(input?.icon) ? input.icon : 'star';
    this.meta.careLabel = label;
    this.meta.careIcon = icon;
    this.data.careLabel = label;
    this.data.careIcon = icon;
    return this.snapshot();
  }

  // ── 人物与自动纪念 ──────────────────────────────────────────────────────

  private deleteLifeOccasion(occasionId: string, personId: string): void {
    this.dismissDeliveries('occasion', occasionId);
    this.data.occasions = this.data.occasions.filter((occasion) => !(occasion.id === occasionId && occasion.personId === personId && occasion.lifeSource !== null));
  }

  private syncLifeOccasions(personId: string, previousName?: string | null): void {
    const person = this.findPerson(personId);
    if (!person) return;
    for (const source of ['birth', 'death'] as const) {
      const year = source === 'birth' ? person.birthYear : person.deathYear;
      const month = source === 'birth' ? person.birthMonth : person.deathMonth;
      const day = source === 'birth' ? person.birthDay : person.deathDay;
      const time = source === 'birth' ? person.birthTime : person.deathTime;
      const managed = this.data.occasions.filter((occasion) => occasion.lifeSource === source && occasion.personId === person.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
      if (year === null || month === null || day === null || year < 1 || year > 9999) {
        for (const row of managed) this.deleteLifeOccasion(row.id, person.id);
        continue;
      }
      const now = nowIso();
      const label = source === 'birth' ? '生日' : '忌日';
      const kind: Occasion['kind'] = source === 'birth' ? 'birthday' : 'memorial';
      const defaultTitle = `${person.name}的${label}`;
      const oldDefaultTitle = previousName ? `${previousName}的${label}` : null;
      if (managed.length > 0) {
        const keep = managed[0];
        for (const extra of managed.slice(1)) this.deleteLifeOccasion(extra.id, person.id);
        const currentTitle = keep.title;
        const followRename = currentTitle === '' || currentTitle === oldDefaultTitle || currentTitle === defaultTitle;
        keep.title = followRename ? defaultTitle : currentTitle;
        keep.kind = kind;
        keep.personId = person.id;
        keep.personIds = [person.id, ...keep.personIds.filter((id) => id !== person.id)];
        keep.calendar = 'solar';
        keep.recurrence = 'yearly';
        keep.year = year;
        keep.month = month;
        keep.day = day;
        keep.time = time;
        keep.updatedAt = now;
        continue;
      }
      const candidate = this.data.occasions
        .filter((occasion) => occasion.personId === person.id && occasion.lifeSource === null && occasion.kind === kind && occasion.calendar === 'solar' && occasion.recurrence === 'yearly' && occasion.year === year && occasion.month === month && occasion.day === day)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))[0];
      if (candidate) {
        candidate.lifeSource = source;
        candidate.time = time;
        candidate.personId = person.id;
        candidate.personIds = [person.id, ...candidate.personIds.filter((id) => id !== person.id)];
        candidate.updatedAt = now;
        continue;
      }
      this.data.occasions.push({
        id: newId(),
        title: defaultTitle,
        kind,
        personId: person.id,
        personIds: [person.id],
        carePersonIds: [],
        careLabel: null,
        careIcon: null,
        virtuePath: null,
        virtueElement: null,
        virtueScene: null,
        calendar: 'solar',
        recurrence: 'yearly',
        year,
        month,
        day,
        lunarLeap: false,
        leapPolicy: 'regular',
        reminderEnabled: true,
        reminderOffsetDays: 0,
        reminderTime: '09:00',
        reminderSound: null,
        time,
        lifeSource: source,
        note: '',
        createdAt: now,
        updatedAt: now
      });
    }
  }

  private nextPerson(id: string, valid: ReturnType<typeof validatePersonInput>, createdAt?: string): Person {
    const now = nowIso();
    return {
      id,
      name: valid.name,
      groupId: valid.groupId,
      groupIds: valid.groupIds,
      birthYear: valid.birthYear,
      birthMonth: valid.birthMonth,
      birthDay: valid.birthDay,
      birthTime: valid.birthTime,
      deathYear: valid.deathYear,
      deathMonth: valid.deathMonth,
      deathDay: valid.deathDay,
      deathTime: valid.deathTime,
      note: valid.note,
      status: valid.status,
      occupation: valid.occupation,
      location: valid.location,
      bio: valid.bio,
      cared: valid.cared,
      careLabel: valid.careLabel,
      careIcon: valid.careIcon,
      createdAt: createdAt || now,
      updatedAt: now
    };
  }

  createPerson(input: PersonInput): VaultSnapshot {
    const value = validatePersonInput(input);
    for (const groupId of value.groupIds) this.requireGroup(groupId);
    const person = this.nextPerson(newId(), value);
    this.data.people.push(person);
    this.syncLifeOccasions(person.id);
    return this.snapshot();
  }

  updatePerson(id: string, input: PersonInput): VaultSnapshot {
    const existing = this.findPerson(id);
    if (!existing) throw new Error('联系人不存在，可能已被删除');
    const previousName = existing.name;
    const value = validatePersonInput({
      ...input,
      birthYear: input.birthYear !== undefined ? input.birthYear : existing.birthYear,
      birthMonth: input.birthMonth !== undefined ? input.birthMonth : existing.birthMonth,
      birthDay: input.birthDay !== undefined ? input.birthDay : existing.birthDay,
      birthTime: input.birthTime !== undefined ? input.birthTime : existing.birthTime,
      deathYear: input.deathYear !== undefined ? input.deathYear : existing.deathYear,
      deathMonth: input.deathMonth !== undefined ? input.deathMonth : existing.deathMonth,
      deathDay: input.deathDay !== undefined ? input.deathDay : existing.deathDay,
      deathTime: input.deathTime !== undefined ? input.deathTime : existing.deathTime,
      careLabel: input.careLabel !== undefined ? input.careLabel : existing.careLabel,
      careIcon: input.careIcon !== undefined ? input.careIcon : existing.careIcon
    });
    for (const groupId of value.groupIds) this.requireGroup(groupId);
    Object.assign(existing, {
      name: value.name,
      groupId: value.groupId,
      groupIds: value.groupIds,
      birthYear: value.birthYear,
      birthMonth: value.birthMonth,
      birthDay: value.birthDay,
      birthTime: value.birthTime,
      deathYear: value.deathYear,
      deathMonth: value.deathMonth,
      deathDay: value.deathDay,
      deathTime: value.deathTime,
      note: value.note,
      status: value.status,
      occupation: value.occupation,
      location: value.location,
      bio: value.bio,
      cared: value.cared,
      careLabel: value.careLabel,
      careIcon: value.careIcon,
      updatedAt: nowIso()
    });
    this.syncLifeOccasions(id, previousName);
    return this.snapshot();
  }

  updatePersonProfile(id: string, patch: PersonProfilePatch): VaultSnapshot {
    const existing = this.findPerson(id);
    if (!existing) throw new Error('联系人不存在，可能已被删除');
    const merged = validatePersonInput({
      name: existing.name,
      groupId: existing.groupId,
      groupIds: existing.groupIds,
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
    Object.assign(existing, {
      birthYear: merged.birthYear,
      birthMonth: merged.birthMonth,
      birthDay: merged.birthDay,
      birthTime: merged.birthTime,
      deathYear: merged.deathYear,
      deathMonth: merged.deathMonth,
      deathDay: merged.deathDay,
      deathTime: merged.deathTime,
      status: merged.status,
      occupation: merged.occupation,
      location: merged.location,
      bio: merged.bio,
      cared: merged.cared,
      careLabel: merged.careLabel,
      careIcon: merged.careIcon,
      updatedAt: nowIso()
    });
    this.syncLifeOccasions(id);
    return this.snapshot();
  }

  removePerson(id: string, deleteOccasions: boolean): VaultSnapshot {
    if (!this.findPerson(id)) throw new Error('联系人不存在，可能已被删除');
    const now = nowIso();
    const managed = this.data.occasions.filter((occasion) => occasion.lifeSource !== null && occasion.personId === id);
    for (const row of managed) this.deleteLifeOccasion(row.id, id);
    if (deleteOccasions) {
      const ids = new Set(this.data.occasions.filter((occasion) => occasion.personId === id || occasion.personIds.includes(id)).map((occasion) => occasion.id));
      for (const occasionId of ids) this.dismissDeliveries('occasion', occasionId, now);
      this.data.occasions = this.data.occasions.filter((occasion) => !ids.has(occasion.id));
    } else {
      for (const occasion of this.data.occasions) {
        if (!occasion.personIds.includes(id)) continue;
        const remaining = occasion.personIds.filter((personId) => personId !== id);
        occasion.personIds = remaining;
        if (occasion.personId === id) {
          occasion.personId = remaining[0] ?? null;
          occasion.updatedAt = now;
        }
      }
    }
    for (const occasion of this.data.occasions) {
      if (occasion.carePersonIds.includes(id)) {
        occasion.carePersonIds = occasion.carePersonIds.filter((personId) => personId !== id);
        occasion.updatedAt = now;
      }
    }
    for (const todo of this.data.todos) {
      if (todo.carePersonIds.includes(id)) {
        todo.carePersonIds = todo.carePersonIds.filter((personId) => personId !== id);
        todo.updatedAt = now;
      }
    }
    this.data.relationships = this.data.relationships.filter((relationship) => relationship.personAId !== id && relationship.personBId !== id);
    this.data.people = this.data.people.filter((person) => person.id !== id);
    return this.snapshot();
  }

  // ── 纪念 ────────────────────────────────────────────────────────────────

  private checkedOccasion(input: OccasionInput): ReturnType<typeof validateOccasionInput> {
    const value = validateOccasionInput(input);
    for (const personId of value.personIds ?? []) this.requirePerson(personId);
    return value;
  }

  private occasionFromValid(id: string, value: ReturnType<typeof validateOccasionInput>, createdAt: string): Occasion {
    const now = nowIso();
    return {
      id,
      title: value.title,
      kind: value.kind,
      personId: value.personId,
      personIds: value.personIds,
      carePersonIds: value.carePersonIds,
      careLabel: value.careLabel,
      careIcon: value.careIcon,
      virtuePath: value.virtuePath,
      virtueElement: value.virtueElement,
      virtueScene: value.virtueScene,
      calendar: value.calendar,
      recurrence: value.recurrence,
      year: value.year,
      month: value.month,
      day: value.day,
      lunarLeap: value.lunarLeap,
      leapPolicy: value.leapPolicy,
      reminderEnabled: value.reminderEnabled,
      reminderOffsetDays: value.reminderOffsetDays,
      reminderTime: value.reminderTime,
      reminderSound: value.reminderSound ?? null,
      time: value.time,
      lifeSource: value.lifeSource,
      note: value.note,
      createdAt,
      updatedAt: now
    };
  }

  createOccasion(input: OccasionInput): VaultSnapshot {
    const value = this.checkedOccasion(input);
    this.data.occasions.push(this.occasionFromValid(newId(), value, nowIso()));
    return this.snapshot();
  }

  updateOccasion(id: string, input: OccasionInput): VaultSnapshot {
    const existing = this.data.occasions.find((occasion) => occasion.id === id);
    if (!existing) throw new Error('纪念日不存在，可能已被删除');
    const value = this.checkedOccasion(input);
    const careLabel = input.careLabel !== undefined ? value.careLabel ?? null : existing.careLabel;
    const careIcon = input.careIcon !== undefined ? value.careIcon ?? null : existing.careIcon;
    const virtuePath = input.virtuePath !== undefined ? value.virtuePath ?? null : existing.virtuePath;
    const virtueElement = input.virtueElement !== undefined ? value.virtueElement ?? null : existing.virtueElement;
    const virtueScene = input.virtueScene !== undefined ? value.virtueScene ?? null : existing.virtueScene;
    Object.assign(existing, this.occasionFromValid(id, value, existing.createdAt), { careLabel, careIcon, virtuePath, virtueElement, virtueScene, createdAt: existing.createdAt });
    return this.snapshot();
  }

  removeOccasion(id: string): VaultSnapshot {
    this.data.occasions = this.data.occasions.filter((occasion) => occasion.id !== id);
    this.dismissDeliveries('occasion', id);
    return this.snapshot();
  }

  // ── 关系 ────────────────────────────────────────────────────────────────

  private checkedRelationship(input: RelationshipInput): RelationshipInput {
    const value = canonicalizeRelationship(validateRelationshipInput(input));
    this.requirePerson(value.personAId);
    this.requirePerson(value.personBId);
    return value;
  }

  createRelationship(input: RelationshipInput): VaultSnapshot {
    const value = this.checkedRelationship(input);
    const now = nowIso();
    this.data.relationships.push({ id: newId(), personAId: value.personAId, personBId: value.personBId, aCallsB: value.aCallsB, bCallsA: value.bCallsA, note: value.note, createdAt: now, updatedAt: now });
    return this.snapshot();
  }

  updateRelationship(id: string, input: RelationshipInput): VaultSnapshot {
    const existing = this.data.relationships.find((relationship) => relationship.id === id);
    if (!existing) throw new Error('这段关系已不存在，可能已被移除');
    const value = this.checkedRelationship(input);
    Object.assign(existing, { personAId: value.personAId, personBId: value.personBId, aCallsB: value.aCallsB, bCallsA: value.bCallsA, note: value.note, updatedAt: nowIso() });
    return this.snapshot();
  }

  removeRelationship(id: string): VaultSnapshot {
    this.data.relationships = this.data.relationships.filter((relationship) => relationship.id !== id);
    return this.snapshot();
  }

  // ── 待办 ────────────────────────────────────────────────────────────────

  createTodo(input: TodoInput): VaultSnapshot {
    const value = validateTodoInput(input);
    for (const personId of value.carePersonIds) this.requirePerson(personId);
    const now = nowIso();
    this.data.todos.push({
      id: newId(),
      title: value.title,
      note: value.note,
      startDate: value.startDate,
      endDate: value.endDate,
      allDay: value.allDay,
      startTime: value.startTime,
      endTime: value.endTime,
      completed: false,
      completedAt: null,
      reminderEnabled: value.reminderEnabled,
      reminderLeadMinutes: value.reminderLeadMinutes,
      cared: Boolean(value.cared),
      carePersonIds: value.carePersonIds,
      careLabel: value.careLabel,
      careIcon: value.careIcon,
      virtuePath: value.virtuePath,
      virtueElement: value.virtueElement,
      virtueScene: value.virtueScene,
      reminderAt: value.reminderAt,
      reminderSound: value.reminderSound,
      createdAt: now,
      updatedAt: now
    });
    return this.snapshot();
  }

  updateTodo(id: string, input: TodoInput): VaultSnapshot {
    const existing = this.data.todos.find((todo) => todo.id === id);
    if (!existing) throw new Error('待办不存在，可能已被删除');
    const value = validateTodoInput(input);
    for (const personId of value.carePersonIds) this.requirePerson(personId);
    const careLabel = input.careLabel !== undefined ? value.careLabel : existing.careLabel;
    const careIcon = input.careIcon !== undefined ? value.careIcon : existing.careIcon;
    const virtuePath = input.virtuePath !== undefined ? value.virtuePath ?? null : existing.virtuePath;
    const virtueElement = input.virtueElement !== undefined ? value.virtueElement ?? null : existing.virtueElement;
    const virtueScene = input.virtueScene !== undefined ? value.virtueScene ?? null : existing.virtueScene;
    Object.assign(existing, {
      title: value.title,
      note: value.note,
      startDate: value.startDate,
      endDate: value.endDate,
      allDay: value.allDay,
      startTime: value.startTime,
      endTime: value.endTime,
      reminderEnabled: value.reminderEnabled,
      reminderLeadMinutes: value.reminderLeadMinutes,
      reminderAt: value.reminderAt,
      reminderSound: value.reminderSound,
      cared: Boolean(value.cared),
      carePersonIds: value.carePersonIds,
      careLabel,
      careIcon,
      virtuePath,
      virtueElement,
      virtueScene,
      updatedAt: nowIso()
    });
    return this.snapshot();
  }

  toggleTodo(id: string, completed: boolean): VaultSnapshot {
    const todo = this.data.todos.find((item) => item.id === id);
    if (!todo) throw new Error('待办不存在，可能已被删除');
    const now = nowIso();
    todo.completed = completed;
    todo.completedAt = completed ? now : null;
    todo.updatedAt = now;
    if (completed) this.dismissDeliveries('todo', id, now);
    return this.snapshot();
  }

  removeTodo(id: string): VaultSnapshot {
    this.data.todos = this.data.todos.filter((todo) => todo.id !== id);
    this.dismissDeliveries('todo', id);
    return this.snapshot();
  }

  dismissReminder(key: string): VaultSnapshot {
    const delivery = this.data.reminderDeliveries.find((item) => item.key === key);
    if (delivery && delivery.dismissedAt === null) delivery.dismissedAt = nowIso();
    return this.snapshot();
  }

  // ── 日省 ────────────────────────────────────────────────────────────────

  private checkedDiaryDate(value: string): string {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('日记日期无效');
    if (!parseIsoParts(value)) throw new Error('日记日期无效');
    return value;
  }

  private diaryImageMeta(date: string): DiaryImage[] {
    return this.data.diaryImages
      .filter((image) => image.date === date)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((image) => ({ id: image.id, mime: image.mime, width: image.width, height: image.height, byteSize: image.byteSize, caption: image.caption, createdAt: image.createdAt }));
  }

  getDiary(date: string): DiaryEntry | null {
    const day = this.checkedDiaryDate(date);
    const entry = this.data.diaries.find((item) => item.date === day);
    if (!entry) return null;
    const images = this.diaryImageMeta(day);
    return {
      id: entry.date,
      date: entry.date,
      title: entry.title,
      html: entry.html,
      excerpt: diaryPlainText(entry.html).slice(0, 90),
      imageCount: images.length,
      images,
      updatedAt: entry.updatedAt
    };
  }

  saveDiary(input: DiarySaveInput): DiaryEntry | null {
    const date = this.checkedDiaryDate(input?.date);
    const title = cleanText(input?.title ?? '', '日记标题', 80);
    const html = sanitizeDiaryHtml(input?.html ?? '');
    const hasImage = /<img\s/.test(html);
    if (!title && !diaryPlainText(html) && !hasImage) {
      this.data.diaries = this.data.diaries.filter((item) => item.date !== date);
      this.data.diaryImages = this.data.diaryImages.filter((image) => image.date !== date);
      return null;
    }
    const now = nowIso();
    const existing = this.data.diaries.find((item) => item.date === date);
    if (existing) {
      existing.title = title;
      existing.html = html;
      existing.updatedAt = now;
    } else {
      this.data.diaries.push({ id: date, date, title, html, createdAt: now, updatedAt: now });
    }
    return this.getDiary(date);
  }

  addDiaryImage(input: DiaryImageInput): DiaryEntry {
    const date = this.checkedDiaryDate(input?.date);
    const check = (raw: unknown, limit: number, label: string): string => {
      if (typeof raw !== 'string' || !raw || raw.length > limit || !/^[A-Za-z0-9+/]+={0,2}$/.test(raw)) throw new Error(`${label}数据无效`);
      if (base64ByteLength(raw) <= 0) throw new Error(`${label}数据为空`);
      return raw;
    };
    const full = check(input?.data, 9_000_000, '图片');
    const thumb = check(input?.thumb, 600_000, '缩略图');
    if (base64ByteLength(full) > 5 * 1024 * 1024) throw new Error('单张图片不能超过 5 MB，请再压缩一些');
    const width = Number(input?.width);
    const height = Number(input?.height);
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > 20000 || height > 20000) throw new Error('图片尺寸无效');
    const caption = cleanText(input?.caption ?? '', '图片题注', 120);
    const now = nowIso();
    if (!this.data.diaries.some((item) => item.date === date)) {
      this.data.diaries.push({ id: date, date, title: '', html: '', createdAt: now, updatedAt: now });
    }
    this.data.diaryImages.push({ id: newId(), date, mime: 'image/webp', width, height, byteSize: base64ByteLength(full), caption, createdAt: now, data: full, thumb });
    const diary = this.data.diaries.find((item) => item.date === date)!;
    diary.updatedAt = now;
    return this.getDiary(date)!;
  }

  diaryImage(id: string, kind: 'full' | 'thumb'): string | null {
    if (!/^[a-f0-9-]{36}$/i.test(id)) return null;
    const image = this.data.diaryImages.find((item) => item.id === id);
    if (!image) return null;
    return `data:${image.mime};base64,${kind === 'thumb' ? image.thumb : image.data}`;
  }

  updateDiaryImageCaption(id: string, caption: string): VaultSnapshot {
    const value = cleanText(caption ?? '', '图片题注', 120);
    const image = this.data.diaryImages.find((item) => item.id === id);
    if (image) image.caption = value;
    return this.snapshot();
  }

  removeDiaryImage(id: string): DiaryEntry | null {
    const image = this.data.diaryImages.find((item) => item.id === id);
    if (!image) return null;
    const date = image.date;
    this.data.diaryImages = this.data.diaryImages.filter((item) => item.id !== id);
    const diary = this.data.diaries.find((item) => item.date === date);
    if (diary) {
      diary.html = diary.html.replace(new RegExp(`<img[^>]*src="diary-image:${id}"[^>]*>`, 'g'), '');
      diary.updatedAt = nowIso();
    }
    return this.getDiary(date);
  }

  removeDiary(date: string): VaultSnapshot {
    const day = this.checkedDiaryDate(date);
    this.data.diaries = this.data.diaries.filter((item) => item.date !== day);
    this.data.diaryImages = this.data.diaryImages.filter((image) => image.date !== day);
    return this.snapshot();
  }

  // ── 导入 / 合并 / 替换 ──────────────────────────────────────────────────

  private validateIncoming(data: BackupData): { validRelationships: Relationship[] } {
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
    ids(data.occasions, '纪念日');
    const relationshipIds = ids(data.relationships ?? [], '关系');
    ids(data.todos, '待办');
    const hasGroup = (id: string) => groupIds.has(id) || this.data.groups.some((group) => group.id === id);
    const hasPerson = (id: string) => personIds.has(id) || this.data.people.some((person) => person.id === id);
    for (const person of data.people) {
      const valid = validatePersonInput(person);
      for (const groupId of valid.groupIds) {
        if (!hasGroup(groupId)) throw new Error(`联系人「${person.name}」指向了不存在的分组`);
      }
    }
    const validRelationships: Relationship[] = [];
    for (const relationship of data.relationships ?? []) {
      const valid = canonicalizeRelationship(validateRelationshipInput(relationship));
      for (const linkedId of [valid.personAId, valid.personBId]) {
        if (!hasPerson(linkedId)) throw new Error('备份里有一段关系指向了不存在的联系人');
      }
      if (!relationshipIds.has(relationship.id)) throw new Error('备份里有无效的关系编号');
      validRelationships.push({ ...valid, id: relationship.id, createdAt: relationship.createdAt, updatedAt: relationship.updatedAt });
    }
    for (const occasion of data.occasions) {
      const valid = validateOccasionInput(occasion);
      for (const linkedId of valid.personIds ?? []) {
        if (!hasPerson(linkedId)) throw new Error(`纪念日「${occasion.title}」指向了不存在的联系人`);
      }
    }
    for (const todo of data.todos) {
      const valid = validateTodoInput(todo);
      for (const linkedId of valid.carePersonIds) {
        if (!hasPerson(linkedId)) throw new Error(`待办「${todo.title}」关联了不存在的联系人`);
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
      if (base64ByteLength(image.data) > 5 * 1024 * 1024) throw new Error('备份里的图片超过 5 MB');
      imageIds.add(image.id);
    }
    return { validRelationships };
  }

  /** 合并一份备份数据；replace=true 时先清空整册再导入（与桌面端 importBackup / replaceFromBackup 对应）。 */
  importBackup(data: BackupData, options: { replace?: boolean } = {}): BackupCounts {
    const { validRelationships } = this.validateIncoming(data);
    if (options.replace) {
      // 校验通过后原地清空整册（保持 this.data 引用不变），再导入。
      Object.assign(this.data, emptyBackupData());
    }
    const target: FullBackupData = this.data;
    const now = nowIso();
    const groups = target.groups;
    for (const group of data.groups) {
      const valid = validateGroupInput(group);
      const existing = groups.find((item) => item.id === group.id);
      if (existing) {
        existing.name = valid.name;
        existing.color = valid.color;
        existing.sortOrder = Number(group.sortOrder) || 0;
        existing.system = Boolean(group.system);
        existing.updatedAt = now;
      } else {
        groups.push({ id: group.id, name: valid.name, color: valid.color, sortOrder: Number(group.sortOrder) || 0, system: Boolean(group.system), createdAt: group.createdAt || now, updatedAt: now });
      }
    }
    for (const person of data.people) {
      const valid = validatePersonInput(person);
      const existing = target.people.find((item) => item.id === person.id);
      const fresh = this.nextPerson(person.id, valid, person.createdAt || now);
      if (existing) Object.assign(existing, fresh, { createdAt: existing.createdAt });
      else target.people.push(fresh);
    }
    for (const relationship of validRelationships) {
      const existing = target.relationships.find((item) => item.id === relationship.id);
      if (existing) {
        Object.assign(existing, { personAId: relationship.personAId, personBId: relationship.personBId, aCallsB: relationship.aCallsB, bCallsA: relationship.bCallsA, note: relationship.note, updatedAt: now });
      } else {
        target.relationships.push({ ...relationship, createdAt: relationship.createdAt || now, updatedAt: now });
      }
    }
    for (const occasion of data.occasions) {
      const valid = validateOccasionInput(occasion);
      const fresh = this.occasionFromValid(occasion.id, valid, occasion.createdAt || now);
      const existing = target.occasions.find((item) => item.id === occasion.id);
      if (existing) Object.assign(existing, fresh, { createdAt: existing.createdAt });
      else target.occasions.push(fresh);
    }
    for (const todo of data.todos) {
      const valid = validateTodoInput(todo);
      const existing = target.todos.find((item) => item.id === todo.id);
      const completed = Boolean(todo.completed);
      const fresh: Todo = {
        id: todo.id,
        title: valid.title,
        note: valid.note,
        startDate: valid.startDate,
        endDate: valid.endDate,
        allDay: valid.allDay,
        startTime: valid.startTime,
        endTime: valid.endTime,
        completed,
        completedAt: completed ? todo.completedAt || now : null,
        reminderEnabled: valid.reminderEnabled,
        reminderLeadMinutes: valid.reminderLeadMinutes,
        cared: Boolean(valid.cared),
        carePersonIds: valid.carePersonIds,
        careLabel: valid.careLabel,
        careIcon: valid.careIcon,
        virtuePath: valid.virtuePath,
        virtueElement: valid.virtueElement,
        virtueScene: valid.virtueScene,
        reminderAt: valid.reminderAt,
        reminderSound: valid.reminderSound,
        createdAt: todo.createdAt || now,
        updatedAt: now
      };
      if (existing) Object.assign(existing, fresh, { createdAt: existing.createdAt });
      else target.todos.push(fresh);
    }
    for (const entry of data.diaries ?? []) {
      const title = cleanText(entry.title ?? '', '日记标题', 80);
      const html = sanitizeDiaryHtml(entry.html ?? '');
      const existing = target.diaries.find((item) => item.date === entry.date);
      if (existing) {
        existing.title = title;
        existing.html = html;
        existing.updatedAt = entry.updatedAt || now;
      } else {
        target.diaries.push({ id: entry.date, date: entry.date, title, html, createdAt: entry.createdAt || now, updatedAt: entry.updatedAt || now });
      }
    }
    for (const item of data.diaryImages ?? []) {
      const fresh: DiaryImageBackup = {
        id: item.id,
        date: item.date,
        mime: 'image/webp',
        width: Number(item.width) || 1,
        height: Number(item.height) || 1,
        byteSize: base64ByteLength(item.data),
        caption: cleanText(item.caption ?? '', '图片题注', 120),
        createdAt: item.createdAt || now,
        data: item.data,
        thumb: item.thumb
      };
      const existing = target.diaryImages.find((image) => image.id === item.id);
      if (existing) Object.assign(existing, fresh);
      else target.diaryImages.push(fresh);
    }
    if (data.careLabel !== undefined && typeof data.careLabel === 'string') {
      const label = cleanText(data.careLabel, '名称', 12) || '特别关心';
      this.meta.careLabel = label;
      this.data.careLabel = label;
    }
    if (data.careIcon && CARE_ICON_IDS.includes(data.careIcon)) {
      this.meta.careIcon = data.careIcon;
      this.data.careIcon = data.careIcon;
    }
    for (const delivery of data.reminderDeliveries ?? []) {
      if (!delivery || typeof delivery.key !== 'string' || typeof delivery.title !== 'string' || typeof delivery.body !== 'string') continue;
      if (delivery.status !== 'delivered' && delivery.status !== 'missed') continue;
      const existing = target.reminderDeliveries.find((item) => item.key === delivery.key);
      if (existing) {
        existing.dismissedAt = delivery.dismissedAt ?? null;
        existing.deliveredAt = delivery.deliveredAt;
        existing.status = delivery.status;
      } else {
        target.reminderDeliveries.push({ ...delivery, dismissedAt: delivery.dismissedAt ?? null });
      }
    }
    this.ensureRootGroup();
    // 人物生卒与自动纪念对齐（与桌面端 importBackup 一致）。
    const syncIds = new Set<string>(data.people.map((person) => person.id));
    for (const occasion of data.occasions) {
      if ((occasion.lifeSource === 'birth' || occasion.lifeSource === 'death') && typeof occasion.personId === 'string' && occasion.personId) syncIds.add(occasion.personId);
    }
    for (const personId of syncIds) this.syncLifeOccasions(personId);
    return this.counts();
  }

  replaceFromBackup(data: BackupData): BackupCounts {
    return this.importBackup(data, { replace: true });
  }

  previewBackupAgainstVault(data: BackupData): { counts: BackupCounts; newCounts: BackupCounts; duplicateTotal: number } {
    const hasGroup = (id: string) => this.data.groups.some((group) => group.id === id);
    const hasPerson = (id: string) => this.data.people.some((person) => person.id === id);
    const hasOccasion = (id: string) => this.data.occasions.some((occasion) => occasion.id === id);
    const hasRelationship = (id: string) => this.data.relationships.some((relationship) => relationship.id === id);
    const hasTodo = (id: string) => this.data.todos.some((todo) => todo.id === id);
    const newCounts: BackupCounts = {
      groups: data.groups.filter((g) => !hasGroup(g.id)).length,
      people: data.people.filter((p) => !hasPerson(p.id)).length,
      occasions: data.occasions.filter((o) => !hasOccasion(o.id)).length,
      relationships: (data.relationships ?? []).filter((r) => !hasRelationship(r.id)).length,
      todos: data.todos.filter((t) => !hasTodo(t.id)).length,
      reminderDeliveries: Math.max(0, (data.reminderDeliveries?.length ?? 0) - this.data.reminderDeliveries.length),
      diaries: (data.diaries ?? []).filter((entry) => !this.data.diaries.some((item) => item.date === entry.date)).length,
      diaryImages: (data.diaryImages ?? []).filter((entry) => !this.data.diaryImages.some((image) => image.id === entry.id)).length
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
      duplicateTotal: Math.max(0, data.groups.length + data.people.length + data.occasions.length + (data.relationships?.length ?? 0) + data.todos.length - (newCounts.groups + newCounts.people + newCounts.occasions + newCounts.relationships + newCounts.todos))
    };
  }

  // ── 花名册 ──────────────────────────────────────────────────────────────

  previewRoster(parsed: ParsedRoster): {
    rows: { row: number; name: string; group: string; birthday: string; calendar: string; action: 'new' | 'duplicate' | 'invalid'; message: string }[];
    summary: { total: number; new: number; duplicate: number; invalid: number };
  } {
    const groups = new Map(this.data.groups.map((group) => [group.name.toLowerCase(), group]));
    const people = this.data.people;
    const occasions = this.data.occasions;
    const rows: { row: number; name: string; group: string; birthday: string; calendar: string; action: 'new' | 'duplicate' | 'invalid'; message: string }[] = [];
    const incoming = new Set<string>();
    for (const invalid of parsed.invalid) {
      rows.push({ row: invalid.line, name: invalid.name || '（空）', group: '', birthday: '', calendar: '', action: 'invalid', message: invalid.message });
    }
    for (const row of parsed.valid) {
      const group = groups.get(row.group.toLowerCase());
      const duplicatePerson = people.find((person) => person.name === row.name && group && person.groupId === group.id);
      const duplicateOccasion = duplicatePerson && occasions.some((occasion) => occasion.personId === duplicatePerson.id && occasion.kind === row.kind && occasion.calendar === row.calendar && occasion.month === row.month && occasion.day === row.day && (occasion.lunarLeap === row.lunarLeap || row.calendar !== 'lunar'));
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
      summary: { total: rows.length, new: rows.filter((row) => row.action === 'new').length, duplicate: rows.filter((row) => row.action === 'duplicate').length, invalid: rows.filter((row) => row.action === 'invalid').length }
    };
  }

  importRoster(parsed: ParsedRoster): RosterImportResult {
    const preview = this.previewRoster(parsed);
    const invalidLines = new Set(parsed.invalid.map((row) => row.line));
    const duplicateLines = new Set(preview.rows.filter((row) => row.action === 'duplicate').map((row) => row.row));
    const result: RosterImportResult = { addedGroups: 0, addedPeople: 0, addedOccasions: 0, skipped: 0 };
    const now = nowIso();
    const usedColors = this.data.groups.map((group) => group.color.toLowerCase());
    let paletteIndex = 0;
    const findOrCreateGroup = (name: string): string => {
      if (name === '未分组') return UNGROUPED_ID;
      const existing = this.data.groups.find((group) => group.name.toLowerCase() === name.toLowerCase());
      if (existing) return existing.id;
      let color = GROUP_COLORS[paletteIndex % GROUP_COLORS.length].value;
      for (let i = 0; i < GROUP_COLORS.length; i += 1) {
        const candidate = GROUP_COLORS[(paletteIndex + i) % GROUP_COLORS.length].value;
        if (!usedColors.includes(candidate.toLowerCase())) {
          color = candidate;
          paletteIndex = (paletteIndex + i + 1) % GROUP_COLORS.length;
          break;
        }
      }
      usedColors.push(color.toLowerCase());
      const sort = this.data.groups.reduce((max, group) => Math.max(max, group.sortOrder), 0) + 1;
      const id = newId();
      this.data.groups.push({ id, name, color, sortOrder: sort, system: false, createdAt: now, updatedAt: now });
      result.addedGroups += 1;
      return id;
    };
    for (const row of parsed.valid) {
      if (invalidLines.has(row.line) || duplicateLines.has(row.line)) {
        result.skipped += 1;
        continue;
      }
      const groupId = findOrCreateGroup(row.group);
      let person = this.data.people.find((item) => item.name === row.name && item.groupId === groupId);
      if (!person) {
        const blank = validatePersonInput({ name: row.name, groupId, groupIds: [groupId], note: '' });
        person = this.nextPerson(newId(), blank);
        this.data.people.push(person);
        result.addedPeople += 1;
      }
      const { occasion } = rosterImportInputs(row, groupId, person.id);
      const value = validateOccasionInput(occasion);
      this.data.occasions.push({
        id: newId(),
        title: value.title,
        kind: value.kind,
        personId: value.personId,
        personIds: value.personIds,
        carePersonIds: value.carePersonIds,
        careLabel: value.careLabel,
        careIcon: value.careIcon,
        virtuePath: value.virtuePath,
        virtueElement: value.virtueElement,
        virtueScene: value.virtueScene,
        calendar: value.calendar,
        recurrence: value.recurrence,
        year: value.year,
        month: value.month,
        day: value.day,
        lunarLeap: value.lunarLeap,
        leapPolicy: value.leapPolicy,
        reminderEnabled: value.reminderEnabled,
        reminderOffsetDays: value.reminderOffsetDays,
        reminderTime: value.reminderTime,
        reminderSound: value.reminderSound ?? null,
        time: value.time ?? null,
        lifeSource: value.lifeSource ?? null,
        note: value.note,
        createdAt: now,
        updatedAt: now
      });
      result.addedOccasions += 1;
    }
    return result;
  }

  templateCsv(): string {
    return rosterTemplateCsv().replace('\uFEFF', '');
  }
}

export function parseBackupText(text: string): BackupEnvelope['data'] extends never ? never : { data: BackupData; exportedAt: string; formatVersion: number; appVersion: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('这不是有效的 JSON 备份文件');
  }
  const envelope = parsed as Partial<BackupEnvelope>;
  if (envelope?.format !== 'suishijian-backup' || ![1, 2, 3].includes(envelope.formatVersion as number) || !envelope.data) {
    throw new Error('无法识别这个备份文件：格式或版本不符');
  }
  return { data: normalizeLoaded(envelope.data), exportedAt: envelope.exportedAt || new Date().toISOString(), formatVersion: envelope.formatVersion as number, appVersion: envelope.appVersion || '' };
}

export function parseRosterText(text: string): ParsedRoster {
  return parseRosterCsv(text);
}

export type { DiaryBackupEntry };
