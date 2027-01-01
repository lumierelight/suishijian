import { useMemo, useState } from 'react';
import { CalendarDays, Check, Clock3, Pencil, PlusCircle } from 'lucide-react';
import type { ThemeId, Todo } from '../../shared/types';
import { daysBetween, formatRelativeDay, parseIsoParts } from '../../shared/date';
import { todosOnDate } from '../../shared/recurrence';
import { VOICE, fillCopy } from '../themeCulture';
import { Modal, cx, useUi } from '../ui';
import { careFallback, todoCareMark, type CareMark } from '../../shared/care';
import { CareGlyph } from './CareGlyph';
import { VirtueTagChip } from './VirtueTagChip';

interface TodoBoardProps {
  initialDate?: string;
  onClose(): void;
  onEdit(todo: Todo): void;
  onAdd(date?: string): void;
}

type TodoFilter = 'all' | 'open' | 'done';
type TodoState = 'done' | 'overdue' | 'active' | 'upcoming' | 'today';

const COPY: Record<ThemeId, {
  eyebrow: string;
  lede: string;
  focusLabel: string;
  focusHint: string;
  filters: Record<TodoFilter, string>;
  add: string;
  empty: string;
  emptyHint: string;
  done: string;
  overdue: string;
  ongoing: string;
  startsToday: string;
  oneDay: string;
  allDay: string;
  remind: string;
  cared: string;
  countLabel: string;
  completeAria: string;
  doneTitle: string;
  reopenTitle: string;
}> = {
  chinese: {
    eyebrow: '日课 · 行事别卷',
    lede: '从一时一日到一段时日，所要做的事都在这里排开。行所当行，止所当止；做完一件，便留一枚收束的印记。',
    focusLabel: '只看这一日',
    focusHint: '由日记翻到这一日，只留下这天要做的事。',
    filters: { all: '全部日课', open: '尚未做完', done: '已经做完' },
    add: '记一件日课',
    empty: '这一卷还空着',
    emptyHint: '把要做的事放进来，从一小步开始；轻重缓急，各得其时。',
    done: '已收束',
    overdue: '已过安排，尚待收束',
    ongoing: '已行 {n} 日',
    startsToday: '今日始',
    oneDay: '只此一日',
    allDay: '全天',
    remind: '有提醒',
    cared: '特别关心',
    countLabel: '件日课',
    completeAria: '完成日课：{title}',
    doneTitle: '已做完，点一下可重新打开',
    reopenTitle: '点一下收束这件日课'
  },
  greek: {
    eyebrow: '当行 · 实践别卷',
    lede: '从此刻到一段时日，值得去做的事都在这里排开。思而后行，行而后成；完成一件，便是在世上留下一次实践。',
    focusLabel: '只看这一日',
    focusHint: '由省察之页翻到这一日，只留下这天要做的事。',
    filters: { all: '全部当行', open: '尚待实践', done: '已经完成' },
    add: '记一件当行之事',
    empty: '这一卷还空着',
    emptyHint: '放一件值得去做的事进来。分辨何为当行，然后让双手去完成它。',
    done: '已践行',
    overdue: '过时未行，仍可实践',
    ongoing: '已行 {n} 日',
    startsToday: '今日开始',
    oneDay: '只此一日',
    allDay: '全日',
    remind: '有提醒',
    cared: '系念',
    countLabel: '件当行之事',
    completeAria: '完成当行之事：{title}',
    doneTitle: '已经完成，点一下可重新打开',
    reopenTitle: '点一下完成这件当行之事'
  }
};

function stateOf(todo: Todo, today: string): TodoState {
  if (todo.completed) return 'done';
  if (todo.endDate < today) return 'overdue';
  if (todo.startDate === today) return 'today';
  if (todo.startDate < today) return 'active';
  return 'upcoming';
}

function shortDate(iso: string): string {
  const parts = parseIsoParts(iso);
  return parts ? `${parts.month} 月 ${parts.day} 日` : iso;
}

function rangeOf(todo: Todo, copy: (typeof COPY)[ThemeId]): string {
  if (todo.startDate === todo.endDate) {
    const time = !todo.allDay && todo.startTime ? ` · ${todo.startTime}${todo.endTime ? `–${todo.endTime}` : ''}` : '';
    return `${shortDate(todo.startDate)}${time}`;
  }
  return `${shortDate(todo.startDate)} — ${shortDate(todo.endDate)} · ${fillCopy('共 {n} 日', { n: daysBetween(todo.startDate, todo.endDate) + 1 })}`;
}

