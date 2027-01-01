import { useEffect, useId, useState, type CSSProperties } from 'react';
import {
  ArrowLeft,
  Bell,
  Bookmark,
  Briefcase,
  CalendarHeart,
  Check,
  Feather,
  Flower2,
  GripVertical,
  Heart,
  Lamp,
  MapPin,
  Moon,
  Network,
  Pencil,
  Plus,
  PlusCircle,
  Star,
  Trash2,
  UserRound,
  UsersRound
} from 'lucide-react';
import { CARE_ICON_IDS, GROUP_COLORS, type CareIconId, type Group, type Occasion, type Person, type Relationship, type Todo, type VaultSnapshot } from '../../shared/types';
import { VOICE, fillCopy } from '../themeCulture';
import { formatLifeYear, lifeAgeText, lifeDatesText } from '../../shared/personLife';
import { cx, errorMessage, Modal, useUi } from '../ui';
import OccasionEditor from './OccasionEditor';
import TodoEditor from './TodoEditor';
import RelationshipEditor from './RelationshipEditor';
import FriendshipScene from './FriendshipScene';
import { CareGlyph } from './CareGlyph';
import { CareStyleFields, initialCareStyle, careStylePatch, type CareStyleValue } from './CareStyleFields';
import { careFallback, personCareMark } from '../../shared/care';

interface GroupDraft {
  id?: string;
  name: string;
  color: string;
}

function Palette({ value, onChange }: { value: string; onChange(color: string): void }) {
  return (
    <div className="color-palette" role="radiogroup" aria-label="分组颜色">
      {GROUP_COLORS.map((color) => (
        <button
          key={color.value}
          type="button"
          className={cx('color-swatch', value === color.value && 'active')}
          style={{ backgroundColor: color.value }}
          onClick={() => onChange(color.value)}
          title={color.name}
          aria-label={color.name}
          aria-checked={value === color.value}
          role="radio"
        >
          {value === color.value && <Check size={14} strokeWidth={2.4} />}
        </button>
      ))}
    </div>
  );
}

type LifePrefix = '出生' | '离世';

interface LifeSideDraft {
  /** date：完整的公历日期；year：旧式仅记年，或原生日期控件无法表示的年份。 */
  mode: 'date' | 'year';
  /** 日期模式下的 YYYY-MM-DD；未选完整日期时为空串。 */
  date: string;
  /** 年份模式下的年份文本；日期模式下若从仅年记录来补全，则留着原年份作提示。 */
  year: string;
  /** 可选的 HH:mm；纯仅记年且没有保留月日时始终为空。 */
  time: string;
  /** 公元前等日期控件无法表示、但月日已经存在时，原样保留原月日，避免保存时丢失。 */
  keep: { month: number; day: number } | null;
}

interface LifeValue {
  year: number | null;
  month: number | null;
  day: number | null;
  time: string | null;
}

const LIFE_YEAR_MIN = -5000;
const LIFE_YEAR_MAX = 9999;
const LIFE_TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function isLeapLifeYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function daysInLifeMonth(year: number, month: number): number {
  if (month === 2) return isLeapLifeYear(year) ? 29 : 28;
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

function isValidLifeDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (month < 1 || month > 12 || day < 1) return false;
  return day <= daysInLifeMonth(year, month);
}

function formatLifeInputDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseLifeDateInput(value: string): { year: number; month: number; day: number } | null {
  const matched = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!matched) return null;
  const year = Number(matched[1]);
  const month = Number(matched[2]);
  const day = Number(matched[3]);
  if (year < 1 || year > LIFE_YEAR_MAX || !isValidLifeDate(year, month, day)) return null;
  return { year, month, day };
}

function initialLifeDraft(
  year: number | null | undefined,
  month: number | null | undefined,
  day: number | null | undefined,
  time: string | null | undefined
): LifeSideDraft {
  const timeValue = typeof time === 'string' && LIFE_TIME_RE.test(time) ? time : '';
  if (typeof year !== 'number' || !Number.isFinite(year)) {
    return { mode: 'date', date: '', year: '', time: '', keep: null };
  }
  if (typeof month === 'number' && typeof day === 'number' && isValidLifeDate(year, month, day)) {
    if (year >= 1 && year <= LIFE_YEAR_MAX) {
      return { mode: 'date', date: formatLifeInputDate(year, month, day), year: '', time: timeValue, keep: null };
    }
    // 公元前等无法用原生 date 控件表示、但已有完整月日：留在年模式，原样保留月日与时刻。
    return { mode: 'year', date: '', year: String(year), time: timeValue, keep: { month, day } };
  }
  return { mode: 'year', date: '', year: String(year), time: '', keep: null };
}

/** 把输入里的年份文本转成给人看的写法：负数写作「前 551 年」，其余原样显示。 */
function draftYearText(raw: string): string {
  const value = raw.trim();
  if (!value) return '';
  const year = Number(value);
  return Number.isInteger(year) && year < 0 ? formatLifeYear(year) : value;
}

function parseLifeYear(raw: string, label: string): number | null {
  const value = raw.trim();
  if (!value) return null;
  const year = Number(value);
  if (!Number.isInteger(year) || year === 0 || year < LIFE_YEAR_MIN || year > LIFE_YEAR_MAX) {
    throw new Error(`${label}请填 ${LIFE_YEAR_MIN} 至 ${LIFE_YEAR_MAX} 之间的整数（公元前写负数，不能填 0）`);
  }
  return year;
}

function buildLifeValue(draft: LifeSideDraft, prefix: LifePrefix): LifeValue {
  const yearLabel = `${prefix}年份`;
  const dateLabel = `${prefix}日期`;
  const timeLabel = `${prefix}时刻`;
  const time = draft.time.trim();
  if (draft.mode === 'year') {
    const year = parseLifeYear(draft.year, yearLabel);
    if (draft.keep) {
      if (year === null) return { year: null, month: null, day: null, time: null };
      if (time && !LIFE_TIME_RE.test(time)) throw new Error(`${timeLabel}格式应为 HH:mm（例如 08:30）。`);
      return { year, month: draft.keep.month, day: draft.keep.day, time: time || null };
    }
    if (time) throw new Error(`请先补全${dateLabel}的月日，再填写${timeLabel}。`);
    return { year, month: null, day: null, time: null };
  }
  const date = parseLifeDateInput(draft.date);
  if (!date) {
    if (draft.date.trim()) throw new Error(`${dateLabel}不是有效的公历日期，请重新选择。`);
    if (draft.year.trim()) {
      throw new Error(`请选择完整的${dateLabel}，或点“仅记年”保留原年份后再保存。`);
    }
    if (time) throw new Error(`请先填写完整的${dateLabel}，再填写${timeLabel}。`);
    return { year: null, month: null, day: null, time: null };
  }
  if (time && !LIFE_TIME_RE.test(time)) throw new Error(`${timeLabel}格式应为 HH:mm（例如 08:30）。`);
  return { year: date.year, month: date.month, day: date.day, time: time || null };
}

/** 先比完整的年；同年时，只有两边都有月日才继续比月日，不猜测缺失的部分。 */
function isDeathBeforeBirth(birth: LifeValue, death: LifeValue): boolean {
  if (birth.year === null || death.year === null) return false;
  if (death.year !== birth.year) return death.year < birth.year;
  if (birth.month === null || birth.day === null || death.month === null || death.day === null) return false;
  if (death.month !== birth.month) return death.month < birth.month;
  return death.day < birth.day;
}

