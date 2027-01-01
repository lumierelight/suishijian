import { useMemo, useState } from 'react';
import { CalendarDays, Clock, Pencil, PlusCircle } from 'lucide-react';
import type { Occasion, OccasionKind, ThemeId } from '../../shared/types';
import { getDayInfo, lunarToSolar } from '../../shared/calendar';
import { daysBetween, formatRelativeDay, isoWeekdayName, parseIsoParts, toIso } from '../../shared/date';
import { nextOccurrence, occasionsOnDate, type OccasionOccurrence } from '../../shared/recurrence';
import { VOICE, fillCopy } from '../themeCulture';
import { Modal, cx, useUi } from '../ui';
import { VirtueTagChip } from './VirtueTagChip';
import { domainForOccasionKind } from '../../shared/virtue';

interface OccasionBoardProps {
  initialDate?: string;
  onClose(): void;
  onEdit(occasion: Occasion): void;
  onAdd(date?: string): void;
}

type KindFilter = 'all' | OccasionKind;

const COPY: Record<ThemeId, {
  eyebrow: string;
  lede: string;
  focusLabel: string;
  focusHint: string;
  all: string;
  clear: string;
  empty: string;
  emptyHint: string;
  past: string;
  upcoming: string;
  add: string;
  count: string;
}> = {
  chinese: {
    eyebrow: '念念 · 日子别卷',
    lede: '把将要到来的寿辰、追念与旧事排成一线。长日有期，念念不忘，必在月历之外各有一席。',
    focusLabel: '只看这一日',
    focusHint: '由日记翻到这一日，只留下这天的念念。',
    all: '全部纪念',
    clear: '看全部日子',
    empty: '这一卷还空着',
    emptyHint: '把值得记住的人、日子或一件事写进来，下一次它会在月历上亮起。',
    past: '赴过的一页',
    upcoming: '将要到来的日子',
    add: '添一件纪念',
    count: '件念念不忘'
  },
  greek: {
    eyebrow: '记忆 · 时间别卷',
    lede: '把将要到来的诞辰、追念与共有旧事排成一条时间线。记得使逝去的时间仍有形状。',
    focusLabel: '只看这一日',
    focusHint: '由省察之页翻到这一日，只留下这天的记忆。',
    all: '全部记忆',
    clear: '看全部日子',
    empty: '这一卷还空着',
    emptyHint: '把值得记住的人、日子或一件事写进来，下一次它会在时序上亮起。',
    past: '已经走过的日子',
    upcoming: '将要到来的日子',
    add: '添一件记忆',
    count: '件被记得的事'
  }
};

/** 公历年月日只用于跨度计算；农历或 BCE 等边缘输入不在这里臆测。 */
function anchorIso(occasion: Occasion): string | null {
  if (occasion.year === null || occasion.year < 1 || occasion.year > 2100) return null;
  if (occasion.calendar === 'solar') return toIso(occasion.year, occasion.month, occasion.day);
  return lunarToSolar(occasion.year, occasion.month, occasion.day, occasion.lunarLeap);
}

function spanText(occasion: Occasion, occurrence: OccasionOccurrence | null): string {
  if (occasion.recurrence === 'once') return '仅此一日';
  if (occasion.year === null) return '年年此日';
  const anchor = anchorIso(occasion);
  const days = anchor && occurrence && occurrence.occurrenceDate >= anchor
    ? daysBetween(anchor, occurrence.occurrenceDate)
    : null;
  const from = occasion.kind === 'birthday' ? `始于 ${occasion.year} 年的初度` : `始于 ${occasion.year} 年`;
  return days !== null ? `${from} · 已走过 ${days.toLocaleString('zh-CN')} 天` : from;
}

function initialDateOf(occasion: Occasion): string {
  return anchorIso(occasion) ?? '0001-01-01';
}

