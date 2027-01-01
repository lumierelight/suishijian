import { useEffect, useId, useMemo, useState } from 'react';
import { Bell, Heart, Trash2 } from 'lucide-react';
import { getLunarMonthDays, getLunarMonthsOfYear } from '../../shared/calendar';
import { daysInSolarMonth, parseIsoParts } from '../../shared/date';
import { REMINDER_SOUND_IDS, type CalendarKind, type Occasion, type OccasionInput, type OccasionKind, type OccasionLifeSource, type Recurrence, type ReminderSoundChoice } from '../../shared/types';
import { REMINDER_SOUND_OPTIONS } from '../theme';
import { OCCASION_TONES, VOICE } from '../themeCulture';
import { cx, Modal, useUi } from '../ui';
import { CareStyleFields, initialCareStyle, careStylePatch, type CareStyleValue } from './CareStyleFields';
import { VirtueTagField } from './VirtueTagPicker';
import { emptyVirtue, virtueFieldsFromRecord, domainForOccasionKind, type VirtueValue } from '../../shared/virtue';

interface OccasionEditorProps {
  occasion?: Occasion;
  defaultDate?: string;
  defaultPersonId?: string;
  today: string;
  onClose(): void;
  onManagePeople(): void;
}

interface OccasionForm {
  title: string;
  kind: OccasionKind;
  personIds: string[];
  carePersonIds: string[];
  careStyle: CareStyleValue;
  virtue: VirtueValue;
  calendar: CalendarKind;
  recurrence: Recurrence;
  year: string;
  month: number;
  day: number;
  time: string;
  lunarLeap: boolean;
  leapPolicy: 'regular' | 'leap_only';
  reminderEnabled: boolean;
  reminderOffsetDays: number;
  reminderTime: string;
  reminderSound: ReminderSoundChoice;
  note: string;
}

function kindOptions(theme: 'chinese' | 'greek'): { value: OccasionKind; label: string; hint: string }[] {
  if (theme === 'greek') {
    return [
      { value: 'birthday', label: '诞辰', hint: '又得一日，去实践一生' },
      { value: 'memorial', label: '追念', hint: '让曾同行的人仍在今日' },
      { value: 'other', label: '所记', hint: '值得以一生记住' }
    ];
  }
  return [
    { value: 'birthday', label: '初度', hint: '岁岁添光' },
    { value: 'memorial', label: '追远', hint: '慎终追远' },
    { value: 'other', label: '纪念', hint: '念念不忘' }
  ];
}

function autoTitle(name: string, kind: OccasionKind, theme: 'chinese' | 'greek'): string {
  if (kind === 'birthday') return `${name}的${theme === 'greek' ? '诞辰' : '生日'}`;
  if (kind === 'memorial') return `${name}的${theme === 'greek' ? '追念' : '忌日'}`;
  return `与${name}有关的日子`;
}

function isYearInRange(year: string): boolean {
  if (!/^\d{4}$/.test(year)) return false;
  const value = Number(year);
  return value >= 1900 && value <= 2100;
}

