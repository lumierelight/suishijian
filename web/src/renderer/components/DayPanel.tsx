import { useMemo, type CSSProperties } from 'react';
import { Bell, BookOpen, Check, ChevronRight, Clock, Heart, Maximize2, PenLine, Pencil, Plus } from 'lucide-react';
import { getDayInfo } from '../../shared/calendar';
import { chineseNumber, formatRelativeDay, parseIsoParts } from '../../shared/date';
import { occasionsOnDate, todoRelevantOn, todosOnDate, type OccasionOccurrence } from '../../shared/recurrence';
import type { Group, Occasion, Person, ThemeId, Todo } from '../../shared/types';
import { careFallback, occasionCareMark, todoCareMark, type CareMark } from '../../shared/care';
import { domainForOccasionKind } from '../../shared/virtue';
import { REMINDER_SOUND_OPTIONS } from '../theme';
import { fillCopy, seasonalContextFor, VOICE, worldOf } from '../themeCulture';
import { cx, Modal, Seal, useUi } from '../ui';
import { CareGlyph } from './CareGlyph';
import { VirtueTagChip } from './VirtueTagChip';

export interface DayActions {
  onAddOccasion(date: string): void;
  onEditOccasion(occasion: Occasion): void;
  onAddTodo(date: string): void;
  onEditTodo(todo: Todo): void;
  onOpenDiary(date: string): void;
}

function reminderLabel(minutes: number): string {
  if (minutes === 0) return '准时';
  if (minutes < 60) return `提前 ${minutes} 分钟`;
  if (minutes % 60 === 0) return `提前 ${minutes / 60} 小时`;
  if (minutes % 1440 === 0) return `提前 ${minutes / 1440} 天`;
  return `提前 ${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分`;
}

function occasionRule(occasion: Occasion, theme: ThemeId): string {
  const voice = VOICE[theme];
  const month = occasion.calendar === 'lunar' && occasion.lunarLeap ? `闰${occasion.month}` : occasion.month;
  const date = `${occasion.calendar === 'lunar' ? voice.day.lunar : voice.day.solar} ${month} 月 ${occasion.day} 日`;
  return occasion.recurrence === 'once' ? `${date} · ${voice.day.once}` : `${date} · ${voice.day.annual}`;
}

function occasionReminderText(occasion: Occasion): string {
  const time = occasion.reminderTime;
  const when = occasion.reminderOffsetDays === 0 ? `当日 ${time}` : `提前 ${occasion.reminderOffsetDays} 天 · ${time}`;
  const choice = occasion.reminderSound ?? 'default';
  if (choice === 'default') return when;
  if (choice === 'silent') return `${when} · 静音`;
  return `${when} · ${REMINDER_SOUND_OPTIONS.find((item) => item.id === choice)?.name ?? '提示音'}`;
}

function OccasionEntry({
  occurrence,
  linked,
  careMark,
  theme,
  onEdit
}: {
  occurrence: OccasionOccurrence;
  linked: { person: Person; group: Group | undefined }[];
  careMark: CareMark | null;
  theme: ThemeId;
  onEdit(): void;
}) {
  const voice = VOICE[theme];
  const { occasion } = occurrence;
  const accent = linked[0]?.group?.color ?? '#9a8870';
  const virtue = occasion.virtuePath && occasion.virtueElement ? { path: occasion.virtuePath, element: occasion.virtueElement, scene: occasion.virtueScene } : null;
  let yearNote = '';
  if (occasion.recurrence === 'yearly') {
    if (occasion.kind === 'birthday' && occurrence.age !== null) yearNote = theme === 'greek' ? `又得一日 · 约 ${occurrence.age} 载` : `满 ${occurrence.age} 岁`;
    else if (occasion.kind !== 'birthday' && occurrence.yearNumber !== null) yearNote = theme === 'greek' ? `第 ${occurrence.yearNumber} 载` : `第 ${occurrence.yearNumber} 年`;
    else yearNote = theme === 'greek' ? '又得一日，去实践一生' : '岁岁添光';
  }
  return (
    <li className="occasion-entry" style={{ '--accent': accent } as CSSProperties}>
      <div className="entry-top">
        <span className="kind-tag">{voice.kinds[occasion.kind]}</span>
        <h4 className="entry-title">{occasion.title}</h4>
        <button className="entry-edit" onClick={onEdit} aria-label={`${voice.day.editOccasion}：${occasion.title}`} title={voice.day.editOccasion}>
          <Pencil size={14} strokeWidth={1.6} />
        </button>
      </div>
      <div className="entry-meta">
        {linked.length > 0 ? (
          linked.map(({ person, group }) => (
            <span className="entry-person" key={person.id}>
              <i style={{ backgroundColor: group?.color ?? accent }} />
              {person.name}
              {group && group.id !== 'ungrouped' ? ` · ${group.name}` : ''}
            </span>
          ))
        ) : (
          <span>{theme === 'greek' ? '自己的所记' : '自己的纪念'}</span>
        )}
        {yearNote && <><span className="meta-dot">·</span><span>{yearNote}</span></>}
        {careMark && <span className="care-inline"><CareGlyph icon={careMark.icon} size={11} /> {careMark.label}</span>}
        {virtue && <VirtueTagChip theme={theme} domain={domainForOccasionKind(occasion.kind)} path={virtue.path} element={virtue.element} scene={virtue.scene} />}
      </div>
      <div className="entry-rule">
        {occasionRule(occasion, theme)}
        {occasion.time && (
          <span className="occasion-time">
            <Clock size={11} strokeWidth={1.6} aria-hidden="true" /> {occasion.time}
          </span>
        )}
        {occurrence.adjusted && (
          <span className="adjust-chip" title="所记原日当年没有，依当月最后一日相记">
            {occasion.calendar === 'lunar' ? '小月未逢，依月末记' : '平年未逢，依月末记'}
          </span>
        )}
      </div>
      {occasion.reminderEnabled && (
        <div className="entry-reminder">
          <Bell size={12} strokeWidth={1.6} /> {occasionReminderText(occasion)}
        </div>
      )}
      {occasion.note && <p className="entry-note">{occasion.note}</p>}
    </li>
  );
}