export default function OccasionBoard({ initialDate, onClose, onEdit, onAdd }: OccasionBoardProps) {
  const ui = useUi();
  const { snapshot, today } = ui;
  const theme = ui.bootstrap.settings.theme;
  const voice = VOICE[theme];
  const copy = COPY[theme];
  const [focus, setFocus] = useState(initialDate ?? '');
  const [kind, setKind] = useState<KindFilter>('all');

  const rows = useMemo(() => {
    const list: { occasion: Occasion; next: OccasionOccurrence | null; date: string; relative: string }[] = [];
    if (focus) {
      for (const occurrence of occasionsOnDate(snapshot.occasions, focus)) {
        list.push({
          occasion: occurrence.occasion,
          next: occurrence,
          date: focus,
          relative: formatRelativeDay(today, focus)
        });
      }
      return list;
    }
    const upcoming: typeof list = [];
    const past: typeof list = [];
    for (const occasion of snapshot.occasions) {
      const next = nextOccurrence(occasion, today);
      if (next) {
        upcoming.push({ occasion, next, date: next.occurrenceDate, relative: formatRelativeDay(today, next.occurrenceDate) });
      } else {
        past.push({ occasion, next: null, date: initialDateOf(occasion), relative: '已过去的单日' });
      }
    }
    upcoming.sort((a, b) => a.date.localeCompare(b.date) || a.occasion.title.localeCompare(b.occasion.title));
    past.sort((a, b) => b.date.localeCompare(a.date));
    return [...upcoming, ...past];
  }, [snapshot.occasions, focus, today]);

  const visible = kind === 'all' ? rows : rows.filter((row) => row.occasion.kind === kind);
  const counts: Record<KindFilter, number> = {
    all: rows.length,
    birthday: rows.filter((row) => row.occasion.kind === 'birthday').length,
    memorial: rows.filter((row) => row.occasion.kind === 'memorial').length,
    other: rows.filter((row) => row.occasion.kind === 'other').length
  };
  const filters: { id: KindFilter; label: string }[] = [
    { id: 'all', label: copy.all },
    { id: 'birthday', label: voice.kinds.birthday },
    { id: 'memorial', label: voice.kinds.memorial },
    { id: 'other', label: voice.kinds.other }
  ];
  const peopleNames = (occasion: Occasion) => {
    const ids = occasion.personIds?.length ? occasion.personIds : occasion.personId ? [occasion.personId] : [];
    const names = ids.map((id) => snapshot.people.find((person) => person.id === id)?.name).filter(Boolean) as string[];
    return names.length ? fillCopy(voice.day.relatedTo, { names: names.join('、') }) : '';
  };

  return (
    <Modal title={voice.header.occasions} eyebrow={copy.eyebrow} size="xl" onClose={onClose} className="overview-modal">
      <div className={`overview-board occasion-board theme-${theme}`} aria-label={voice.header.occasions}>
        <header className="overview-hero">
          <div className="overview-hero-copy">
            <span className="overview-seal" aria-hidden="true">{theme === 'chinese' ? '念' : '记'}</span>
            <div>
              <p className="overview-eyebrow">{copy.eyebrow}</p>
              <h3>{voice.header.occasionsTitle}</h3>
              <p className="overview-lede">{copy.lede}</p>
            </div>
          </div>
          <button type="button" className="btn btn-primary overview-add" onClick={() => onAdd(focus || undefined)}>
            <PlusCircle size={15} /> {copy.add}
          </button>
        </header>

        <div className="overview-tools">
          <div className="overview-filters" role="group" aria-label={copy.all}>
            {filters.map((item) => (
              <button key={item.id} type="button" className={cx('overview-filter', kind === item.id && 'is-active')} aria-pressed={kind === item.id} onClick={() => setKind(item.id)}>
                {item.label}<span>{counts[item.id]}</span>
              </button>
            ))}
          </div>
          <div className="overview-date-tools">
            <label className="overview-date-input">
              <CalendarDays size={14} />
              <span>{copy.focusLabel}</span>
              <input type="date" value={focus} onChange={(event) => setFocus(event.target.value)} aria-label={copy.focusLabel} />
            </label>
            {focus && <button type="button" className="text-btn overview-clear-date" onClick={() => setFocus('')}>{copy.clear}</button>}
          </div>
        </div>
        {focus && <p className="overview-focus-hint"><span>{parseIsoParts(focus) ? `${parseIsoParts(focus)!.year} 年 ${parseIsoParts(focus)!.month} 月 ${parseIsoParts(focus)!.day} 日 · ${isoWeekdayName(focus)}` : focus}</span>{copy.focusHint}</p>}

        {visible.length === 0 ? (
          <div className="overview-empty">
            <span aria-hidden="true">{theme === 'chinese' ? '念' : '忆'}</span>
            <strong>{copy.empty}</strong>
            <p>{copy.emptyHint}</p>
          </div>
        ) : (
          <div className="overview-list">
            {visible.map(({ occasion, next, date, relative }) => {
              const parts = parseIsoParts(date);
              const dayInfo = getDayInfo(date);
              const isPast = !next;
              return (
                <article key={occasion.id} className={cx('overview-card occasion-card', `kind-${occasion.kind}`, isPast && 'is-past')}>
                  <div className="overview-date-plaque" aria-hidden="true">
                    <span>{parts?.month}</span>
                    <strong>{parts?.day ?? '·'}</strong>
                    <small>{parts?.year ? `${parts.year} 年` : ''}</small>
                  </div>
                  <div className="overview-card-main">
                    <div className="overview-card-title-row">
                      <span className={`overview-kind-pill kind-${occasion.kind}`}>{voice.kinds[occasion.kind]}</span>
                      <h3>{occasion.title}</h3>
                      {occasion.virtuePath && occasion.virtueElement && <VirtueTagChip theme={theme} domain={domainForOccasionKind(occasion.kind)} path={occasion.virtuePath} element={occasion.virtueElement} scene={occasion.virtueScene} />}
                    </div>
                    {peopleNames(occasion) && <p className="overview-linked">{peopleNames(occasion)}</p>}
                    <p className="overview-meta">
                      <span>{relative}</span>
                      {occasion.time && (
                        <>
                          <i />
                          <span className="occasion-time">
                            <Clock size={11} strokeWidth={1.6} aria-hidden="true" /> {occasion.time}
                          </span>
                        </>
                      )}
                      <i />
                      <span>{occasion.recurrence === 'yearly' ? (occasion.calendar === 'solar' ? '公历每年' : '农历每年') : (occasion.calendar === 'solar' ? '公历一日' : '农历一日')}</span>
                      <i />
                      <span>{spanText(occasion, next)}</span>
                    </p>
                    {dayInfo?.lunar && <p className="overview-lunar">{dayInfo.lunar.ganzhi}年 · {dayInfo.lunar.text}{dayInfo.label && dayInfo.label !== dayInfo.lunar.dayInChinese ? ` · ${dayInfo.label}` : ''}</p>}
                    {occasion.note && <p className="overview-note">{occasion.note}</p>}
                  </div>
                  <div className="overview-card-tools">
                    <button type="button" className="mini-icon" onClick={() => onEdit(occasion)} aria-label={`${voice.day.editOccasion}：${occasion.title}`} title={voice.day.editOccasion}>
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