export default function OccasionEditor({ occasion, defaultDate, defaultPersonId, today, onClose, onManagePeople }: OccasionEditorProps) {
  const ui = useUi();
  const { snapshot, busy } = ui;
  const theme = ui.bootstrap.settings.theme;
  const greek = theme === 'greek';
  const voice = VOICE[theme];
  const fieldId = useId();
  const reference = defaultDate ?? today;
  const refParts = parseIsoParts(reference) ?? { year: 2026, month: 1, day: 1 };
  const [error, setError] = useState('');
  const seededPerson = defaultPersonId ? snapshot.people.find((item) => item.id === defaultPersonId) : undefined;

  const initial: OccasionForm = occasion
    ? {
        title: occasion.title,
        kind: occasion.kind,
        personIds: occasion.personIds?.length ? occasion.personIds : occasion.personId ? [occasion.personId] : [],
        carePersonIds: occasion.carePersonIds ?? [],
        careStyle: initialCareStyle(occasion),
        virtue: virtueFieldsFromRecord(occasion),
        calendar: occasion.calendar,
        recurrence: occasion.recurrence,
        year: occasion.year === null ? '' : String(occasion.year),
        month: occasion.month,
        day: occasion.day,
        time: occasion.time ?? '',
        lunarLeap: occasion.lunarLeap,
        leapPolicy: occasion.leapPolicy,
        reminderEnabled: occasion.reminderEnabled,
        reminderOffsetDays: occasion.reminderOffsetDays,
        reminderTime: occasion.reminderTime,
        reminderSound: occasion.reminderSound ?? 'default',
        note: occasion.note
      }
    : {
        title: seededPerson ? autoTitle(seededPerson.name, 'birthday', theme) : '',
        kind: 'birthday',
        personIds: defaultPersonId ? [defaultPersonId] : [],
        carePersonIds: [],
        careStyle: { label: '', icon: '' },
        virtue: emptyVirtue(),
        calendar: 'solar',
        recurrence: 'yearly',
        year: '',
        month: refParts.month,
        day: refParts.day,
        time: '',
        lunarLeap: false,
        leapPolicy: 'regular',
        reminderEnabled: true,
        reminderOffsetDays: 3,
        reminderTime: '09:00',
        reminderSound: 'default',
        note: ''
      };

  const [form, setForm] = useState<OccasionForm>(initial);
  const lifeSource: OccasionLifeSource | null = occasion?.lifeSource ?? null;
  const lifeManaged = lifeSource === 'birth' || lifeSource === 'death';
  const lifeLabel = lifeSource === 'death' ? '离世日期' : '出生日期';
  const lifePerson = lifeManaged
    ? snapshot.people.find((item) => item.id === (form.personIds[0] ?? occasion?.personId ?? ''))
    : undefined;
  const lifeHintId = `${fieldId}-life-hint`;
  const lifeHint = lifeManaged
    ? `这件纪念由${lifePerson ? ` ${lifePerson.name} 的` : ''}${lifeLabel}自动同步。若要改日期或时刻，请到『${voice.header.people}』中修改；这里仍可改题名、提醒与手记。`
    : '';
  const lockedDescribedBy = lifeManaged ? lifeHintId : undefined;
  const validYear = form.calendar === 'lunar' && isYearInRange(form.year);
  const lunarYear = validYear ? Number(form.year) : null;
  const lunarOptions = useMemo(() => {
    if (validYear && lunarYear !== null) return getLunarMonthsOfYear(lunarYear);
    return Array.from({ length: 12 }, (_, index) => ({
      month: index + 1,
      isLeap: false,
      label: ['正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '冬', '腊'][index] + '月'
    }));
  }, [validYear, lunarYear]);
  const maxDay =
    form.calendar === 'solar'
      ? daysInSolarMonth(isYearInRange(form.year) ? Number(form.year) : 2000, form.month)
      : validYear && lunarYear !== null
        ? getLunarMonthDays(lunarYear, form.month, form.lunarLeap) || 30
        : form.lunarLeap
          ? 30
          : 30;

  useEffect(() => {
    if (lifeManaged || form.day <= maxDay) return;
    setForm((current) => ({ ...current, day: maxDay }));
  }, [lifeManaged, maxDay, form.day]);

  useEffect(() => {
    if (lifeManaged || form.calendar !== 'lunar' || !validYear) return;
    if (lunarOptions.some((option) => option.month === form.month && option.isLeap === form.lunarLeap)) return;
    setForm((current) => {
      const regularDays = getLunarMonthDays(Number(current.year), current.month, false) || 30;
      return { ...current, lunarLeap: false, day: Math.min(current.day, regularDays) };
    });
  }, [lifeManaged, form.calendar, form.month, form.lunarLeap, validYear, lunarOptions]);

  const setField = <Key extends keyof OccasionForm,>(key: Key, value: OccasionForm[Key]) => {
    setError('');
    setForm((current) => ({ ...current, [key]: value }));
  };

  const onKind = (kind: OccasionKind) => {
    setForm((current) => {
      const person = snapshot.people.find((item) => item.id === current.personIds[0]);
      const autoTitles = snapshot.people.flatMap((item) => [
        autoTitle(item.name, current.kind, theme),
        autoTitle(item.name, 'birthday', theme)
      ]);
      const nextTitle = !current.title.trim() || autoTitles.includes(current.title)
        ? person ? autoTitle(person.name, kind, theme) : current.title
        : current.title;
      return { ...current, kind, title: nextTitle };
    });
    setError('');
  };

  const addPerson = (personId: string) => {
    if (!personId) return;
    setForm((current) => {
      if (current.personIds.includes(personId)) return current;
      const person = snapshot.people.find((item) => item.id === personId);
      const titleWasAuto = !current.title.trim() || snapshot.people.some(
        (item) => current.title === autoTitle(item.name, current.kind, theme)
      );
      return {
        ...current,
        personIds: [...current.personIds, personId],
        title: person && titleWasAuto && current.personIds.length === 0 ? autoTitle(person.name, current.kind, theme) : current.title
      };
    });
    setError('');
  };

  const removePerson = (personId: string) => {
    setForm((current) => ({
      ...current,
      personIds: current.personIds.filter((id) => id !== personId),
      carePersonIds: current.carePersonIds.filter((id) => id !== personId)
    }));
    setError('');
  };

  const toggleCare = (personId: string) => {
    setForm((current) => ({
      ...current,
      carePersonIds: current.carePersonIds.includes(personId)
        ? current.carePersonIds.filter((id) => id !== personId)
        : [...current.carePersonIds.filter((id) => current.personIds.includes(id)), personId]
    }));
  };

  const onRecurrence = (recurrence: Recurrence) => {
    setForm((current) => ({
      ...current,
      recurrence,
      year: recurrence === 'once' && !current.year.trim() ? String(refParts.year) : current.year
    }));
    setError('');
  };

  const onCalendar = (calendar: CalendarKind) => {
    setForm((current) => ({ ...current, calendar, lunarLeap: calendar === 'lunar' ? current.lunarLeap : false }));
    setError('');
  };

  const onLunarMonth = (raw: string) => {
    const [month, leap] = raw.split(':');
    setForm((current) => {
      const nextMonth = Number(month);
      const nextLeap = leap === '1';
      const days = getLunarMonthDays(lunarYear!, nextMonth, nextLeap) || 30;
      return { ...current, month: nextMonth, lunarLeap: nextLeap, day: Math.min(current.day, days) };
    });
    setError('');
  };

  const onSolarMonth = (month: number) => {
    const days = daysInSolarMonth(isYearInRange(form.year) ? Number(form.year) : 2000, month);
    setForm((current) => ({ ...current, month, day: Math.min(current.day, days) }));
    setError('');
  };

  const onYear = (value: string) => {
    const cleaned = value.replace(/[^\d]/g, '').slice(0, 4);
    setForm((current) => {
      const next = { ...current, year: cleaned };
      if (current.calendar === 'solar' && cleaned.length === 4 && isYearInRange(cleaned)) {
        const days = daysInSolarMonth(Number(cleaned), current.month);
        next.day = Math.min(current.day, days);
      }
      return next;
    });
    setError('');
  };

  const save = async () => {
    if (busy) return;
    const title = form.title.trim();
    if (!title) {
      setError('请为这件纪念写一个名字。');
      return;
    }
    if (title.length > 120) {
      setError('名字请勿超过 120 字。');
      return;
    }
    // 自动同步的纪念：日期由人物生卒信息驱动且已锁定，可能早于 1900 年或为公元前；不拿本表单的范围去拦它。
    if (!lifeManaged && form.year && !isYearInRange(form.year)) {
      setError('年份应在 1900 至 2100 之间，或留空。');
      return;
    }
    if (!lifeManaged && form.recurrence === 'once' && !form.year) {
      setError('只记一次的纪念，需要写明是哪一年。');
      return;
    }
    if (!Number.isInteger(form.reminderOffsetDays) || form.reminderOffsetDays < 0 || form.reminderOffsetDays > 31) {
      setError('提前天数应在 0 至 31 之间。');
      return;
    }
    if (form.reminderEnabled && !form.reminderTime) {
      setError('请选择提醒时间。');
      return;
    }
    const time = form.time.trim();
    if (!lifeManaged && time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      setError('时刻请按 24 小时制填写，如 18:00。');
      return;
    }
    const input: OccasionInput = {
      title,
      kind: form.kind,
      personId: form.personIds[0] ?? null,
      personIds: form.personIds,
      carePersonIds: form.carePersonIds.filter((id) => form.personIds.includes(id)),
      ...careStylePatch(form.careStyle),
      virtuePath: form.virtue.path,
      virtueElement: form.virtue.element,
      virtueScene: form.virtue.scene,
      calendar: form.calendar,
      recurrence: form.recurrence,
      year: form.year ? Number(form.year) : null,
      month: form.month,
      day: form.day,
      // 自动同步的纪念由人物生卒日期驱动：保存时原样带回 lifeSource 与 time，绝不在此偷偷解除关联。
      time: lifeManaged ? (occasion?.time ?? null) : (time || null),
      lifeSource: lifeSource,
      lunarLeap: form.calendar === 'lunar' && form.lunarLeap,
      leapPolicy: form.calendar === 'lunar' && form.lunarLeap ? form.leapPolicy : 'regular',
      reminderEnabled: form.reminderEnabled,
      reminderOffsetDays: form.reminderOffsetDays,
      reminderTime: form.reminderTime,
      reminderSound: form.reminderSound,
      note: form.note.trim()
    };
    const saved = await ui.commitSnapshot(
      occasion ? window.suishi.occasion.update(occasion.id, input) : window.suishi.occasion.create(input),
      occasion ? voice.occasion.toastUpdated : voice.occasion.toastSaved
    );
    if (saved) onClose();
  };

  const remove = async () => {
    if (!occasion || busy) return;
    const ok = await ui.confirm({
      title: voice.occasion.deleteTitle,
      body: `“${occasion.title}”会从册中移除，相关提醒也会一并消失，且不能撤销。`,
      confirmLabel: voice.occasion.deleteConfirm,
      danger: true
    });
    if (!ok) return;
    const saved = await ui.commitSnapshot(window.suishi.occasion.remove(occasion.id), voice.occasion.deleteConfirm);
    if (saved) onClose();
  };

  const person = snapshot.people.find((item) => item.id === form.personIds[0]);
  const personGroup = person ? snapshot.groups.find((group) => group.id === person.groupId) : undefined;
  const groupedPeople = snapshot.groups
    .map((group) => ({ group, people: snapshot.people.filter((item) => item.groupId === group.id) }))
    .filter((entry) => entry.people.length > 0);
  const toneLines = form.kind === 'other' ? null : OCCASION_TONES[ui.bootstrap.settings.theme][form.kind];
  const toneMessage = toneLines ? toneLines[(form.title.length + form.month + form.day) % toneLines.length] : null;

  return (
    <Modal
      title={occasion ? voice.occasion.editTitle : voice.occasion.addTitle}
      eyebrow={voice.occasion.eyebrow}
      onClose={onClose}
      size="lg"
      className="occasion-modal"
      footer={
        <>
          {occasion ? (
            <button className="btn btn-danger-ghost" onClick={() => void remove()} disabled={busy}>
              <Trash2 size={15} strokeWidth={1.6} /> {voice.occasion.deleteConfirm}
            </button>
          ) : (
            <span className="footer-note">{voice.occasion.footerNote}</span>
          )}
          <div className="footer-actions">
            <button className="btn btn-ghost" onClick={onClose} disabled={busy}>{voice.occasion.cancel}</button>
            <button className="btn btn-primary" onClick={() => void save()} disabled={busy}>
              {busy ? voice.occasion.saving : occasion ? voice.occasion.saveEdit : voice.occasion.save}
            </button>
          </div>
        </>
      }
    >
      <div className="form-body occasion-form">
        {lifeManaged && (
          <div className="life-sync-note" id={lifeHintId} role="note" data-life-source={lifeSource ?? undefined}>
            <Heart size={14} strokeWidth={1.6} aria-hidden="true" />
            <p>{lifeHint}</p>
          </div>
        )}
        <section className="form-section">
          <div className="form-section-title">一 · 是何日</div>
          <div className="kind-tabs" role="group" aria-label="纪念类别" aria-describedby={lockedDescribedBy}>
            {kindOptions(theme).map((option) => (
              <button
                type="button"
                key={option.value}
                className={cx('kind-tab', form.kind === option.value && 'active')}
                onClick={() => onKind(option.value)}
                aria-pressed={form.kind === option.value}
                disabled={lifeManaged}
              >
                <strong>{option.label}</strong>
                <small>{option.hint}</small>
              </button>
            ))}
          </div>
          {toneLines && (
            <p className="form-tone-note">
              <span>{voice.kinds[form.kind]}小语</span>
              {toneMessage}
            </p>
          )}
          <div className="field">
            <label htmlFor={`${fieldId}-title`}>{voice.occasion.nameLabel}</label>
            <input
              id={`${fieldId}-title`}
              data-autofocus
              type="text"
              maxLength={120}
              placeholder={voice.occasion.namePlaceholder}
              value={form.title}
              onChange={(event) => setField('title', event.target.value)}
            />
          </div>
          <div className="field">
            <div className="field-label-row"><span>德性 <span className="optional">可选 · 两级结构与情境词</span></span></div>
            <VirtueTagField theme={theme} domain={domainForOccasionKind(form.kind)} value={form.virtue} onChange={(next) => setField('virtue', next)} />
          </div>
          <div className="field">
            <div className="field-label-row">
            <label htmlFor={`${fieldId}-person`}>{voice.occasion.relatedLabel} <span className="optional">可关联多位，可不选</span></label>
              <button type="button" className="text-btn" onClick={onManagePeople}>
                {lifeManaged ? `去${voice.header.people}修改` : '去人物册添人'}
              </button>
  </div>
            {form.personIds.length > 0 && (
              <div className="person-link-chips" aria-label="已关联的人物">
                {form.personIds.map((id) => {
                  const linked = snapshot.people.find((item) => item.id === id);
                  if (!linked) return null;
                  const linkedGroup = snapshot.groups.find((item) => item.id === linked.groupId);
                  return (
                    <button
                      type="button"
                      key={id}
                      className="person-link-chip"
                      onClick={() => removePerson(id)}
                      disabled={lifeManaged}
                      title={lifeManaged ? '关联随人物日期自动同步，暂不可更改' : `移除 ${linked.name}`}
                    >
                      <i className="person-color" style={{ backgroundColor: linkedGroup?.color ?? '#9a8870' }} />
                      {linked.name} <span aria-hidden="true">×</span>
                    </button>
                  );
                })}
              </div>
            )}
            <div className="person-select-line">
              <select id={`${fieldId}-person`} value="" onChange={(event) => addPerson(event.target.value)} disabled={lifeManaged} aria-describedby={lockedDescribedBy}>
                <option value="">{form.personIds.length ? '＋ 再关联一位…' : '自己的纪念，不关联人物'}</option>
                {groupedPeople.map(({ group, people }) => (
                  <optgroup key={group.id} label={group.name}>
                    {people.map((item) => <option key={item.id} value={item.id}>{item.name} · {group.name}</option>)}
                  </optgroup>
                ))}
              </select>
              {person && <i className="person-color" style={{ backgroundColor: personGroup?.color ?? '#9a8870' }} title={personGroup?.name} />}
            </div>
            <p className="field-hint">
              {form.personIds.length > 1
                ? `同时记在 ${form.personIds.length} 位朋友名下，会以第一位的分组色落点。点上面的名字可移除。`
                : person
                  ? `会以“${personGroup?.name ?? '未分组'}”的颜色点在月历上标记，并出现在 TA 的人物页里。`
                  : '关联人物后，月历上的圆点会取所在分组的颜色，也可从人物页直接添纪念；不关联则为赭灰色。'}
            </p>
          </div>
          {form.personIds.length > 0 && (
            <div className="care-link-editor">
              <div className="care-link-heading">
                <Heart size={13} strokeWidth={1.7} />
                <strong>{`其中，谁是你${snapshot.meta.careLabel}的人？`}</strong>
                <small>可多选，也可以都不标</small>
              </div>
              <div className="care-toggle-chips" role="group" aria-label="这件纪念令谁被特别关心">
                {form.personIds.map((id) => {
                  const linked = snapshot.people.find((item) => item.id === id);
                  if (!linked) return null;
                  const active = form.carePersonIds.includes(id);
                  return (
                    <button
                      type="button"
                      key={id}
                      className={cx('care-toggle-chip', active && 'is-active')}
                      aria-pressed={active}
                      onClick={() => toggleCare(id)}
                    >
                      <Heart size={12} fill={active ? 'currentColor' : 'none'} />
                      {linked.name}
                      <span>{active ? '已特别关心' : '点亮'}</span>
                    </button>
                  );
                })}
              </div>
              <p className="field-hint">
                {`被点亮的人若有纪念落在某天，那一天的方格会以“${snapshot.meta.careLabel}”的颜色整格标亮，而不只是加一枚小圆点。`}
              </p>
              <CareStyleFields
                value={form.careStyle}
                onChange={(next) => setField('careStyle', next)}
                defaultLabel={snapshot.meta.careLabel}
                defaultIcon={snapshot.meta.careIcon}
                hint="仅这条纪念使用；未填写或未选择时沿用第一位被点亮人物的设置，再回落到册页默认。"
              />
            </div>
          )}
        </section>

        <section className="form-section">
          <div className="form-section-title">二 · 依何历</div>
          <div className="form-row date-row">
            <div className="field calendar-field">
              <span className="field-caption">历法</span>
              <div className="segmented" role="group" aria-label="历法" aria-describedby={lockedDescribedBy}>
                <button type="button" className={cx(form.calendar === 'solar' && 'active')} onClick={() => onCalendar('solar')} aria-pressed={form.calendar === 'solar'} disabled={lifeManaged}>{voice.occasion.solar}</button>
                <button type="button" className={cx(form.calendar === 'lunar' && 'active')} onClick={() => onCalendar('lunar')} aria-pressed={form.calendar === 'lunar'} disabled={lifeManaged}>{voice.occasion.lunar}</button>
              </div>
            </div>
            <div className="field recurrence-field">
              <span className="field-caption">多久一次</span>
              <div className="segmented" role="group" aria-label="重复方式" aria-describedby={lockedDescribedBy}>
                <button type="button" className={cx(form.recurrence === 'yearly' && 'active')} onClick={() => onRecurrence('yearly')} aria-pressed={form.recurrence === 'yearly'} disabled={lifeManaged}>{voice.occasion.yearly}</button>
                <button type="button" className={cx(form.recurrence === 'once' && 'active')} onClick={() => onRecurrence('once')} aria-pressed={form.recurrence === 'once'} disabled={lifeManaged}>{voice.occasion.oneOff}</button>
              </div>
            </div>
            <div className="field year-field">
              <label htmlFor={`${fieldId}-year`}>
                {form.recurrence === 'once' ? '所在年份' : form.kind === 'birthday' ? '出生年' : '起始年'}
                {form.recurrence === 'yearly' && <span className="optional">可留空</span>}
              </label>
              <div className="input-suffix">
                <input
                  id={`${fieldId}-year`}
                  inputMode="numeric"
                  placeholder="如 1996"
                  value={form.year}
                  onChange={(event) => onYear(event.target.value)}
                  disabled={lifeManaged}
                  aria-describedby={lockedDescribedBy}
                />
                <span>年</span>
              </div>
            </div>
            <div className="field month-field">
              <label htmlFor={`${fieldId}-month`}>月</label>
              {form.calendar === 'solar' ? (
                <select id={`${fieldId}-month`} value={form.month} onChange={(event) => onSolarMonth(Number(event.target.value))} disabled={lifeManaged} aria-describedby={lockedDescribedBy}>
                  {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => (
                    <option key={month} value={month}>{`${month} 月`}</option>
                  ))}
                </select>
              ) : validYear ? (
                <select
                  id={`${fieldId}-month`}
                  value={`${form.month}:${form.lunarLeap ? 1 : 0}`}
                  onChange={(event) => onLunarMonth(event.target.value)}
                  disabled={lifeManaged}
                  aria-describedby={lockedDescribedBy}
                >
                  {lunarOptions.map((option) => (
                    <option key={`${option.month}:${option.isLeap}`} value={`${option.month}:${option.isLeap ? 1 : 0}`}>{option.label}</option>
                  ))}
                </select>
              ) : (
                <select
                  id={`${fieldId}-month`}
                  value={form.month}
                  onChange={(event) => {
                    const month = Number(event.target.value);
                    setForm((current) => ({ ...current, month }));
                  }}
                  disabled={lifeManaged}
                  aria-describedby={lockedDescribedBy}
                >
                  {lunarOptions.map((option) => <option key={option.month} value={option.month}>{option.label}</option>)}
                </select>
              )}
            </div>
            <div className="field day-field">
              <label htmlFor={`${fieldId}-day`}>日</label>
              <select id={`${fieldId}-day`} value={Math.min(form.day, maxDay)} onChange={(event) => setField('day', Number(event.target.value))} disabled={lifeManaged} aria-describedby={lockedDescribedBy}>
                {Array.from({ length: maxDay }, (_, index) => index + 1).map((day) => (
                  <option key={day} value={day}>{`${day} 日`}</option>
                ))}
              </select>
            </div>
            <div className="field time-field">
              <label htmlFor={`${fieldId}-event-time`}>时刻 <span className="optional">可选</span></label>
              <input
                id={`${fieldId}-event-time`}
                type="time"
                aria-label="事件时刻（可选）"
                aria-describedby={lockedDescribedBy}
                value={lifeManaged ? (occasion?.time ?? '') : form.time}
                disabled={lifeManaged}
                onChange={(event) => setField('time', event.target.value)}
              />
            </div>
          </div>
          {form.calendar === 'lunar' && !validYear && (
            <label className="check-line">
              <input
                type="checkbox"
                checked={form.lunarLeap}
                disabled={lifeManaged}
                onChange={(event) => {
                  setField('lunarLeap', event.target.checked);
                  setField('day', Math.min(form.day, 30));
                }}
              />
              <span>这是闰月里的日子</span>
            </label>
          )}
          {form.calendar === 'lunar' && form.lunarLeap && (
            <div className="leap-policy">
              <span className="field-caption">若当年没有这个闰月</span>
              <label className="radio-line">
                <input type="radio" name={`${fieldId}-leap`} checked={form.leapPolicy === 'regular'} disabled={lifeManaged} onChange={() => setField('leapPolicy', 'regular')} />
                <span>在平常的同月同日相记</span>
              </label>
              <label className="radio-line">
                <input type="radio" name={`${fieldId}-leap`} checked={form.leapPolicy === 'leap_only'} disabled={lifeManaged} onChange={() => setField('leapPolicy', 'leap_only')} />
                <span>只在有闰月的年份相记</span>
              </label>
            </div>
          )}
          <p className="field-hint">
            {form.recurrence === 'once'
              ? '只在这一天出现，不会重复。'
              : form.year
                ? '从所填年份开始，每年此日相记；留空则每年皆记。若逢小月或平年，会依当月最后一日相记。'
                : '不记年份也能每年相记；若逢小月或平年，会依当月最后一日相记。'}
          </p>
        </section>

        <section className="form-section">
          <div className="form-section-title">三 · 是否相告</div>
          <div className="reminder-box">
            <div className="reminder-head">
              <div className="reminder-copy">
                <strong><Bell size={16} strokeWidth={1.6} /> {voice.occasion.reminderEnable}</strong>
                <span>本机通知，不发出任何网络请求。</span>
              </div>
              <button
                type="button"
                className={cx('switch', form.reminderEnabled && 'on')}
                role="switch"
                aria-checked={form.reminderEnabled}
                aria-label={voice.occasion.reminderEnable}
                onClick={() => setField('reminderEnabled', !form.reminderEnabled)}
              >
                <span />
              </button>
            </div>
            {form.reminderEnabled && (
              <div className="reminder-grid">
                <label htmlFor={`${fieldId}-offset`}>提前</label>
                <div className="inline-number">
                  <input
                    id={`${fieldId}-offset`}
                    type="number"
                    min={0}
                    max={31}
                    value={form.reminderOffsetDays}
                    onChange={(event) => setField('reminderOffsetDays', Number(event.target.value))}
                  />
                  <span>天</span>
                </div>
                <label htmlFor={`${fieldId}-time`}>那日的</label>
                <input
                  id={`${fieldId}-time`}
                  type="time"
                  value={form.reminderTime}
                  onChange={(event) => setField('reminderTime', event.target.value)}
                />
                <label htmlFor={`${fieldId}-sound`}>提示音</label>
                <select
                  id={`${fieldId}-sound`}
                  value={form.reminderSound}
                  onChange={(event) => setField('reminderSound', event.target.value as ReminderSoundChoice)}
                >
                  <option value="default">跟随设置</option>
                  <option value="silent">静音，只入信箱</option>
                  {REMINDER_SOUND_IDS.map((id) => (
                    <option key={id} value={id}>{REMINDER_SOUND_OPTIONS.find((item) => item.id === id)?.name ?? id}</option>
                  ))}
                </select>
              </div>
            )}
            <p className="field-hint">{voice.occasion.reminderHint}</p>
          </div>
          <div className="field">
            <label htmlFor={`${fieldId}-note`}>{voice.occasion.noteLabel} <span className="optional">可留空</span></label>
            <textarea
              id={`${fieldId}-note`}
              rows={3}
              maxLength={2000}
              placeholder={voice.occasion.notePlaceholder}
              value={form.note}
              onChange={(event) => setField('note', event.target.value)}
            />
          </div>
        </section>

        {error && <div className="form-error" role="alert">{error}</div>}
      </div>
    </Modal>
  );
}
