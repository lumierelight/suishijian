import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronLeft, ChevronRight, Heart, Maximize2 } from 'lucide-react';
import { getDayInfo } from '../../shared/calendar';
import {
  addDays,
  chineseYear,
  monthGrid,
  parseIsoParts,
  shiftMonth,
  WEEKDAY_SHORT
} from '../../shared/date';
import { occasionsOnDate, todosOnDate } from '../../shared/recurrence';
import type { Group, Person, VaultSnapshot } from '../../shared/types';
import { cx, useUi } from '../ui';
import { ELEMENT_LABEL, VOICE, seasonalContextFor } from '../themeCulture';
import { careFallback, occasionCareMark, todoCareMark, type CareMark } from '../../shared/care';

const MONTH_NAMES = Array.from({ length: 12 }, (_, index) => `${index + 1} 月`);

interface CalendarPanelProps {
  viewYear: number;
  viewMonth: number;
  selectedDate: string;
  today: string;
  snapshot: VaultSnapshot;
  onSelect(iso: string): void;
  onMonthChange(year: number, month: number): void;
  onOpenDay(): void;
}

function colorForOccasion(
  personId: string | null,
  peopleById: Map<string, Person>,
  groupsById: Map<string, Group>
): string {
  if (!personId) return '#9a8870';
  const person = peopleById.get(personId);
  if (!person) return '#9a8870';
  return groupsById.get(person.groupId)?.color ?? '#9a8870';
}