export default function TodoBoard({ initialDate, onClose, onEdit, onAdd }: TodoBoardProps) {
  const ui = useUi();
  const { snapshot, today } = ui;
  const theme = ui.bootstrap.settings.theme;
  const voice = VOICE[theme];
  const copy = COPY[theme];
  const peopleById = useMemo(() => new Map(snapshot.people.map((person) => [person.id, person])), [snapshot.people]);
  const [focus, setFocus] = useState(initialDate ?? '');
  const [filter, setFilter] = useState<TodoFilter>('all');

  const rows = useMemo(() => {
    if (focus) {
      const items = todosOnDate(snapshot.todos, focus);
      return [...items].sort((a, b) => Number(a.completed) - Number(b.completed) || (a.startTime ?? '').localeCompare(b.startTime ?? '') || a.title.localeCompare(b.title));
    }
    return [...snapshot.todos].sort((a, b) => {
      if (a.completed !== b.completed) return Number(a.completed) - Number(b.completed);
      if (a.completed) return (b.completedAt ?? b.endDate).localeCompare(a.completedAt ?? a.endDate);
      return a.endDate.localeCompare(b.endDate) || a.startDate.localeCompare(b.startDate) || a.title.localeCompare(b.title);
    });
  }, [snapshot.todos, focus]);

  const counts: Record<TodoFilter, number> = {
    all: rows.length,
    open: rows.filter((todo) => !todo.completed).length,
    done: rows.filter((todo) => todo.completed).length
  };
  const visible = filter === 'all' ? rows : rows.filter((todo) => filter === 'done' ? todo.completed : !todo.completed);
  const filters: TodoFilter[] = ['all', 'open', 'done'];
  const toggle = (todo: Todo) => {
    void ui.commitSnapshot(window.suishi.todo.toggle(todo.id, !todo.completed));
  };

  return (
    <Modal title={voice.header.todos} eyebrow={copy.eyebrow} size="xl" onClose={onClose} className="overview-modal">
      <div className={`overview-board todo-board theme-${theme}`} aria-label={voice.header.todos}>
        <header className="overview-hero">
          <div className="overview-hero-copy">
            <span className="overview-seal" aria-hidden="true">{theme === 'chinese' ? '行' : '行'}</span>
            <div>
              <p className="overview-eyebrow">{copy.eyebrow}</p>
              <h3>{voice.header.todosTitle}</h3>
              <p className="overview-lede">{copy.lede}</p>
            </div>
          </div>
          <button type="button" className="btn btn-primary overview-add" onClick={() => onAdd(focus || undefined)}>
            <PlusCircle size={15} /> {copy.add}
          </button>
        </header>

        <div className="overview-tools">
          <div className="overview-filters" role="group" aria-label={copy.filters.all}>
            {filters.map((id) => (
              <button key={id} type="button" className={cx('overview-filter', filter === id && 'is-active')} aria-pressed={filter === id} onClick={() => setFilter(id)}>
                {copy.filters[id]}<span>{counts[id]}</span>
              </button>
            ))}
          </div>
          <div className="overview-date-tools">
            <label className="overview-date-input">
              <CalendarDays size={14} />
              <span>{copy.focusLabel}</span>
              <input type="date" value={focus} onChange={(event) => setFocus(event.target.value)} aria-label={copy.focusLabel} />
            </label>
            {focus && <button type="button" className="text-btn overview-clear-date" onClick={() => setFocus('')}>{copy.filters.all}</button>}
          </div>
        </div>
        {focus && <p className="overview-focus-hint"><span>{shortDate(focus)}</span>{copy.focusHint}</p>}

        {visible.length === 0 ? (
          <div className="overview-empty">
            <span aria-hidden="true">{theme === 'chinese' ? '行' : '行'}</span>
            <strong>{copy.empty}</strong>
            <p>{copy.emptyHint}</p>
          </div>
        ) : (
          <div className="todo-roll">
            {visible.map((todo) => {
              const state = stateOf(todo, today);
              const people = snapshot.people.filter((person) => todo.carePersonIds.includes(person.id)).map((person) => person.name);
              const careMark = todoCareMark(todo, peopleById, careFallback(snapshot.meta));
              const stateLabel = state === 'done' ? copy.done : state === 'overdue' ? copy.overdue : state === 'today' ? copy.startsToday : state === 'active' ? fillCopy(copy.ongoing, { n: daysBetween(todo.startDate, today) + 1 }) : formatRelativeDay(today, todo.startDate);
              return (
                <article key={todo.id} className={cx('todo-roll-card', `state-${state}`, todo.completed && 'is-done', careMark && 'is-cared')}>
                  <button
                    type="button"
                    className="todo-roll-check"
                    role="checkbox"
                    aria-checked={todo.completed}
                    aria-label={fillCopy(copy.completeAria, { title: todo.title })}
                    disabled={ui.busy}
                    onClick={() => toggle(todo)}
                    title={todo.completed ? copy.doneTitle : copy.reopenTitle}
                  >
                    {todo.completed && <Check size={14} strokeWidth={2.4} />}
                  </button>
                  <div className="overview-card-main">
                    <div className="overview-card-title-row">
                      <span className={cx('overview-kind-pill', `state-${state}`)}>{stateLabel}</span>
                      {careMark && <span className="todo-roll-cared"><CareGlyph icon={careMark.icon} size={11} /> {careMark.label}</span>}
                      {todo.virtuePath && todo.virtueElement && <VirtueTagChip theme={theme} domain="todo" path={todo.virtuePath} element={todo.virtueElement} scene={todo.virtueScene} />}
                      {todo.reminderEnabled && <span className="todo-roll-remind" title={copy.remind}><Clock3 size={12} /> {copy.remind}</span>}
                    </div>
                    <h3>{todo.title}</h3>
                    <p className={cx('overview-meta', 'todo-roll-meta')}>
                      <span>{rangeOf(todo, copy)}</span>
                      <i />
                      <span>{todo.allDay ? copy.allDay : (todo.startTime ?? '') + (todo.endTime ? `–${todo.endTime}` : '')}</span>
                    </p>
                    {people.length > 0 && <p className="overview-linked">{fillCopy(voice.day.relatedTo, { names: people.join('、') })}</p>}
                    {todo.note && <p className="overview-note">{todo.note}</p>}
                  </div>
                  <div className="overview-card-tools">
                    <button type="button" className="mini-icon" onClick={() => onEdit(todo)} aria-label={`${voice.day.editTodo}：${todo.title}`} title={voice.day.editTodo}>
                      <Pencil size={14} />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}