/** 同一天离世时，两侧都填了时刻才比较时刻；缺时刻就不猜测。 */
function isDeathTimeBeforeBirth(birth: LifeValue, death: LifeValue): boolean {
  if (
    birth.year === null || birth.month === null || birth.day === null ||
    death.year !== birth.year || death.month !== birth.month || death.day !== birth.day
  ) return false;
  return Boolean(birth.time && death.time && death.time < birth.time);
}

function LifeDateFields({
  prefix,
  idBase,
  draft,
  onChange,
  onErrorClear
}: {
  prefix: LifePrefix;
  idBase: string;
  draft: LifeSideDraft;
  onChange(next: LifeSideDraft): void;
  onErrorClear(): void;
}) {
  const dateLabel = `${prefix}日期`;
  const timeLabel = `${prefix}时刻`;
  const occasionLabel = prefix === '出生' ? '生日' : '忌日';
  const yearDisplay = draftYearText(draft.year);
  const switchToYear = () => {
    const parsed = parseLifeDateInput(draft.date);
    onChange({
      mode: 'year',
      date: '',
      year: parsed ? String(parsed.year) : draft.year,
      time: '',
      keep: null
    });
    onErrorClear();
  };
  const switchToDate = () => {
    // 保留 year 文本，切到日期模式时用来提示“原记年份”；若保存前没选完整日期会被校验拦住。
    onChange({ ...draft, mode: 'date', date: '', time: '', keep: null });
    onErrorClear();
  };
  const keepOnlyYear = () => {
    onChange({ ...draft, time: '', keep: null });
    onErrorClear();
  };

  if (draft.mode === 'year') {
    return (
      <div className="field life-date-field life-year-field">
        <div className="field-label-row">
          <label htmlFor={`${idBase}-year`}>仅记{prefix}年</label>
          <span className="optional" aria-hidden="true">{draft.keep ? '保留月日' : '选填'}</span>
        </div>
        <input
          id={`${idBase}-year`}
          type="number"
          inputMode="numeric"
          min={LIFE_YEAR_MIN}
          max={LIFE_YEAR_MAX}
          step={1}
          placeholder="如 1996"
          value={draft.year}
          onChange={(event) => {
            const value = event.target.value;
            onChange({
              ...draft,
              year: value,
              time: value.trim() ? draft.time : '',
              keep: value.trim() ? draft.keep : null
            });
            onErrorClear();
          }}
        />
        {draft.keep ? (
          <>
            <p className="field-hint life-preserved-note">
              年份超出日期控件范围（如公元前），月日先为你保留：现记 {yearDisplay || '未填'} 年 {draft.keep.month} 月 {draft.keep.day} 日{draft.time ? ` ${draft.time}` : ''}。可在此修改年份，月日不会丢。
            </p>
            <div className="field life-time-field">
              <div className="field-label-row">
                <label htmlFor={`${idBase}-time`}>{timeLabel}</label>
                <span className="optional" aria-hidden="true">可选</span>
              </div>
              <input
                id={`${idBase}-time`}
                type="time"
                value={draft.time}
                onChange={(event) => { onChange({ ...draft, time: event.target.value }); onErrorClear(); }}
              />
            </div>
            <button
              type="button"
              className="text-btn life-mode-toggle"
              aria-label={`${dateLabel}仅保留年份`}
              onClick={keepOnlyYear}
            >
              仅保留年份
            </button>
          </>
        ) : draft.year.trim() ? (
          <>
            <p className="field-hint life-legacy-note">现仅记年：{yearDisplay}（补全月日后将自动同步到月历）</p>
            <button
              type="button"
              className="text-btn life-mode-toggle"
              aria-label={`${dateLabel}：补全月日`}
              onClick={switchToDate}
            >
              补全月日
            </button>
          </>
        ) : (
          <p className="field-hint life-legacy-note">尚未填写年份。仅记年不会生成月历里的{occasionLabel}，补全月日后才会出现。</p>
        )}
      </div>
    );
  }

  return (
    <div className="field life-date-field">
      <div className="field-label-row">
        <label htmlFor={`${idBase}-date`}>{dateLabel}</label>
        <span className="optional" aria-hidden="true">选填</span>
      </div>
      <input
        id={`${idBase}-date`}
        type="date"
        min="0001-01-01"
        max="9999-12-31"
        value={draft.date}
        onChange={(event) => {
          const value = event.target.value;
          // 清空已有完整日期时，时刻一并清掉，避免留下没有日期的时刻。
          onChange({ ...draft, date: value, time: value ? draft.time : '' });
          onErrorClear();
        }}
      />
      <div className="field life-time-field">
        <div className="field-label-row">
          <label htmlFor={`${idBase}-time`}>{timeLabel}</label>
          <span className="optional" aria-hidden="true">可选</span>
        </div>
        <input
          id={`${idBase}-time`}
          type="time"
          value={draft.time}
          onChange={(event) => { onChange({ ...draft, time: event.target.value }); onErrorClear(); }}
        />
      </div>
      {draft.year.trim() !== '' && !draft.date && (
        <p className="field-hint life-legacy-note">
          原记年份：{yearDisplay}。请选择完整的年、月、日补全；若暂不补全，可点“仅记年”保留该年份。
        </p>
      )}
      <button
        type="button"
        className="text-btn life-mode-toggle"
        aria-label={`${dateLabel}改为仅记年`}
        onClick={switchToYear}
      >
        仅记年
      </button>
    </div>
  );
}