export default function CalendarPanel({
  viewYear,
  viewMonth,
  selectedDate,
  today,
  snapshot,
  onSelect,
  onMonthChange,
  onOpenDay
}: CalendarPanelProps) {
  const ui = useUi();
  const theme = ui.bootstrap.settings.theme;
  const voice = VOICE[theme];
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(viewYear);
  const pickerRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  const peopleById = useMemo(() => new Map(snapshot.people.map((person) => [person.id, person])), [snapshot.people]);
  const groupsById = useMemo(() => new Map(snapshot.groups.map((group) => [group.id, group])), [snapshot.groups]);
  const diaryDates = useMemo(() => new Set(snapshot.diary.map((entry) => entry.date)), [snapshot.diary]);

  const days = useMemo(
    () =>
      monthGrid(viewYear, viewMonth).map((iso) => ({
        iso,
        info: getDayInfo(iso),
        occurrences: occasionsOnDate(snapshot.occasions, iso),
        todos: todosOnDate(snapshot.todos, iso),
        hasDiary: diaryDates.has(iso),
        inMonth: parseIsoParts(iso)?.month === viewMonth
      })),
    [viewYear, viewMonth, snapshot.occasions, snapshot.todos, diaryDates]
  );

  const sample = days.find((day) => day.inMonth)?.info;
  const monthTitle = sample?.lunar ? `${sample.lunar.ganzhi}年 · ${sample.lunar.monthInChinese}月` : '月历';
  const monthJieQi = days
    .filter((day) => day.inMonth && day.info?.jieQi)
    .map((day) => `${day.info!.jieQi} · ${day.info!.day} 日`)
    .join('　');

  useEffect(() => {
    if (!pickerOpen) return;
    const onDown = (event: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(event.target as Node)) setPickerOpen(false);
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setPickerOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [pickerOpen]);

  const prev = shiftMonth(viewYear, viewMonth, -1);
  const next = shiftMonth(viewYear, viewMonth, 1);
  const canPrev = prev.year >= 1900;
  const canNext = next.year <= 2100;
  const goMonth = (delta: number) => {
    const target = shiftMonth(viewYear, viewMonth, delta);
    if (target.year >= 1900 && target.year <= 2100) onMonthChange(target.year, target.month);
  };

  const handleArrow = (event: KeyboardEvent<HTMLButtonElement>, iso: string) => {
    let delta = 0;
    if (event.key === 'ArrowLeft') delta = -1;
    else if (event.key === 'ArrowRight') delta = 1;
    else if (event.key === 'ArrowUp') delta = -7;
    else if (event.key === 'ArrowDown') delta = 7;
    if (!delta) return;
    event.preventDefault();
    const target = addDays(iso, delta);
    const parts = parseIsoParts(target);
    if (!parts || parts.year < 1900 || parts.year > 2100) return;
    onSelect(target);
    window.setTimeout(() => {
      gridRef.current?.querySelector<HTMLButtonElement>(`[data-date="${target}"]`)?.focus();
    }, 30);
  };

  const pickMonth = (month: number) => {
    onMonthChange(pickerYear, month);
    setPickerOpen(false);
  };

  return (
    <section className="calendar-card paper-card" aria-label={voice.calendar.eyebrow}>
      <div className="calendar-head">
        <div className="month-heading">
          <span className="month-eyebrow">{voice.calendar.eyebrow}</span>
          <h1 className="month-title">
            <span>{monthTitle}</span>
            <span className="month-year">{chineseYear(viewYear)}年</span>
          </h1>
          {monthJieQi && <div className="month-term">{monthJieQi}</div>}
        </div>
        <div className="month-controls">
          <button
            className="round-btn"
            onClick={() => goMonth(-1)}
            disabled={!canPrev}
            aria-label={voice.calendar.previous}
            title={voice.calendar.previous}
          >
            <ChevronLeft size={19} strokeWidth={1.6} />
          </button>
          <div className="month-picker-wrap" ref={pickerRef}>
            <button
              className="month-now"
              onClick={() => {
                setPickerYear(viewYear);
                setPickerOpen((open) => !open);
              }}
              aria-expanded={pickerOpen}
              aria-haspopup="dialog"
              title={voice.calendar.monthPicker}
            >
              <span>{viewYear} 年</span>
              <span className="month-now-sep" />
              <span>{viewMonth} 月</span>
            </button>
            {pickerOpen && (
              <div className="month-picker" role="dialog" aria-label={voice.calendar.monthPicker}>
                <div className="month-picker-head">
                  <span>{voice.calendar.monthPicker}</span>
                  <select
                    aria-label={voice.calendar.monthPicker}
                    value={pickerYear}
                    onChange={(event) => setPickerYear(Number(event.target.value))}
                  >
                    {Array.from({ length: 201 }, (_, index) => 1900 + index).map((year) => (
                      <option key={year} value={year}>
                        {year} 年
                      </option>
                    ))}
                  </select>
                </div>
                <div className="month-grid-picker">
                  {MONTH_NAMES.map((name, index) => (
                    <button
                      key={name}
                      className={cx(
                        'month-choice',
                        pickerYear === viewYear && index + 1 === viewMonth && 'active'
                      )}
                      onClick={() => pickMonth(index + 1)}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <button
            className="round-btn"
            onClick={() => goMonth(1)}
            disabled={!canNext}
            aria-label={voice.calendar.next}
            title={voice.calendar.next}
          >
            <ChevronRight size={19} strokeWidth={1.6} />
          </button>
        </div>
      </div>

      <div className="week-row" aria-hidden="true">
          {WEEKDAY_SHORT.map((name, index) => (
          <span key={name} className={cx(index >= 5 && 'weekend')}>
            {name}
          </span>
        ))}
      </div>

      <div
        key={`grid-${viewYear}-${viewMonth}`}
        className="calendar-grid"
        ref={gridRef}
        role="grid"
        aria-label={`${viewYear}年${viewMonth}月`}
        style={{ ['--weeks' as string]: days.length / 7 }}
      >
        {days.map((day) => {
          if (!day.info) return <span key={day.iso} className="day-cell is-disabled" />;
          const {
            iso,
            info,
            occurrences,
            todos,
            hasDiary,
            inMonth
          } = day;
          const isSelected = iso === selectedDate;
          const isToday = iso === today;
          const daySeason = seasonalContextFor(iso, theme);
          const dots = occurrences.map((occurrence) => ({
            title: occurrence.occasion.title,
            color: colorForOccasion(occurrence.occasion.personId ?? occurrence.occasion.personIds[0] ?? null, peopleById, groupsById)
          }));
          const careDefault = careFallback(snapshot.meta);
          const dayCareMarks = [
            ...occurrences.map((occurrence) => occasionCareMark(occurrence.occasion, peopleById, careDefault)),
            ...todos.filter((todo) => !todo.completed).map((todo) => todoCareMark(todo, peopleById, careDefault))
          ].filter((mark): mark is CareMark => Boolean(mark));
          const isCared = dayCareMarks.length > 0;
          const careLabels = [...new Set(dayCareMarks.map((mark) => mark.label))].join('、');
          const shownDots = dots.slice(0, 3);
          const extraDots = dots.length - shownDots.length;
          const outsideSupported = info.year < 1900 || info.year > 2100;
          const label = `${info.year}年${info.month}月${info.day}日 ${info.weekdayName}` +
            `${info.label ? ` · ${info.label}` : ''}` +
            `，${daySeason.phase.name}当令` +
            `${dots.length ? `，${dots.length} ${voice.kinds.other}` : ''}${todos.length ? `，${todos.length} ${voice.calendar.legendTodo}` : ''}` +
            `${isCared ? `，${careLabels}` : ''}${hasDiary ? `，${voice.calendar.legendDiary}` : ''}`;
          const festival = info.isFestival || info.jieQi;
          return (
            <button
              key={iso}
              type="button"
              data-date={iso}
              className={cx(
                'day-cell',
                !inMonth && 'is-outside',
                isSelected && 'is-selected',
                isToday && 'is-today',
                info.weekday >= 5 && 'is-weekend',
                isCared && 'is-cared',
                hasDiary && 'has-diary',
                `element-${daySeason.phaseKey}`,
                outsideSupported && 'is-disabled'
              )}
              disabled={outsideSupported}
              onClick={() => onSelect(iso)}
              onDoubleClick={() => {
                onSelect(iso);
                onOpenDay();
              }}
              onKeyDown={(event) => handleArrow(event, iso)}
              aria-pressed={isSelected}
              aria-current={isToday ? 'date' : undefined}
              aria-label={label}
              title={`${dots.length ? dots.map((dot) => dot.title).join('、') : ''}${dots.length && todos.length ? '；' : ''}${todos.length ? `${todos.length} ${voice.calendar.legendTodo}` : ''}${!dots.length && !todos.length ? voice.calendar.expand : ''}`}
            >
              <span className="cell-top">
                <span className="cell-solar">{info.day}</span>
                {info.label && (
                  <span className={cx('cell-label', festival && 'is-festival', info.jieQi && !info.isFestival && 'is-term')}>
                    {info.label}
                  </span>
                )}
              </span>
              <span className="cell-bottom">
                <span className="cell-dots" aria-hidden="true">
                  {shownDots.map((dot, index) => (
                    <span key={index} className="event-dot" style={{ backgroundColor: dot.color }} />
                  ))}
                  {extraDots > 0 && <span className="dot-more">+{extraDots}</span>}
                </span>
                <span
                  className="cell-element"
                  aria-hidden="true"
          title={`${daySeason.phase.name}当令 · ${daySeason.phase.companion}`}
                >
                  {daySeason.phase.mark}
                  <span className="sr-only">{ELEMENT_LABEL[daySeason.phaseKey]}当令</span>
                </span>
                {todos.length > 0 && (
                  <span className={cx('todo-ink', todos.every((todo) => todo.completed) && 'done')} aria-hidden="true">
                    {theme === 'greek' ? '行' : '课'}<span>{todos.length}</span>
                  </span>
                )}
              </span>
              {isToday && <span className="today-mark">{voice.calendar.today}</span>}
              {isCared && <span className="care-mark" aria-hidden="true"><Heart size={12} strokeWidth={1.8} fill="currentColor" /></span>}
              {hasDiary && <span className="diary-mark" aria-hidden="true" title={voice.calendar.legendDiary} />}
            </button>
          );
        })}
      </div>

      <div className="calendar-foot">
        <div className="legend" aria-label={voice.calendar.phaseAria}>
          {snapshot.groups.map((group) => (
            <span key={group.id} className="legend-item">
              <i style={{ backgroundColor: group.color }} />{group.name}
            </span>
          ))}
          <span className="legend-sep" />
          <span className="legend-item"><i className="legend-unlinked" />{voice.calendar.legendDiary}</span>
          <span className="legend-item legend-todo">{voice.calendar.legendTodo}</span>
        </div>
        <button className="expand-hint" onClick={onOpenDay} title={voice.calendar.expand}>
          <Maximize2 size={13} strokeWidth={1.6} />
          {voice.calendar.expand}
        </button>
      </div>
    </section>
  );
}