function DayHero({ iso, today, onExpand }: { iso: string; today: string; onExpand?: () => void }) {
  const ui = useUi();
  const theme = ui.bootstrap.settings.theme;
  const voice = VOICE[theme];
  const info = getDayInfo(iso);
  const parts = parseIsoParts(iso);
  if (!info || !parts) return null;
  const tags = [...info.solarFestivals, ...info.lunarFestivals.filter((name) => !info.solarFestivals.includes(name))];
  if (info.jieQi) tags.push(info.jieQi);
  return (
    <header className="day-hero">
      <div className="hero-watermark" aria-hidden="true">
        {chineseNumber(parts.day).slice(0, 1)}
      </div>
      <div className="hero-kicker-row">
        <span className="day-eyebrow">
          {voice.day.heroWeekdayPrefix} <i /> {info.weekdayName}
        </span>
        {theme === 'greek' && (
          <span className="kairos-mark" title="恰好的此刻">
            恰好的此刻
          </span>
        )}
        {onExpand && (
          <button className="expand-btn" onClick={onExpand} aria-label={voice.calendar.expand} title={voice.calendar.expand}>
            <Maximize2 size={15} strokeWidth={1.6} />
          </button>
        )}
      </div>
      <div className="hero-main">
        <div className="hero-number" aria-hidden="true">
          {parts.day}
        </div>
        <div className="hero-copy">
          <div className="hero-year">{parts.year} 年 {parts.month} 月</div>
          <div className="hero-title-row">
            <h2>
              {chineseNumber(parts.month)}月{chineseNumber(parts.day)}日
            </h2>
            {iso === today && <Seal className="today-seal">{theme === 'greek' ? '此刻' : '今日'}</Seal>}
          </div>
          <div className="hero-relative">
            {iso === today ? voice.day.thisDaySentence : formatRelativeDay(today, iso)}
            {tags.length === 0 && info.lunar && (
              <span className="inline-dot">· {info.lunar.monthInChinese}月{info.lunar.dayInChinese}</span>
            )}
          </div>
        </div>
      </div>
      <div className="hero-lunar">
        {info.lunar ? (
          <>
            <span className="lunar-chip">{voice.day.lunar}</span>
            <span>{info.lunar.ganzhi}年 · {info.lunar.monthInChinese}月{info.lunar.dayInChinese}</span>
            <span className="lunar-zodiac">{theme === 'greek' ? `${seasonalContextFor(iso, theme).phase.name}当令` : `属${info.lunar.zodiac}`}</span>
          </>
        ) : (
          <span>{theme === 'greek' ? '此日只依公历' : '此日只记公历'}</span>
        )}
      </div>
      {tags.length > 0 && (
        <div className="hero-tags">
          {tags.map((tag) => (
            <span key={tag} className="day-tag">{tag}</span>
          ))}
        </div>
      )}
    </header>
  );
}