function PersonEditor({
  person,
  defaultGroupId,
  onClose
}: {
  person?: Person;
  defaultGroupId: string;
  onClose(): void;
}) {
  const ui = useUi();
  const { snapshot, busy } = ui;
  const theme = ui.bootstrap.settings.theme;
  const voice = VOICE[theme].people;
  const optional = '可留空';
  const fieldId = useId();
  const [name, setName] = useState(person?.name ?? '');
  const [groupIds, setGroupIds] = useState<string[]>(person?.groupIds?.length ? person.groupIds : [person?.groupId ?? defaultGroupId]);
  const [primaryGroupId, setPrimaryGroupId] = useState(person?.groupId ?? defaultGroupId);
  const [birthLife, setBirthLife] = useState<LifeSideDraft>(() =>
    initialLifeDraft(person?.birthYear, person?.birthMonth, person?.birthDay, person?.birthTime)
  );
  const [deathLife, setDeathLife] = useState<LifeSideDraft>(() =>
    initialLifeDraft(person?.deathYear, person?.deathMonth, person?.deathDay, person?.deathTime)
  );
  const [note, setNote] = useState(person?.note ?? '');
  const [status, setStatus] = useState(person?.status ?? '');
  const [occupation, setOccupation] = useState(person?.occupation ?? '');
  const [location, setLocation] = useState(person?.location ?? '');
  const [bio, setBio] = useState(person?.bio ?? '');
  const [careStyle, setCareStyle] = useState<CareStyleValue>(() => initialCareStyle(person));
  const [error, setError] = useState('');

  const save = async () => {
    if (busy) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError('请先写下这位朋友的名字或称呼。');
      return;
    }
    if (trimmed.length > 60) {
      setError('称呼请勿超过 60 字。');
      return;
    }
    if (!groupIds.length) {
      setError('请至少归入一个分组，之后再保存。');
      return;
    }
    try {
      const birth = buildLifeValue(birthLife, '出生');
      const death = buildLifeValue(deathLife, '离世');
      if (isDeathBeforeBirth(birth, death)) throw new Error('离世日期不能早于出生日期，请检查后再保存。');
      if (isDeathTimeBeforeBirth(birth, death)) throw new Error('同一天离世时，离世时刻不能早于出生时刻。');
      const groupId = groupIds.includes(primaryGroupId) ? primaryGroupId : groupIds[0];
      const input = {
        name: trimmed,
        groupId,
        groupIds,
        birthYear: birth.year,
        birthMonth: birth.month,
        birthDay: birth.day,
        birthTime: birth.time,
        deathYear: death.year,
        deathMonth: death.month,
        deathDay: death.day,
        deathTime: death.time,
        note: note.trim(),
        status: status.trim(),
        occupation: occupation.trim(),
        location: location.trim(),
        bio: bio.trim(),
        cared: person?.cared ?? false,
        ...careStylePatch(careStyle)
      };
      const saved = await ui.commitSnapshot(
        person ? window.suishi.person.update(person.id, input) : window.suishi.person.create(input),
        person ? '人物小传已修订' : '已请入人物册'
      );
      if (saved) onClose();
    } catch (error) {
      setError(errorMessage(error));
    }
  };

  const toggleGroup = (id: string) => {
    setError('');
    if (groupIds.includes(id)) {
      const rest = groupIds.filter((item) => item !== id);
      setGroupIds(rest);
      if (primaryGroupId === id) setPrimaryGroupId(rest[0] ?? '');
    } else {
      setGroupIds([...groupIds, id]);
      if (!primaryGroupId) setPrimaryGroupId(id);
    }
  };
  const groupsInOrder = snapshot.groups.filter((item) => groupIds.includes(item.id));
  return (
    <Modal
      title={person ? voice.editPersonTitle : voice.addPersonTitle}
      eyebrow={voice.addPersonEyebrow}
      onClose={onClose}
      size="sm"
      footer={
        <div className="footer-actions footer-right">
          <button className="btn btn-ghost" onClick={onClose} disabled={busy}>{voice.skipPerson}</button>
          <button className="btn btn-primary" onClick={() => void save()} disabled={busy}>
            {busy ? voice.saving : person ? voice.saveEditPerson : voice.savePerson}
          </button>
        </div>
      }
    >
      <div className="form-body">
        <div className="field">
          <label htmlFor={`${fieldId}-name`}>{voice.nameLabel}</label>
          <input
            id={`${fieldId}-name`}
            data-autofocus
            type="text"
            maxLength={60}
            placeholder={voice.namePlaceholder}
            value={name}
            onChange={(event) => { setName(event.target.value); setError(''); }}
          />
        </div>
        <div className="field">
          <label id={`${fieldId}-groups`}>可归入哪些分组 <span className="optional">可多选</span></label>
          <div className="group-checks" role="group" aria-labelledby={`${fieldId}-groups`}>
            {snapshot.groups.map((item) => {
              const on = groupIds.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  className={cx('group-check', on && 'is-active')}
                  aria-pressed={on}
                  onClick={() => toggleGroup(item.id)}
                >
                  <span className="group-color-preview" style={{ backgroundColor: item.color }} />
                  {item.name}
                  {on && <Check size={12} />}
                </button>
              );
            })}
          </div>
          <div className="person-group-field primary-group-field">
            <label htmlFor={`${fieldId}-primary`}>主要分组</label>
            <select id={`${fieldId}-primary`} value={primaryGroupId} onChange={(event) => setPrimaryGroupId(event.target.value)} disabled={!groupsInOrder.length}>
              {groupsInOrder.length ? groupsInOrder.map((item) => <option key={item.id} value={item.id}>{item.name}</option>) : <option value="">尚未选择分组</option>}
            </select>
          </div>
          <p className="field-hint">可以同时属于多个分组；主要分组决定名册中的颜色与归属，其余分组会一并显示在人物页。</p>
        </div>
        <div className="field life-field">
          <div className="field-label-row">
            <span>生卒日期与时刻 <span className="optional">{optional}</span></span>
          </div>
          <p className="field-hint">选填，用于月历里的生日与忌日；时刻可选，将一同显示在当日。</p>
          <div className="form-row two life-dates-grid">
            <LifeDateFields
              prefix="出生"
              idBase={`${fieldId}-birth`}
              draft={birthLife}
              onChange={setBirthLife}
              onErrorClear={() => setError('')}
            />
            <LifeDateFields
              prefix="离世"
              idBase={`${fieldId}-death`}
              draft={deathLife}
              onChange={setDeathLife}
              onErrorClear={() => setError('')}
            />
          </div>
          <p className="field-hint">填写公历日期后，生日与忌日会自动出现在月历，并随这里的修改同步。只记年份而暂不补月日时不会生成月历纪念；公元前等年份请用“仅记年”，负数如孔子公元前 551 年填 -551。</p>
        </div>
        <div className="field">
          <label htmlFor={`${fieldId}-status`}>{voice.statusLabel} <span className="optional">{optional}</span></label>
          <input id={`${fieldId}-status`} type="text" maxLength={80} placeholder={voice.statusPlaceholder} value={status} onChange={(event) => setStatus(event.target.value)} />
        </div>
        <div className="field-row person-profile-row">
          <div className="field">
            <label htmlFor={`${fieldId}-occupation`}>{voice.occupationLabel}</label>
            <input id={`${fieldId}-occupation`} type="text" maxLength={60} placeholder={voice.occupationPlaceholder} value={occupation} onChange={(event) => setOccupation(event.target.value)} />
          </div>
          <div className="field">
            <label htmlFor={`${fieldId}-location`}>{voice.locationLabel}</label>
            <input id={`${fieldId}-location`} type="text" maxLength={60} placeholder={voice.locationPlaceholder} value={location} onChange={(event) => setLocation(event.target.value)} />
          </div>
        </div>
        <div className="field">
          <label htmlFor={`${fieldId}-bio`}>{voice.bioLabel} <span className="optional">{optional}</span></label>
          <textarea id={`${fieldId}-bio`} rows={2} maxLength={1000} placeholder={voice.bioPlaceholder} value={bio} onChange={(event) => setBio(event.target.value)} />
        </div>
        <div className="field">
          <label htmlFor={`${fieldId}-note`}>{voice.shortBioLabel} <span className="optional">{optional}</span></label>
          <textarea
            id={`${fieldId}-note`}
            rows={3}
            maxLength={2000}
            placeholder={voice.shortBioPlaceholder}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </div>
        <div className="field">
          <div className="field-label-row"><span>特别关心的名称与图标 <span className="optional">仅此人，可留空沿用默认</span></span></div>
          <CareStyleFields
            value={careStyle}
            onChange={(next) => { setCareStyle(next); setError(''); }}
            defaultLabel={snapshot.meta.careLabel}
            defaultIcon={snapshot.meta.careIcon}
            hint="在人物卡片点亮特别关心后生效；此处只改这一位，不改变全册默认。"
          />
        </div>
        {error && <div className="form-error" role="alert">{error}</div>}
      </div>
    </Modal>
  );
}

