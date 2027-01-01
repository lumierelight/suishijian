import { useEffect, useMemo, useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, Heart, Pin, PinOff, X } from 'lucide-react';
import { getDayInfo } from '../shared/calendar';
import { monthGrid, parseIsoParts, shiftMonth, todayIso, WEEKDAY_SHORT, formatChineseDate } from '../shared/date';
import { occasionsOnDate, todosOnDate } from '../shared/recurrence';
import { seasonalContextFor, VOICE, WIDGET_EXTRA } from '../shared/themeWorld';
import type { Bootstrap, Group, Person, VaultSnapshot } from '../shared/types';
import { careFallback, occasionCareMark, todoCareMark, type CareMark } from '../shared/care';
import { CareGlyph } from './components/CareGlyph';

function groupColor(personId: string | null, people: Map<string, Person>, groups: Map<string, Group>): string {
  if (!personId) return '#9b8a72';
  const person = people.get(personId);
  return (person && groups.get(person.groupId)?.color) || '#9b8a72';
}

function miniMonthGrid(year: number, month: number): string[] {
  return monthGrid(year, month);
}

export default function AppWidget() {
  const [boot, setBoot] = useState<Bootstrap | null>(null);
  const [snapshot, setSnapshot] = useState<VaultSnapshot | null>(null);
  const [nowIso, setNowIso] = useState(todayIso());
  const initial = parseIsoParts(nowIso)!;
  const [view, setView] = useState({ year: initial.year, month: initial.month });
  const [selected, setSelected] = useState(nowIso);

  useEffect(() => {
    let live = true;
    void window.suishi.bootstrap().then((data) => {
      if (!live) return;
      setBoot(data);
      setSnapshot(data.vault);
    });
    const offVault = window.suishi.onVaultChanged((next) => setSnapshot(next));
    const offSettings = window.suishi.onSettingsChanged((settings) => setBoot((old) => old ? { ...old, settings } : old));
    const timer = window.setInterval(() => setNowIso(todayIso()), 60_000);
    return () => {
      live = false;
      offVault();
      offSettings();
      window.clearInterval(timer);
    };
  }, []);

  const snapshotSafe = snapshot;
  const days = useMemo(() => miniMonthGrid(view.year, view.month), [view]);
  const peopleById = useMemo(() => new Map((snapshotSafe?.people ?? []).map((person) => [person.id, person])), [snapshotSafe]);
  const groupsById = useMemo(() => new Map((snapshotSafe?.groups ?? []).map((group) => [group.id, group])), [snapshotSafe]);
  const diaryDates = useMemo(() => new Set((snapshotSafe?.diary ?? []).map((entry) => entry.date)), [snapshotSafe]);

  const selectedInfo = getDayInfo(selected);
  const selectedOccasions = snapshotSafe ? occasionsOnDate(snapshotSafe.occasions, selected) : [];
  const selectedTodos = snapshotSafe ? todosOnDate(snapshotSafe.todos, selected) : [];
  const parts = parseIsoParts(selected);
  const careDefault = careFallback(snapshotSafe?.meta);
  const selectedCareMarks = [
    ...selectedOccasions.map((entry) => occasionCareMark(entry.occasion, peopleById, careDefault)),
    ...selectedTodos.filter((todo) => !todo.completed).map((todo) => todoCareMark(todo, peopleById, careDefault))
  ].filter((mark): mark is CareMark => Boolean(mark));
  const primarySelectedMark = selectedCareMarks[0] ?? null;
  const hasDiary = diaryDates.has(selected);
  const theme = boot?.settings.theme ?? 'chinese';
  const voice = VOICE[theme];
  const extra = WIDGET_EXTRA[theme];
  const MONTHS = extra.months;
  const pinned = boot?.settings.widgetPinned ?? false;
  const careName = primarySelectedMark?.label ?? snapshotSafe?.meta.careLabel ?? voice.people.careNameDefault;

  const goMonth = (delta: number) => {
    const target = shiftMonth(view.year, view.month, delta);
    if (target.year < 1900 || target.year > 2100) return;
    setView(target);
    const daysInMonth = new Date(target.year, target.month, 0).getDate();
    const day = Math.min(parts?.day ?? 1, daysInMonth);
    setSelected(`${target.year}-${String(target.month).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
  };

  const goToday = () => {
    const iso = todayIso();
    const p = parseIsoParts(iso)!;
    setNowIso(iso);
    setView({ year: p.year, month: p.month });
    setSelected(iso);
  };

  const togglePin = async () => {
    if (!boot) return;
    const next = await window.suishi.settings.update({ widgetPinned: !pinned });
    setBoot(next);
  };
  const closeWidget = () => void window.suishi.settings.update({ widgetOpen: false });
  const openMain = (iso = selected) => void window.suishi.widget.openMain(iso);

  return (
    <div className={`widget-root widget-${theme}`}>
      <section className={`widget-shell widget-shell-${theme}`} aria-label={voice.widget.aria}>
        <header className="widget-head widget-drag">
        <div className="widget-brand"><span className={`widget-seal widget-seal-${theme}`}>岁</span><span>{voice.widget.brand}</span><span className="widget-sub">{voice.widget.kicker}</span></div>
          <div className="widget-window-actions">
            <button type="button" className={`widget-icon-btn ${pinned ? 'is-on' : ''}`} onClick={() => void togglePin()} title={pinned ? extra.unpin : voice.widget.pin} aria-label={pinned ? extra.unpin : voice.widget.pin}>{pinned ? <PinOff size={14} /> : <Pin size={14} />}</button>
            <button type="button" className="widget-icon-btn" onClick={closeWidget} title={voice.widget.close} aria-label={voice.widget.close}><X size={15} /></button>
          </div>
        </header>

        {!boot ? (
          <div className="widget-empty">{extra.loading}</div>
        ) : !snapshotSafe ? (
          <div className="widget-empty">{extra.noVault}<button type="button" className="widget-link" onClick={() => openMain()}>{extra.openApp}</button></div>
        ) : (
          <>
            <div className="widget-hero">
              <button type="button" className="widget-today" onClick={goToday} title={extra.backToday}>{voice.widget.today}</button>
              <div className="widget-hero-date">
                <div className="widget-hero-main"><strong>{String(parts?.day).padStart(2, '0')}</strong><span>{MONTHS[(parts?.month ?? 1) - 1]}<small>{parts?.year} · {selectedInfo?.weekdayName}</small></span></div>
                <div className="widget-hero-lunar">{selectedInfo?.label}{selectedInfo?.lunar?.ganzhi ? ` · ${selectedInfo.lunar.ganzhi}年 ${selectedInfo.lunar.monthInChinese}月${selectedInfo.lunar.dayInChinese}` : ''}</div>
              </div>
              <div className="widget-hero-tags">
                {primarySelectedMark && <span className="widget-tag-cared"><CareGlyph icon={primarySelectedMark.icon} size={11} /> {primarySelectedMark.label}</span>}
                {hasDiary && <span className="widget-tag-diary">{extra.diaryBadge}</span>}
              </div>
            </div>

            <div className="widget-month-bar">
              <button type="button" className="widget-icon-btn" onClick={() => goMonth(-1)} aria-label={voice.widget.prev}><ChevronLeft size={16} /></button>
              <span>{extra.monthLabel.replace('{year}', String(view.year)).replace('{month}', MONTHS[view.month - 1])}</span>
              <button type="button" className="widget-icon-btn" onClick={() => goMonth(1)} aria-label={voice.widget.next}><ChevronRight size={16} /></button>
            </div>

            <div className="widget-weekdays" aria-hidden="true">
        {WEEKDAY_SHORT.map((label) => <span key={label}>{label}</span>)}
            </div>
            <div className="widget-grid">
              {days.map((iso) => {
                const info = getDayInfo(iso);
                const p = parseIsoParts(iso)!;
                const seasonal = seasonalContextFor(iso, theme);
                const occasions = occasionsOnDate(snapshotSafe.occasions, iso);
                const todos = todosOnDate(snapshotSafe.todos, iso);
                const dayCareMarks = [
                  ...occasions.map((entry) => occasionCareMark(entry.occasion, peopleById, careDefault)),
                  ...todos.filter((todo) => !todo.completed).map((todo) => todoCareMark(todo, peopleById, careDefault))
                ].filter((mark): mark is CareMark => Boolean(mark));
                const cared = dayCareMarks.length > 0;
                const careLabels = [...new Set(dayCareMarks.map((mark) => mark.label))].join('、');
                const dots = occasions.slice(0, 3).map((entry) => ({
                  key: entry.occasion.id,
                  color: groupColor(entry.occasion.personId ?? entry.occasion.personIds[0] ?? null, peopleById, groupsById)
                }));
                return (
                  <button
                    type="button"
                    key={iso}
                    className={`widget-day ${p.month !== view.month ? 'is-dim' : ''} ${iso === selected ? 'is-selected' : ''} ${cared ? 'is-cared' : ''} ${iso === nowIso ? 'is-today' : ''} ${diaryDates.has(iso) ? 'has-diary' : ''}`}
                    onClick={() => setSelected(iso)}
                    onDoubleClick={() => openMain(iso)}
                    aria-label={extra.dayAria
                      .replace('{date}', theme === 'greek' ? `${p.year}年${p.month}月${p.day}日` : formatChineseDate(iso))
                      .replace('{festival}', info?.label || '')
                      .replace('{care}', cared ? careLabels : '')
                      .replace('，，', '，').replace(/，$/, '') + `，${voice.calendar.phaseAria}${seasonal.phase.name}`}
                    aria-pressed={iso === selected}
                  >
                    <span className="widget-day-number">{p.day}</span>
                    <span className="widget-day-label">{info?.label}</span>
                    <span className="widget-day-element" aria-hidden="true">{seasonal.phase.mark}</span>
                    <span className="widget-day-dots">{dots.map((dot) => <i key={dot.key} style={{ background: dot.color }} />)}{todos.length > 0 && <i className="todo-dot" />}</span>
                    {cared && <Heart className="widget-care-heart" size={9} fill="currentColor" />}
                  </button>
                );
              })}
            </div>

            <div className="widget-day-detail">
              <div className="widget-detail-title"><span>{extra.detailTitle}</span><small>{selectedInfo?.weekdayName} · {selectedInfo?.solarFestivals?.[0] || selectedInfo?.jieQi || selectedInfo?.lunarFestivals?.[0] || selectedInfo?.label}</small></div>
              {selectedOccasions.length === 0 && selectedTodos.length === 0 && !hasDiary && <div className="widget-quiet">{voice.widget.emptyTitle}</div>}
              {selectedOccasions.slice(0, 2).map((entry) => <div className="widget-detail-line" key={entry.occasion.id}><i style={{ background: groupColor(entry.occasion.personId ?? entry.occasion.personIds[0] ?? null, peopleById, groupsById) }} /><span>{entry.occasion.title}</span></div>)}
              {selectedTodos.slice(0, 2).map((todo) => <div className={`widget-detail-line widget-todo ${todo.completed ? 'is-done' : ''}`} key={todo.id}><i className="todo-dot" /><span>{todo.title}</span></div>)}
              {hasDiary && <div className="widget-detail-line widget-diary"><BookOpen size={11} /><span>{voice.widget.diaryExists}</span></div>}
            </div>

            <footer className="widget-foot">
              <span>{voice.widget.footer}</span>
              <button type="button" className="widget-open" onClick={() => openMain(selected)}><BookOpen size={13} /> {voice.widget.open}</button>
            </footer>
          </>
        )}
      </section>
    </div>
  );
}