function DaySections({ iso, today, wide, actions }: { iso: string; today: string; wide?: boolean; actions: DayActions }) {
  const ui = useUi();
  const { snapshot, busy } = ui;
  const theme = ui.bootstrap.settings.theme;
  const voice = VOICE[theme];
  const world = worldOf(theme);
  const season = seasonalContextFor(iso, theme);
  const occurrences = useMemo(() => occasionsOnDate(snapshot.occasions, iso), [snapshot.occasions, iso]);
  const todos = useMemo(() => todosOnDate(snapshot.todos, iso), [snapshot.todos, iso]);
  const diaryForDay = snapshot.diary.find((entry) => entry.date === iso);
  const people = useMemo(() => new Map(snapshot.people.map((person) => [person.id, person])), [snapshot.people]);
  const groups = useMemo(() => new Map(snapshot.groups.map((group) => [group.id, group])), [snapshot.groups]);

  const toggleTodo = async (todo: Todo) => {
    await ui.commitSnapshot(
      window.suishi.todo.toggle(todo.id, !todo.completed),
      todo.completed ? `已重新放回「${voice.day.statusOpen}」` : `已记为「${voice.day.statusDone}」`
    );
  };

  return (
    <div className={cx('day-sections', wide && 'is-wide')} data-season={season.season} data-element={season.phase.key} data-world-role={world.roles.todo.role}>
      <div className="day-quick-row">
        <button className={cx('diary-jump', diaryForDay && 'has-entry')} onClick={() => actions.onOpenDiary(iso)}>
          {diaryForDay ? <BookOpen size={15} strokeWidth={1.6} /> : <PenLine size={15} strokeWidth={1.6} />}
          <span>{diaryForDay ? fillCopy(voice.day.diaryExisting, { title: diaryForDay.title || voice.diary.untitled }) : voice.day.diaryWrite}</span>
          <ChevronRight size={13} strokeWidth={1.6} />
        </button>
      </div>
      <section className="day-section occasions-section" aria-labelledby={`occ-heading-${iso}`}>
        <div className="section-head">
          <div className="section-title-wrap">
            <span className="section-glyph">{theme === 'greek' ? '忆' : '念'}</span>
            <div>
              <h3 id={`occ-heading-${iso}`}>{voice.day.occasionHeading}</h3>
              <span className="section-sub">{occurrences.length > 0 ? fillCopy(voice.day.occasionSub, { n: occurrences.length }) : voice.day.occasionEmptySub}</span>
            </div>
          </div>
          <button className="add-btn" onClick={() => actions.onAddOccasion(iso)}>
            <Plus size={14} strokeWidth={1.8} />
            {voice.day.addOccasion}
          </button>
        </div>
        {occurrences.length === 0 ? (
          <div className="empty-state">
            <span className="empty-mark" aria-hidden="true">{theme === 'greek' ? '忆' : '念'}</span>
            <p>{voice.day.emptyOccasionTitle}</p>
            <button className="quiet-link" onClick={() => actions.onAddOccasion(iso)}>
              {voice.day.emptyOccasionHint} <ChevronRight size={13} />
            </button>
          </div>
        ) : (
          <ul className="entry-list occasion-list">
            {occurrences.map((occurrence) => {
              const ids = occurrence.occasion.personIds?.length
                ? occurrence.occasion.personIds
                : occurrence.occasion.personId ? [occurrence.occasion.personId] : [];
              const linked = ids.flatMap((id) => {
                const found = people.get(id);
                return found ? [{ person: found, group: groups.get(found.groupId) }] : [];
              });
              return (
                <OccasionEntry
                  key={occurrence.occasion.id}
                  occurrence={occurrence}
                  linked={linked}
                  careMark={occasionCareMark(occurrence.occasion, people, careFallback(snapshot.meta))}
                  theme={theme}
                  onEdit={() => actions.onEditOccasion(occurrence.occasion)}
                />
              );
            })}
          </ul>
        )}
      </section>

      <section className="day-section todos-section" aria-labelledby={`todo-heading-${iso}`}>
        <div className="section-head">
          <div className="section-title-wrap">
            <span className="section-glyph">{theme === 'greek' ? '行' : '课'}</span>
            <div>
              <h3 id={`todo-heading-${iso}`}>{voice.day.todoHeading}</h3>
              <span className="section-sub">
                {todos.length > 0
                  ? fillCopy(voice.day.todoSub, { open: todos.filter((todo) => !todo.completed).length, done: todos.filter((todo) => todo.completed).length })
                  : voice.day.todoQuietSub}
              </span>
            </div>
          </div>
          <button className="add-btn" onClick={() => actions.onAddTodo(iso)}>
            <Plus size={14} strokeWidth={1.8} />
            {voice.day.addTodo}
          </button>
        </div>
        {todos.length === 0 ? (
          <div className="empty-state">
            <span className="empty-mark" aria-hidden="true">{theme === 'greek' ? '行' : '课'}</span>
            <p>{voice.day.emptyTodoTitle}</p>
            <button className="quiet-link" onClick={() => actions.onAddTodo(iso)}>
              {voice.day.emptyTodoHint} <ChevronRight size={13} />
            </button>
          </div>
        ) : (
          <ul className="todo-list">
            {todos.map((todo) => {
              const span = todoRelevantOn(todo, iso);
              const overdue = !todo.completed && todo.endDate < today;
              const range = todo.startDate === todo.endDate
                ? (todo.allDay ? '全天' : `${todo.startTime} – ${todo.endTime}`)
                : `${todo.startDate.slice(5).replace('-', '月')}日 – ${todo.endDate.slice(5).replace('-', '月')}日${todo.allDay ? '' : ` · ${todo.startTime}`}`;
              const spanLabel = span?.kind === 'starts' ? voice.day.startMark : span?.kind === 'ends' ? voice.day.endMark : span?.kind === 'spans' ? voice.day.middleMark : '';
              const careMark = todoCareMark(todo, people, careFallback(snapshot.meta));
              const virtue = todo.virtuePath && todo.virtueElement ? { path: todo.virtuePath, element: todo.virtueElement, scene: todo.virtueScene } : null;
              return (
                <li key={todo.id} className={cx('todo-entry', todo.completed && 'is-done', overdue && 'is-overdue', careMark && 'is-cared')}>
                  <button
                    className="todo-check"
                    role="checkbox"
                    aria-checked={todo.completed}
                    aria-label={`${todo.completed ? voice.day.statusOpen : voice.day.statusDone}：${todo.title}`}
                    disabled={busy}
                    onClick={() => void toggleTodo(todo)}
                  >
                    {todo.completed && <Check size={14} strokeWidth={2.2} />}
                  </button>
                  <div className="todo-copy">
                    <div className="todo-title-line">
                      {careMark && <CareGlyph className="todo-care-mark" icon={careMark.icon} size={13} ariaLabel={careMark.label} />}
                      {spanLabel && <span className="span-seal" title={span?.kind === 'starts' ? '起始日' : span?.kind === 'ends' ? '结束日' : '进行中'}>{spanLabel}</span>}
                      <h4 className="todo-title">{todo.title}</h4>
                      {overdue && !todo.completed && <span className="status-chip overdue-chip">{voice.day.statusOverdue}</span>}
                      {todo.completed && <span className="status-chip done-chip">{voice.day.statusDone}</span>}
                    </div>
                    <div className="todo-meta">
                      <span className="todo-date">{range}</span>
                      {virtue && <VirtueTagChip theme={theme} domain="todo" path={virtue.path} element={virtue.element} scene={virtue.scene} />}
                      {careMark && <span className="care-inline"><CareGlyph icon={careMark.icon} size={11} /> {careMark.label}</span>}
                      {(todo.carePersonIds ?? []).length > 0 && (
                        <span className="todo-care-people-inline">
                          {fillCopy(voice.day.relatedTo, { names: (todo.carePersonIds ?? []).map((id) => people.get(id)?.name).filter(Boolean).join('、') })}
                        </span>
                      )}
                      {todo.reminderEnabled && (
                        <span className="todo-remind"><Bell size={11} strokeWidth={1.6} /> {todo.reminderAt ? `${voice.day.reminderPrefix} ${todo.reminderAt.slice(5, 10).replace('-', '月')}日 ${todo.reminderAt.slice(11)}` : reminderLabel(todo.reminderLeadMinutes)}</span>
                      )}
                    </div>
                    {todo.note && <p className="todo-note">{todo.note}</p>}
                  </div>
                  <button className="entry-edit" onClick={() => actions.onEditTodo(todo)} aria-label={`${voice.day.editTodo}：${todo.title}`} title={voice.day.editTodo}>
                    <Pencil size={14} strokeWidth={1.6} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function DayPanel({
  iso,
  today,
  actions
}: {
  iso: string;
  today: string;
  actions: DayActions & { onExpand(): void };
}) {
  return (
    <aside className="day-card paper-card" aria-label="所选日期的详情">
      <div className="day-card-inner">
        <DayHero iso={iso} today={today} onExpand={actions.onExpand} />
        <DaySections iso={iso} today={today} actions={actions} />
      </div>
    </aside>
  );
}

export function DayDetailModal({
  iso,
  today,
  onClose,
  actions
}: {
  iso: string;
  today: string;
  onClose(): void;
  actions: DayActions;
}) {
  return (
    <Modal title="一日之笺" eyebrow="细读此日" onClose={onClose} size="detail">
      <div className="day-detail-sheet">
        <DayHero iso={iso} today={today} />
        <DaySections iso={iso} today={today} wide actions={actions} />
      </div>
    </Modal>
  );
}