export default function PeopleDialog({ onClose }: { onClose(): void }) {
  const ui = useUi();
  const { snapshot, busy } = ui;
  const [selectedGroup, setSelectedGroup] = useState('all');
  const [draggingGroupId, setDraggingGroupId] = useState<string | null>(null);
  const [dragOverGroupId, setDragOverGroupId] = useState<string | null>(null);
  const [groupDraft, setGroupDraft] = useState<GroupDraft | null>(null);
  const [groupError, setGroupError] = useState('');
  const [personEditor, setPersonEditor] = useState<{ person?: Person } | null>(null);
  const [deletingPerson, setDeletingPerson] = useState<Person | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [careLabelDraft, setCareLabelDraft] = useState(snapshot.meta.careLabel);
  const [careIconDraft, setCareIconDraft] = useState<CareIconId>(snapshot.meta.careIcon);
  const [occasionEditor, setOccasionEditor] = useState<{ person?: Person; occasion?: Occasion } | null>(null);
  const [todoEditor, setTodoEditor] = useState<{ todo?: Todo; person?: Person } | null>(null);
  const [relationshipEditor, setRelationshipEditor] = useState<{ relationship?: Relationship; personId?: string } | null>(null);
  const groupId = useId();

  useEffect(() => {
    if (selectedGroup !== 'all' && selectedGroup !== 'care' && !snapshot.groups.some((group) => group.id === selectedGroup)) {
      setSelectedGroup('all');
    }
  }, [selectedGroup, snapshot.groups]);

  const isCare = selectedGroup === 'care';
  const selectedExists = isCare || selectedGroup === 'all' || snapshot.groups.some((group) => group.id === selectedGroup);
  const currentGroup = selectedGroup === 'all' || isCare ? selectedGroup : selectedExists ? selectedGroup : 'all';
  const visiblePeople =
    isCare
      ? snapshot.people.filter((person) => person.cared)
      : currentGroup === 'all'
      ? snapshot.people
      // 汇总与分组计数一律按“主要分组”；其他归属只作为人物小传里的附记。
      : snapshot.people.filter((person) => person.groupId === currentGroup);
  const currentGroupObject = snapshot.groups.find((group) => group.id === currentGroup);
  const theme = ui.bootstrap.settings.theme;
  const voice = VOICE[theme].people;
  const careDefault = careFallback(snapshot.meta);
  const groupLabel = isCare ? snapshot.meta.careLabel : currentGroup === 'all' ? voice.allPeople : currentGroupObject?.name ?? voice.groupsCol;
  const currentGroupColor = isCare ? '#a5503f' : currentGroupObject?.color ?? '#9a8870';

  const saveCare = async () => {
    if (busy) return;
    const label = careLabelDraft.trim() || voice.careNameDefault;
    const saved = await ui.commitSnapshot(window.suishi.care.update({ label, icon: careIconDraft }), '这份牵挂的名号已改');
    if (saved) setCareLabelDraft(label);
  };

  const toggleCared = async (person: Person) => {
    if (busy) return;
    const mark = personCareMark(person, careDefault);
    await ui.commitSnapshot(
      window.suishi.person.updateProfile(person.id, { cared: !person.cared }),
      person.cared ? `${person.name} 已不在${mark.label}里` : `${person.name} 已收进${mark.label}`
    );
  };

  const saveGroup = async () => {
    if (!groupDraft || busy) return;
    const name = groupDraft.name.trim();
    if (!name) {
      setGroupError('请给这个分组取一个名字。');
      return;
    }
    if (name.length > 30) {
      setGroupError('分组名请勿超过 30 字。');
      return;
    }
    if (name === '全部' || name === '全部人物' || name === voice.allPeople || name === '所有同行者') {
      setGroupError('“全部人物”是保留的视图名，请换一个名字。');
      return;
    }
    const saved = await ui.commitSnapshot(
      groupDraft.id
        ? window.suishi.group.update(groupDraft.id, { name, color: groupDraft.color })
        : window.suishi.group.create({ name, color: groupDraft.color }),
      groupDraft.id ? '分组已修订' : '新分组已添入'
    );
    if (saved) {
      setGroupDraft(null);
      setGroupError('');
    } else {
      setGroupError('分组未能保存，请检查名字是否与已有分组重复。');
    }
  };

  const removeGroup = async (group: Group) => {
    if (group.system || busy) return;
    const count = snapshot.people.filter((person) => person.groupId === group.id).length;
    if (count > 0) return;
    const ok = await ui.confirm({
      title: `移除“${group.name}”分组？`,
      body: '这个分组里没有主要归属的人物，移除它不会影响任何纪念与待办。仅在别名下记着的次要归属会被一并移出人物页。',
      confirmLabel: '移除分组',
      danger: true
    });
    if (ok) await ui.commitSnapshot(window.suishi.group.remove(group.id), '分组已移除');
  };

  /** 拖拽 / 键盘上下移动后，把新顺序交给册页持久化。 */
  const reorderGroups = async (sourceId: string, targetId: string) => {
    if (busy || sourceId === targetId) return;
    const ids = snapshot.groups.map((group) => group.id);
    const from = ids.indexOf(sourceId);
    const to = ids.indexOf(targetId);
    if (from < 0 || to < 0) return;
    ids.splice(from, 1);
    ids.splice(to, 0, sourceId);
    await ui.commitSnapshot(window.suishi.group.reorder(ids), '分组顺序已更新');
  };
  const deletePerson = async (person: Person, deleteOccasions: boolean) => {
    if (busy) return;
    const saved = await ui.commitSnapshot(
      window.suishi.person.remove(person.id, deleteOccasions),
      deleteOccasions ? '人物与相关纪念已一并移除' : '人物已移出，纪念仍留在册中'
    );
    if (saved) setDeletingPerson(null);
  };

  const startDeletePerson = (person: Person) => {
    const linked = snapshot.occasions.filter((occasion) => occasion.personIds?.includes(person.id) || occasion.personId === person.id);
    if (linked.length === 0) {
      setDeletingPerson(person);
    } else {
      setDeletingPerson(person);
    }
  };
  return (
    <>
      <Modal title={voice.modalTitle} eyebrow={voice.modalEyebrow} onClose={onClose} size="xl">
        <div className="people-layout">
          <aside className="group-panel">
            <div className="panel-kicker">
              <span>{voice.groupsCol}</span>
              <button
                className="text-btn add-group-btn"
                onClick={() => {
                  setGroupDraft({
                    name: '',
                    color: GROUP_COLORS[snapshot.groups.length % GROUP_COLORS.length].value
                  });
                  setGroupError('');
                }}
              >
                <Plus size={13} /> {voice.newGroup}
              </button>
            </div>
            <div className="group-list">
              <button
                className={cx('group-row', currentGroup === 'all' && 'active')}
                onClick={() => setSelectedGroup('all')}
              >
                <span className="all-dot"><UsersRound size={13} strokeWidth={1.7} /></span>
                <span className="group-row-name">{voice.allPeople}</span>
                <span className="group-count">{snapshot.people.length}</span>
              </button>
              <button
                className={cx('group-row care-group-row', isCare && 'active')}
                onClick={() => setSelectedGroup('care')}
              >
                <span className="all-dot care-dot"><CareGlyph icon={snapshot.meta.careIcon} size={13} /></span>
                <span className="group-row-name">{snapshot.meta.careLabel}</span>
                <span className="group-count">{snapshot.people.filter((person) => person.cared).length}</span>
              </button>
              {snapshot.groups.map((group) => {
                const primaryCount = snapshot.people.filter((person) => person.groupId === group.id).length;
                const active = currentGroup === group.id;
                const dragging = draggingGroupId === group.id;
                const dropTarget = dragOverGroupId === group.id && draggingGroupId !== group.id;
                return (
                  <div
                    key={group.id}
                    className={cx('group-item', active && 'active', dragging && 'is-dragging', dropTarget && 'is-drop-target')}
                    onDragOver={(event) => {
                      if (!draggingGroupId || draggingGroupId === group.id) return;
                      event.preventDefault();
                      event.dataTransfer.dropEffect = 'move';
                      if (dragOverGroupId !== group.id) setDragOverGroupId(group.id);
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      const sourceId = draggingGroupId ?? event.dataTransfer.getData('text/plain');
                      setDragOverGroupId(null);
                      setDraggingGroupId(null);
                      if (sourceId) void reorderGroups(sourceId, group.id);
                    }}
                  >
                    <span
                      className="group-drag-handle"
                      draggable
                      role="button"
                      tabIndex={0}
                      aria-label={`拖动调整分组顺序：${group.name}`}
                      title="按住拖动，调整分组顺序；也可聚焦后按上下方向键"
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = 'move';
                        event.dataTransfer.setData('text/plain', group.id);
                        setDraggingGroupId(group.id);
                      }}
                      onDragEnd={() => { setDraggingGroupId(null); setDragOverGroupId(null); }}
                      onKeyDown={(event) => {
                        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
                        event.preventDefault();
                        const ids = snapshot.groups.map((item) => item.id);
                        const index = ids.indexOf(group.id);
                        const next = index + (event.key === 'ArrowUp' ? -1 : 1);
                        if (index < 0 || next < 0 || next >= ids.length) return;
                        [ids[index], ids[next]] = [ids[next], ids[index]];
                        void ui.commitSnapshot(window.suishi.group.reorder(ids), '分组顺序已更新');
                      }}
                    >
                      <GripVertical size={13} strokeWidth={1.6} aria-hidden="true" />
                    </span>
                    <button className="group-row" onClick={() => setSelectedGroup(group.id)}>
                      <i className="group-dot" style={{ backgroundColor: group.color }} />
                      <span className="group-row-name">{group.name}</span>
                      <span className="group-count">{primaryCount}</span>
                    </button>
                    <span className="group-actions">
                      <button
                        className="mini-icon"
                        aria-label={`重命名分组：${group.name}`}
                        title="重命名 / 换颜色"
                        onClick={() => {
                          setGroupDraft({ id: group.id, name: group.name, color: group.color });
                          setGroupError('');
                        }}
                      >
                        <Pencil size={12} strokeWidth={1.6} />
                      </button>
                      {!group.system && (
                        <button
                          className="mini-icon danger"
                          aria-label={`移除分组：${group.name}`}
                          title={primaryCount > 0 ? '先把他们的主要分组改到别处，才能移除这个分组' : '移除分组（只记在名下的次要归属会一并移出）'}
                          disabled={primaryCount > 0 || busy}
                          onClick={() => void removeGroup(group)}
                        >
                          <Trash2 size={12} strokeWidth={1.6} />
                        </button>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="care-custom">
              <div className="care-custom-title"><Heart size={13} strokeWidth={1.7} /> 全册默认的{snapshot.meta.careLabel}：名称与图标</div>
              <div className="care-name-line">
                <input
                  type="text"
                  aria-label={voice.careNameLabel}
                  maxLength={12}
                  value={careLabelDraft}
                  onChange={(event) => setCareLabelDraft(event.target.value)}
                  placeholder={voice.careNameDefault}
                />
                <button type="button" className="text-btn" onClick={() => void saveCare()} disabled={busy}>定下</button>
              </div>
              <div className="care-icon-grid" role="group" aria-label={voice.careIconLabel}>
                {CARE_ICON_IDS.map((icon) => (
                  <button
                    key={icon}
                    type="button"
                    className={cx('care-icon-choice', careIconDraft === icon && 'active')}
                    aria-label={`选择图标：${icon}`}
                    aria-pressed={careIconDraft === icon}
                    onClick={() => setCareIconDraft(icon)}
                  >
                    <CareGlyph icon={icon} size={15} />
                  </button>
                ))}
              </div>
              <p>{voice.careHint}</p>
            </div>

            {groupDraft && (
              <div className="group-editor">
                <div className="group-editor-title">{groupDraft.id ? '修订分组' : '添一个新分组'}</div>
                <label className="sr-only" htmlFor={groupId}>{voice.groupNameLabel}</label>
                <input
                  id={groupId}
                  data-autofocus
                  type="text"
                  maxLength={30}
                  placeholder={voice.groupPlaceholder}
                  value={groupDraft.name}
                  onChange={(event) => {
                    setGroupDraft({ ...groupDraft, name: event.target.value });
                    setGroupError('');
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void saveGroup();
                  }}
                />
                <Palette value={groupDraft.color} onChange={(color) => setGroupDraft({ ...groupDraft, color })} />
                {groupError && <div className="form-error">{groupError}</div>}
                <div className="group-editor-actions">
                  <button className="btn btn-ghost btn-sm" onClick={() => setGroupDraft(null)} disabled={busy}>{voice.cancelGroup}</button>
                  <button className="btn btn-primary btn-sm" onClick={() => void saveGroup()} disabled={busy}>{voice.saveGroup}</button>
                </div>
              </div>
            )}

            <div className="group-tip">
              <span className="group-tip-mark">色</span>
              <p>{voice.groupTip}</p>
            </div>
          </aside>

          <section className="people-panel">
            <div className="people-panel-head">
              <div>
                <span className="panel-kicker">{voice.groupsCol} · <i style={{ backgroundColor: currentGroupColor }} className="inline-color" />{groupLabel}</span>
                <h3>{fillCopy(voice.peopleCount, { n: visiblePeople.length })}</h3>
              </div>
              <button
                className="btn btn-primary btn-sm"
                disabled={busy}
                onClick={() => setPersonEditor({ person: undefined })}
              >
                <Plus size={15} strokeWidth={1.8} /> {voice.addPerson}
              </button>
            </div>
            <FriendshipScene theme={theme} />
            <div className="people-list">
              {visiblePeople.length === 0 ? (
                <div className="people-empty">
                  <span className="empty-mark">人</span>
                  <h4>{currentGroup === 'all' ? voice.emptyAll : voice.emptyGroup}</h4>
                  <p>{voice.emptyHint}</p>
                  <button className="quiet-link" onClick={() => setPersonEditor({ person: undefined })}>
                    {voice.emptyAdd}
                  </button>
                </div>
              ) : (
                visiblePeople.map((person) => {
                  const group = snapshot.groups.find((item) => item.id === person.groupId);
                  const extraGroups = (person.groupIds ?? []).filter((id) => id !== person.groupId).map((id) => snapshot.groups.find((item) => item.id === id)?.name).filter(Boolean);
                  const linkedOccasions = snapshot.occasions.filter((occasion) => occasion.personIds?.includes(person.id) || occasion.personId === person.id);
                  const isOpen = detailId === person.id;
                  const careMark = personCareMark(person, careDefault);
                  const careText = careMark.label;
                  return (
                    <div key={person.id} className="person-entry">
                      <article
                        className={cx('person-card', person.cared && 'is-cared', isOpen && 'is-open')}
                        style={{ '--group-color': group?.color ?? '#9a8870' } as CSSProperties}
                        onClick={() => setDetailId(isOpen ? null : person.id)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            setDetailId(isOpen ? null : person.id);
                          }
                        }}
                        tabIndex={0}
                        aria-expanded={isOpen}
                      >
                        <div className="person-avatar" style={{ backgroundColor: group?.color ?? '#9a8870' }}>
                          <span>{person.name.trim().slice(0, 1)}</span>
                          {person.cared && <i className="avatar-care"><CareGlyph icon={careMark.icon} size={12} /></i>}
                        </div>
                        <div className="person-copy">
                          <div className="person-name-line">
                            <h4>{person.name}</h4>
                            <span className="person-group-tag">
                              <i style={{ backgroundColor: group?.color ?? '#9a8870' }} />
                              {group?.name ?? '未分组'}
                            </span>
                            {person.cared && <span className="care-badge"><CareGlyph icon={careMark.icon} size={11} /> {careText}</span>}
                          </div>
                          {(person.status || person.occupation || person.location) && (
                            <div className="person-live">
                              {person.status && <span className="person-status"><i />{person.status}</span>}
                              {person.occupation && <span><Briefcase size={11} strokeWidth={1.6} />{person.occupation}</span>}
                              {person.location && <span><MapPin size={11} strokeWidth={1.6} />{person.location}</span>}
                            </div>
                          )}
                          {person.note && <p className="person-note">{person.note}</p>}
                          {extraGroups.length > 0 && <span className="person-extra-groups">亦属：{extraGroups.join('、')}</span>}
                          <span className="person-count">{linkedOccasions.length > 0 ? fillCopy(voice.momentsCount, { n: linkedOccasions.length }) : voice.linkedOnlyEmpty}{isOpen ? ' · 轻点收起' : ' · 轻点展开'}</span>
                        </div>
                        <div className="person-actions">
                          <button
                            className={cx('mini-icon care-star', person.cared && 'active')}
                            onClick={(event) => { event.stopPropagation(); void toggleCared(person); }}
                            aria-label={person.cared ? `取消${careText}：${person.name}` : `设为${careText}：${person.name}`}
                            aria-pressed={person.cared}
                            title={person.cared ? `取消${careText}` : `设为${careText}`}
                          >
                            <CareGlyph icon={careMark.icon} size={14} />
                          </button>
                          <button className="mini-icon" onClick={(event) => { event.stopPropagation(); setPersonEditor({ person }); }} aria-label={`编辑人物：${person.name}`} title="修订人物">
                            <Pencil size={13} strokeWidth={1.6} />
                          </button>
                          <button className="mini-icon danger" onClick={(event) => { event.stopPropagation(); startDeletePerson(person); }} aria-label={`移去人物：${person.name}`} title="移去人物">
                            <Trash2 size={13} strokeWidth={1.6} />
                          </button>
                        </div>
                      </article>
                      {isOpen && (
                        <PersonDetail
                          person={person}
                          group={group}
                          snapshot={snapshot}
                          linkedOccasions={linkedOccasions}
                          onClose={() => setDetailId(null)}
                          onEdit={() => setPersonEditor({ person })}
                          onAddOccasion={() => setOccasionEditor({ person })}
                          onEditOccasion={(occasion) => setOccasionEditor({ occasion })}
                          onAddTodo={() => setTodoEditor({ person })}
                          onEditTodo={(todo) => setTodoEditor({ todo })}
                          onAddRelationship={() => setRelationshipEditor({ personId: person.id })}
                          onEditRelationship={(relationship) => setRelationshipEditor({ relationship, personId: person.id })}
                          onSelectPerson={setDetailId}
                        />
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
      </Modal>

      {personEditor && (
        <PersonEditor
          person={personEditor.person}
          defaultGroupId={currentGroup === 'all' ? 'ungrouped' : currentGroup}
          onClose={() => setPersonEditor(null)}
        />
      )}

      {occasionEditor && (
        <OccasionEditor
          occasion={occasionEditor.occasion}
          defaultPersonId={occasionEditor.person?.id}
          today={ui.today}
          onClose={() => setOccasionEditor(null)}
          onManagePeople={() => setOccasionEditor(null)}
        />
      )}

      {todoEditor && (
        <TodoEditor
          todo={todoEditor.todo}
          defaultPersonId={todoEditor.person?.id}
          defaultDate={ui.today}
          today={ui.today}
          onClose={() => setTodoEditor(null)}
        />
      )}

      {relationshipEditor && (
        <RelationshipEditor
          relationship={relationshipEditor.relationship}
          defaultPersonId={relationshipEditor.personId}
          onClose={() => setRelationshipEditor(null)}
        />
      )}

      {deletingPerson && (
        <DeletePersonDialog
          person={deletingPerson}
          onCancel={() => setDeletingPerson(null)}
          onRemove={(deleteOccasions) => void deletePerson(deletingPerson, deleteOccasions)}
        />
      )}
    </>
  );
}

function relationEdgeLabel(relationship: Relationship): string {
  const a = relationship.aCallsB.trim();
  const b = relationship.bCallsA.trim();
  if (!a) return b;
  if (!b || a === b) return a;
  return `${a} · ${b}`;
}

function relationEdgeLines(relationship: Relationship): string[] {
  const label = relationEdgeLabel(relationship);
  const clipped = label.length > 12 ? `${label.slice(0, 11)}…` : label;
  if (clipped.length <= 7) return [clipped];
  const separator = clipped.indexOf(' · ');
  if (separator > 0 && separator + 3 < clipped.length) {
    const left = clipped.slice(0, separator);
    const right = clipped.slice(separator + 3);
    if (left.length <= 7 && right.length <= 7) return [left, right];
  }
  const middle = Math.ceil(clipped.length / 2);
  return [clipped.slice(0, middle), clipped.slice(middle)];
}

function relationWording(person: Person, other: Person, relationship: Relationship): string[] {
  const aName = relationship.personAId === person.id ? person.name : other.name;
  const bName = relationship.personAId === person.id ? other.name : person.name;
  const lines: string[] = [];
  if (relationship.aCallsB.trim()) lines.push(`${aName} 称 ${bName}：“${relationship.aCallsB.trim()}”`);
  if (relationship.bCallsA.trim()) lines.push(`${bName} 称 ${aName}：“${relationship.bCallsA.trim()}”`);
  return lines;
}

function PersonDetail({
  person,
  group,
  snapshot,
  linkedOccasions,
  onClose,
  onEdit,
  onAddOccasion,
  onEditOccasion,
  onAddTodo,
  onEditTodo,
  onAddRelationship,
  onEditRelationship,
  onSelectPerson
}: {
  person: Person;
  group: Group | undefined;
  snapshot: VaultSnapshot;
  linkedOccasions: Occasion[];
  onClose(): void;
  onEdit(): void;
  onAddOccasion(): void;
  onEditOccasion(occasion: Occasion): void;
  onAddTodo(): void;
  onEditTodo(todo: Todo): void;
  onAddRelationship(): void;
  onEditRelationship(relationship: Relationship): void;
  onSelectPerson(personId: string): void;
}) {
  const ui = useUi();
  const { busy } = ui;
  const theme = ui.bootstrap.settings.theme;
  const voice = VOICE[theme].people;
  const currentGroup = snapshot.groups.find((item) => item.id === person.groupId) ?? group;
  const otherGroups = (person.groupIds ?? []).filter((id) => id !== person.groupId).map((id) => snapshot.groups.find((item) => item.id === id)?.name).filter(Boolean);
  const careMark = personCareMark(person, careFallback(snapshot.meta));
  const careLabel = careMark.label;
  const ageHint = lifeAgeText(person, Number(ui.today.slice(0, 4)));
  const lifeLine = lifeDatesText(person);
  // 连线只来自“彼此之间的关系”；共同纪念另列在下方，不参与这里的图。
  const relationEntries = snapshot.relationships
    .filter((relationship) => relationship.personAId === person.id || relationship.personBId === person.id)
    .map((relationship) => {
      const otherId = relationship.personAId === person.id ? relationship.personBId : relationship.personAId;
      const other = snapshot.people.find((item) => item.id === otherId);
      if (!other) return null;
      return {
        relationship,
        other,
        outgoingLabel: relationship.personAId === person.id ? relationship.aCallsB : relationship.bCallsA,
        incomingLabel: relationship.personAId === person.id ? relationship.bCallsA : relationship.aCallsB
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  const personalOccasions = linkedOccasions.filter((occasion) => (occasion.personIds ?? []).every((id) => id === person.id));
  const commonOccasions = linkedOccasions.filter((occasion) => (occasion.personIds ?? []).some((id) => id !== person.id));
  const linkedTodos = snapshot.todos
    .filter((todo) => (todo.carePersonIds ?? []).includes(person.id))
    .sort((left, right) => Number(left.completed) - Number(right.completed) || left.startDate.localeCompare(right.startDate));
  const relationGroups = [...relationEntries.reduce((map, entry) => {
    const found = map.get(entry.other.id);
    if (found) found.relations.push(entry.relationship);
    else map.set(entry.other.id, { other: entry.other, relations: [entry.relationship] });
    return map;
  }, new Map<string, { other: Person; relations: Relationship[] }>()).values()];
  const drawn = relationGroups.slice(0, 6);
  const centerX = 310;
  const centerY = 138;
  const nodes = drawn.map((entry, index) => {
    // 两位相连的人左右分坐，一位在上，三位以上环坐；宽一点的画布让称呼有处安放。
    const angle = drawn.length === 2
      ? (index === 0 ? Math.PI : 0)
      : -Math.PI / 2 + (Math.PI * 2 * index) / Math.max(1, drawn.length);
    return {
      ...entry,
      x: centerX + Math.cos(angle) * 200,
      y: centerY + Math.sin(angle) * 86
    };
  });

  const toggleCared = async () => {
    if (busy) return;
    await ui.commitSnapshot(
      window.suishi.person.updateProfile(person.id, { cared: !person.cared }),
      person.cared ? `已取消${careLabel}` : `已收进${careLabel}`
    );
  };

  return (
    <section className="person-detail" aria-label={`${person.name}的人物页`}>
      <div className="person-detail-top">
        <div className="person-detail-identity">
          <span className="person-detail-avatar" style={{ backgroundColor: currentGroup?.color ?? '#9a8870' }}>{person.name.trim().slice(0, 1)}</span>
          <div>
            <span className="panel-kicker">{currentGroup?.name ?? voice.groupsCol}{otherGroups.length > 0 ? ` · 兼属 ${otherGroups.join('、')}` : ''} · {voice.detailsSection}</span>
            <h3>{person.name}</h3>
            <div className="person-detail-chips">
              {person.status && <span className="person-status is-large"><i />{person.status}</span>}
              {lifeLine && <span>{lifeLine}</span>}
              {ageHint && <span>{ageHint}</span>}
              {person.occupation && <span><Briefcase size={12} />{person.occupation}</span>}
              {person.location && <span><MapPin size={12} />{person.location}</span>}
            </div>
            {lifeLine && (
              <p className="field-hint person-life-hint">生卒日期与时刻会显示在这里；补全月日后，生日与忌日会自动出现在月历。</p>
            )}
          </div>
        </div>
        <div className="person-detail-controls">
          <button type="button" className={cx('btn btn-sm', person.cared ? 'btn-primary' : 'btn-ghost')} onClick={() => void toggleCared()} disabled={busy}>
            <CareGlyph icon={careMark.icon} size={14} /> {person.cared ? `已是${careLabel}` : `设为${careLabel}`}
          </button>
          <button type="button" className="mini-icon" onClick={onEdit} aria-label={voice.editPersonTitle}><Pencil size={14} /></button>
          <button type="button" className="mini-icon" onClick={onClose} aria-label="收起人物页"><ArrowLeft size={15} /></button>
        </div>
      </div>

      {(person.bio || person.note) && (
        <div className="person-detail-story">
          {person.bio && <p>{person.bio}</p>}
          {person.note && <blockquote>{person.note}</blockquote>}
        </div>
      )}

      <div className="person-detail-grid">
        <div className="person-moments">
          <div className="detail-block-head">
            <div><CalendarHeart size={15} strokeWidth={1.6} /><h4>{fillCopy(voice.birthdayCount, { name: person.name })}</h4></div>
            <button type="button" className="text-btn" onClick={onAddOccasion}><PlusCircle size={13} /> 添一件</button>
          </div>
          {personalOccasions.length === 0 ? (
            <p className="detail-empty">
              {commonOccasions.length > 0 ? voice.linkedOnlyEmpty : '还没有为 TA 记下什么日子。添一件生日、相识念日，或只属于 TA 的某一天。'}
            </p>
          ) : (
            <ul className="person-moment-list">
              {personalOccasions.map((occasion) => (
                <li key={occasion.id}>
                  <span className={`moment-kind kind-${occasion.kind}`}>{occasion.kind === 'birthday' ? '生' : occasion.kind === 'memorial' ? '念' : '纪'}</span>
                  <div className="moment-main">
                    <strong>{occasion.title}</strong>
                    <small>
                      {occasion.recurrence === 'yearly' ? '每年' : '仅一次'} · {occasion.calendar === 'lunar' ? '农历' : '公历'} {occasion.month} 月 {occasion.day} 日
                      {occasion.note ? ` · ${occasion.note}` : ''}
                    </small>
                  </div>
                  <button type="button" className="mini-icon" onClick={() => onEditOccasion(occasion)} aria-label={`修订纪念：${occasion.title}`} title="修订这件纪念">
                    <Pencil size={13} strokeWidth={1.6} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="relation-panel">
          <div className="detail-block-head">
            <div><Network size={15} strokeWidth={1.6} /><h4>{voice.relationSection}</h4></div>
            <div className="detail-head-tools">
              <small>{relationEntries.length > 0 ? fillCopy(voice.relationCount, { n: relationEntries.length }) : voice.relationEmpty}</small>
              <button type="button" className="text-btn" onClick={onAddRelationship}>
                <PlusCircle size={13} /> {voice.addRelation}
              </button>
            </div>
          </div>
          {relationEntries.length === 0 ? (
            <p className="detail-empty">
              这里只画人与人之间的关系。点“记一段关系”，写下彼此如何称呼；一起过过的纪念会另列一处，不会自动连成线。
            </p>
          ) : (
            <>
              <svg className="relationship-graph" viewBox="0 0 620 280" role="img" aria-label={`${person.name} 的直接关系图`}>
                <defs>
                  <radialGradient id="relation-center-glow" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor={currentGroup?.color ?? '#9a8870'} stopOpacity="0.25" />
                    <stop offset="100%" stopColor={currentGroup?.color ?? '#9a8870'} stopOpacity="0" />
                  </radialGradient>
                </defs>
                <circle cx={centerX} cy={centerY} r="70" fill="url(#relation-center-glow)" />
                {nodes.map((node) => (
                  <g key={node.other.id}>
                    <line x1={centerX} y1={centerY} x2={node.x} y2={node.y} stroke="currentColor" strokeWidth="1" strokeDasharray="3 5" className="relationship-line" />
                    {(() => {
                      const labels = [...new Set(node.relations.map(relationEdgeLabel))];
                      const lines = labels.flatMap((label) => {
                        const clipped = label.length > 14 ? `${label.slice(0, 13)}…` : label;
                        if (clipped.length <= 7) return [clipped];
                        const middle = Math.ceil(clipped.length / 2);
                        return [clipped.slice(0, middle), clipped.slice(middle)];
                      }).slice(0, 4);
                      const middleX = (centerX + node.x) / 2;
                      const middleY = (centerY + node.y) / 2;
                      return (
                        <text
                          x={middleX}
                          y={middleY - (lines.length > 1 ? 17 : 5)}
                          textAnchor="middle"
                          className="relationship-edge-label"
                        >
                          {lines.map((line, index) => <tspan key={index} x={middleX} dy={index === 0 ? 0 : 12}>{line}</tspan>)}
                        </text>
                      );
                    })()}
                  </g>
                ))}
                <circle cx={centerX} cy={centerY} r="34" fill={currentGroup?.color ?? '#9a8870'} className="relationship-node relationship-node-center" />
                <text x={centerX} y={centerY + 5} textAnchor="middle" className="relationship-center-name">
                  {person.name.length > 4 ? `${person.name.slice(0, 4)}…` : person.name}
                </text>
                {nodes.map((node) => {
                  const nodeGroup = snapshot.groups.find((item) => item.id === node.other.groupId);
                  return (
                    <g
                      key={node.other.id}
                      className="relationship-node-interactive"
                      role="link"
                      tabIndex={0}
                      aria-label={`打开${node.other.name}的人物页`}
                      onClick={() => onSelectPerson(node.other.id)}
                      onKeyDown={(event) => {
                        if (event.key !== 'Enter' && event.key !== ' ') return;
                        event.preventDefault();
                        onSelectPerson(node.other.id);
                      }}
                    >
                      <circle cx={node.x} cy={node.y} r="23" fill={nodeGroup?.color ?? '#9a8870'} className="relationship-node" />
                      <text x={node.x} y={node.y + 4} textAnchor="middle" className="relationship-node-name">{node.other.name.trim().slice(0, 1)}</text>
                      <text x={node.x} y={node.y + 39} textAnchor="middle" className="relationship-neighbor-name">{node.other.name.length > 6 ? `${node.other.name.slice(0, 5)}…` : node.other.name}</text>
                    </g>
                  );
                })}
              </svg>
              {relationGroups.length > drawn.length && <p className="relationship-more">画中收下最近的 {drawn.length} 位，另有 {relationGroups.length - drawn.length} 位在下方关系小笺里。</p>}
              <ul className="relation-legend" aria-label={`${person.name} 的关系小笺`}>
                {relationEntries.map((entry) => (
                  <li key={entry.relationship.id}>
                    <div>
                      <strong>{entry.other.name}</strong>
                      {relationWording(person, entry.other, entry.relationship).map((line) => <span key={line}>{line}</span>)}
                      {entry.relationship.note && <small>{entry.relationship.note}</small>}
                    </div>
                    <button
                      type="button"
                      className="mini-icon"
                      onClick={() => onEditRelationship(entry.relationship)}
                      aria-label={`修订与${entry.other.name}的关系`}
                      title="修订这段关系"
                    >
                      <Pencil size={13} strokeWidth={1.6} />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>

      {commonOccasions.length > 0 && (
        <section className="common-moments-panel" aria-label={`${person.name} · ${voice.commonSection}`}>
          <div className="detail-block-head">
            <div><UsersRound size={15} strokeWidth={1.6} /><h4>{voice.commonSection}</h4></div>
            <div className="detail-head-tools">
              <small>{fillCopy(voice.commonCount, { n: commonOccasions.length })} · {voice.commonHint}</small>
              <button type="button" className="text-btn" onClick={onAddOccasion}><PlusCircle size={13} /> 添一件</button>
            </div>
          </div>
          <ul className="person-moment-list common-moment-list">
            {commonOccasions.map((occasion) => {
              const otherNames = (occasion.personIds ?? [])
                .filter((id) => id !== person.id)
                .map((id) => snapshot.people.find((item) => item.id === id)?.name ?? '另一位')
                .join('、');
              return (
                <li key={occasion.id}>
                  <span className="moment-kind kind-shared">共</span>
                  <div className="moment-main">
                    <strong>{occasion.title}</strong>
                    <small>
                      与 {otherNames} 共同记得 · {occasion.recurrence === 'yearly' ? '每年' : '仅一次'} · {occasion.calendar === 'lunar' ? '农历' : '公历'} {occasion.month} 月 {occasion.day} 日
                      {occasion.note ? ` · ${occasion.note}` : ''}
                    </small>
                  </div>
                  <button type="button" className="mini-icon" onClick={() => onEditOccasion(occasion)} aria-label={`修订纪念：${occasion.title}`} title="修订这件纪念">
                    <Pencil size={13} strokeWidth={1.6} />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="person-todos-panel" aria-label={fillCopy(voice.linkedTodoSection, { name: person.name })}>
        <div className="detail-block-head">
          <div><Check size={14} strokeWidth={1.7} /><h4>{fillCopy(voice.linkedTodoSection, { name: person.name })}</h4></div>
          <div className="detail-head-tools">
            <small>{linkedTodos.length > 0 ? fillCopy(voice.linkedTodoHint, { n: linkedTodos.length }) : '还没有与 TA 有关的当行之事'}</small>
            <button type="button" className="text-btn" onClick={onAddTodo}><PlusCircle size={13} /> 添一件</button>
          </div>
        </div>
        {linkedTodos.length === 0 ? (
          <p className="detail-empty">从这里记下一件待办，TA 会自动关联，不必回到日历再选一次。</p>
        ) : (
          <ul className="person-linked-todos">
            {linkedTodos.map((todo) => (
              <li key={todo.id} className={cx(todo.completed && 'is-done')}>
                <span className="linked-todo-mark" aria-hidden="true">{todo.completed ? <Check size={11} /> : '事'}</span>
                <div className="moment-main">
                  <strong>{todo.title}</strong>
                  <small>
                    {todo.startDate === todo.endDate ? todo.startDate : `${todo.startDate} — ${todo.endDate}`}
                    {todo.allDay ? ' · 全天' : ` · ${todo.startTime ?? ''}${todo.endTime ? `—${todo.endTime}` : ''}`}
                    {' · '}{todo.completed ? '已了' : '未了'}
                  </small>
                </div>
                <button type="button" className="mini-icon" onClick={() => onEditTodo(todo)} aria-label={`修订待办：${todo.title}`} title="修订这件待办">
                  <Pencil size={13} strokeWidth={1.6} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}

function DeletePersonDialog({
  person,
  onCancel,
  onRemove
}: {
  person: Person;
  onCancel(): void;
  onRemove(deleteOccasions: boolean): void;
}) {
  const ui = useUi();
  const linked = ui.snapshot.occasions.filter((occasion) => occasion.personIds?.includes(person.id) || occasion.personId === person.id);
  const linkedRelationships = ui.snapshot.relationships.filter((relationship) => relationship.personAId === person.id || relationship.personBId === person.id);
  const { busy } = ui;
  return (
    <Modal title={`要移去“${person.name}”吗？`} eyebrow="人物册" onClose={onCancel} size="sm">
      <div className="delete-person-body">
        {linked.length === 0 ? (
          <p>
            移去人物会把他/她从人物册中收起。这个操作不能撤销。
          </p>
        ) : (
          <>
            <p>
              {person.name} 的名下还有 <strong>{linked.length} 件纪念</strong>。你想如何安放它们？
            </p>
            <div className="linked-occasion-preview">
              {linked.map((occasion) => <span key={occasion.id}>{occasion.title}</span>)}
            </div>
            <div className="delete-choices">
              <button className="choice-card" onClick={() => onRemove(false)} disabled={busy}>
                <strong>只移去人物</strong>
                <small>纪念仍留在册里，成为“自己的纪念”，颜色变为赭灰。</small>
              </button>
              <button className="choice-card is-danger" onClick={() => onRemove(true)} disabled={busy}>
                <strong>连同 {linked.length} 件纪念一并移除</strong>
                <small>相关提醒也会消失，且不能撤销。</small>
              </button>
            </div>
          </>
        )}
        {linkedRelationships.length > 0 && (
          <div className="linked-relationship-preview" aria-label="移去人物时会解除的关系">
            <p>移去后，下面 {linkedRelationships.length} 段关系也会一并解除：</p>
            {linkedRelationships.map((relationship) => {
              const otherId = relationship.personAId === person.id ? relationship.personBId : relationship.personAId;
              const other = ui.snapshot.people.find((item) => item.id === otherId);
              return (
                <span key={relationship.id}>
                  {other ? relationWording(person, other, relationship).join('；') : '与一位已不在册中的人的关系'}
                </span>
              );
            })}
          </div>
        )}
        <div className="modal-inline-actions">
          <button className="btn btn-ghost" onClick={onCancel} disabled={busy}>再想想</button>
          {linked.length === 0 && (
            <button className="btn btn-danger" onClick={() => onRemove(false)} disabled={busy}>
              {busy ? '移去中…' : '移去人物'}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
