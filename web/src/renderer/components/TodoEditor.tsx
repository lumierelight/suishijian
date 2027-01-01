import { useId, useState } from 'react';
import { Bell, CalendarDays, Clock3, Heart, Trash2 } from 'lucide-react';
import { addDays, isValidIsoDate } from '../../shared/date';
import { REMINDER_SOUND_IDS, type ReminderSoundChoice, type Todo, type TodoInput } from '../../shared/types';
import { REMINDER_SOUND_OPTIONS } from '../theme';
import { VOICE, WORK_TONES, fillCopy } from '../themeCulture';
import { TODO_EXTRA } from '../../shared/themeWorld';
import { cx, Modal, useUi } from '../ui';
import { CareStyleFields, initialCareStyle, careStylePatch, type CareStyleValue } from './CareStyleFields';
import { VirtueTagField } from './VirtueTagPicker';
import { emptyVirtue, virtueFieldsFromRecord, type VirtueValue } from '../../shared/virtue';

interface TodoEditorProps {
  todo?: Todo;
  defaultDate?: string;
  defaultPersonId?: string;
  today: string;
  onClose(): void;
}

interface TodoForm {
  title: string;
  note: string;
  startDate: string;
  endDate: string;
  allDay: boolean;
  startTime: string;
  endTime: string;
  reminderEnabled: boolean;
  reminderLeadMinutes: number;
  reminderMode: 'relative' | 'exact';
  reminderAt: string;
  reminderSound: ReminderSoundChoice;
  cared: boolean;
  carePersonIds: string[];
  careStyle: CareStyleValue;
  virtue: VirtueValue;
}

const LEAD_OPTIONS = [
  { value: 0, label: '准时提醒' },
  { value: 10, label: '提前 10 分钟' },
  { value: 30, label: '提前 30 分钟' },
  { value: 60, label: '提前 1 小时' },
  { value: 120, label: '提前 2 小时' },
  { value: 1440, label: '提前 1 天' },
  { value: 2880, label: '提前 2 天' },
  { value: 10080, label: '提前 7 天' }
];

export default function TodoEditor({ todo, defaultDate, defaultPersonId, today, onClose }: TodoEditorProps) {
  const ui = useUi();
  const { snapshot, busy } = ui;
  const theme = ui.bootstrap.settings.theme;
  const voice = VOICE[theme];
  const extra = TODO_EXTRA[theme];
  const fieldId = useId();
  const reference = defaultDate ?? today;
  const [error, setError] = useState('');
  const [form, setForm] = useState<TodoForm>(() =>
    todo
      ? {
          title: todo.title,
          note: todo.note,
          startDate: todo.startDate,
          endDate: todo.endDate,
          allDay: todo.allDay,
          startTime: todo.startTime ?? '09:00',
          endTime: todo.endTime ?? '10:00',
          reminderEnabled: todo.reminderEnabled,
          reminderLeadMinutes: todo.reminderLeadMinutes,
          reminderMode: todo.reminderAt ? 'exact' : 'relative',
          reminderAt: todo.reminderAt ?? '',
          reminderSound: todo.reminderSound ?? 'default',
          cared: todo.cared,
          carePersonIds: todo.carePersonIds ?? [],
          careStyle: initialCareStyle(todo),
          virtue: virtueFieldsFromRecord(todo)
        }
      : {
          title: '',
          note: '',
          startDate: reference,
          endDate: reference,
          allDay: true,
          startTime: '09:00',
          endTime: '10:00',
          reminderEnabled: false,
          reminderLeadMinutes: 30,
          reminderMode: 'relative',
          reminderAt: '',
          reminderSound: 'default',
          cared: Boolean(defaultPersonId),
          carePersonIds: defaultPersonId ? [defaultPersonId] : [],
          careStyle: { label: '', icon: '' },
          virtue: emptyVirtue()
        }
  );

  const set = <Key extends keyof TodoForm,>(
    key: Key,
    value: TodoForm[Key]
  ) => {
    setError('');
    setForm((current) => ({ ...current, [key]: value }));
  };

  const onStart = (value: string) => {
    setError('');
    setForm((current) => ({
      ...current,
      startDate: value,
      endDate: current.endDate < value && isValidIsoDate(value) ? value : current.endDate
    }));
  };

  const onEnd = (value: string) => {
    setError('');
    setForm((current) => ({
      ...current,
      endDate: value,
      startDate: current.startDate > value && isValidIsoDate(value) ? value : current.startDate
    }));
  };

  const toggleCarePerson = (personId: string) => {
    setForm((current) => ({
      ...current,
      carePersonIds: current.carePersonIds.includes(personId)
        ? current.carePersonIds.filter((id) => id !== personId)
        : [...current.carePersonIds, personId]
    }));
  };

  const save = async () => {
    if (busy) return;
    const title = form.title.trim();
    if (!title) {
      setError(extra.errTitle);
      return;
    }
    if (title.length > 120) {
      setError(extra.errLong);
      return;
    }
    if (!isValidIsoDate(form.startDate) || !isValidIsoDate(form.endDate)) {
      setError(extra.errDates);
      return;
    }
    if (form.startDate > form.endDate) {
      setError(extra.errOrder);
      return;
    }
    if (form.startDate < '1900-01-01' || form.endDate > '2100-12-31') {
      setError(extra.errRange);
      return;
    }
    if (!form.allDay) {
      if (!form.startTime || !form.endTime) {
        setError(extra.errTime);
        return;
      }
      if (form.startDate === form.endDate && form.startTime >= form.endTime) {
        setError(extra.errTimeOrder);
        return;
      }
    }
    if (form.reminderEnabled && form.reminderMode === 'exact' && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(form.reminderAt)) {
      setError(extra.errReminderAt);
      return;
    }
    const input: TodoInput = {
      title,
      note: form.note.trim(),
      startDate: form.startDate,
      endDate: form.endDate,
      allDay: form.allDay,
      startTime: form.allDay ? null : form.startTime,
      endTime: form.allDay ? null : form.endTime,
      reminderEnabled: form.reminderEnabled,
      reminderLeadMinutes: form.reminderLeadMinutes,
      reminderAt: form.reminderEnabled && form.reminderMode === 'exact' ? form.reminderAt : null,
      reminderSound: form.reminderSound,
      cared: form.cared,
      carePersonIds: form.carePersonIds,
      ...careStylePatch(form.careStyle),
      virtuePath: form.virtue.path,
      virtueElement: form.virtue.element,
      virtueScene: form.virtue.scene
    };
    const saved = await ui.commitSnapshot(
      todo ? window.suishi.todo.update(todo.id, input) : window.suishi.todo.create(input),
      todo ? voice.todo.toastUpdated : voice.todo.toastSaved
    );
    if (saved) onClose();
  };

  const remove = async () => {
    if (!todo || busy) return;
    const ok = await ui.confirm({
      title: voice.todo.deleteTitle,
      body: extra.removeBody.replace('{title}', todo.title),
      confirmLabel: voice.todo.deleteConfirm,
      danger: true
    });
    if (!ok) return;
    const saved = await ui.commitSnapshot(window.suishi.todo.remove(todo.id), voice.todo.toastDeleted);
    if (saved) onClose();
  };

  const durationDays =
    isValidIsoDate(form.startDate) && isValidIsoDate(form.endDate)
      ? Math.round((Date.parse(form.endDate + 'T00:00:00Z') - Date.parse(form.startDate + 'T00:00:00Z')) / 86400000) + 1
      : 1;
  const workTone = WORK_TONES[ui.bootstrap.settings.theme];

  return (
    <Modal
      title={todo ? voice.todo.editTitle : voice.todo.addTitle}
      eyebrow={voice.todo.eyebrow}
      onClose={onClose}
      size="md"
      footer={
        <>
          {todo ? (
            <button className="btn btn-danger-ghost" onClick={() => void remove()} disabled={busy}>
              <Trash2 size={15} strokeWidth={1.6} /> {voice.todo.deleteConfirm}
            </button>
          ) : (
            <span className="footer-note">{voice.todo.footerNote}</span>
          )}
          <div className="footer-actions">
            <button className="btn btn-ghost" onClick={onClose} disabled={busy}>{voice.todo.cancel}</button>
            <button className="btn btn-primary" onClick={() => void save()} disabled={busy}>
              {busy ? voice.todo.saving : todo ? voice.todo.saveEdit : voice.todo.save}
            </button>
          </div>
        </>
      }
    >
      <div className="form-body">
        <aside className="work-tone">
          <span>{workTone.label}</span>
          <p>{workTone.lines[(form.title.length + form.startDate.length) % workTone.lines.length]}</p>
        </aside>
        <div className="field">
          <label htmlFor={`${fieldId}-title`}>{voice.todo.titleLabel}</label>
          <input
            id={`${fieldId}-title`}
            data-autofocus
            type="text"
            maxLength={120}
            placeholder={voice.todo.titlePlaceholder}
            value={form.title}
            onChange={(event) => set('title', event.target.value)}
          />
        </div>
        <button
          type="button"
          className={cx('care-toggle', form.cared && 'on')}
          role="switch"
          aria-checked={form.cared}
          onClick={() => set('cared', !form.cared)}
        >
          <Heart size={16} strokeWidth={1.7} fill={form.cared ? 'currentColor' : 'none'} />
          <span><strong>{voice.todo.careToggle}</strong><small>{voice.todo.careHint}</small></span>
          <i className="switch"><span /></i>
        </button>
        {form.cared && snapshot.people.length > 0 && (
          <div className="todo-care-people">
            <div className="care-link-heading">
              <Heart size={13} strokeWidth={1.7} />
              <strong>{voice.todo.relatedLabel}</strong>
              <small>{extra.relatedHintShort}</small>
            </div>
            <div className="care-people-cloud" role="group" aria-label={extra.relatedAria}>
              {snapshot.people.map((item) => {
                const active = form.carePersonIds.includes(item.id);
                const group = snapshot.groups.find((entry) => entry.id === item.groupId);
                return (
                  <button
                    type="button"
                    key={item.id}
                    className={cx('care-person-chip', active && 'is-active')}
                    aria-pressed={active}
                    aria-label={`${extra.relatePrefix}${item.name}${extra.relateSuffix}`}
                    onClick={() => toggleCarePerson(item.id)}
                  >
                    <i style={{ backgroundColor: group?.color ?? '#9a8870' }} />
                    {item.name}
                    {item.cared && <Heart size={10} fill="currentColor" />}
                  </button>
                );
              })}
            </div>
            <p className="field-hint">{voice.todo.relatedHint}</p>
          </div>
        )}
        {form.cared && (
          <div className="field">
            <div className="field-label-row"><span>特别关心的名称与图标 <span className="optional">仅此待办，可留空沿用默认</span></span></div>
            <CareStyleFields
              value={form.careStyle}
              onChange={(next) => set('careStyle', next)}
              defaultLabel={snapshot.meta.careLabel}
              defaultIcon={snapshot.meta.careIcon}
              hint="仅这条待办使用；未填写或未选择时沿用册页默认。关掉上面的开关后不再标亮。"
            />
          </div>
        )}
        <div className="field">
          <div className="field-label-row"><span>德性 <span className="optional">可选 · 两级结构与情境词</span></span></div>
          <VirtueTagField theme={theme} domain="todo" value={form.virtue} onChange={(next) => set('virtue', next)} />
        </div>

        <section className="form-section todo-when-section">
          <div className="form-section-title">{voice.todo.scheduleLabel}</div>
          <div className="todo-date-panel">
            <div className="todo-date-row">
              <div className="field">
                <label htmlFor={`${fieldId}-start`}><CalendarDays size={14} strokeWidth={1.6} /> {extra.start}</label>
                <input id={`${fieldId}-start`} type="date" min="1900-01-01" max="2100-12-31" value={form.startDate} onChange={(event) => onStart(event.target.value)} />
              </div>
              <span className="date-dash" aria-hidden="true">{extra.dash}</span>
              <div className="field">
                <label htmlFor={`${fieldId}-end`}>{extra.end}</label>
                <input id={`${fieldId}-end`} type="date" min="1900-01-01" max="2100-12-31" value={form.endDate} onChange={(event) => onEnd(event.target.value)} />
              </div>
            </div>
            <div className="quick-dates">
              <span>{fillCopy(voice.todo.daysUnits, { n: durationDays })}</span>
              <div>
                <button type="button" className="text-btn" onClick={() => set('endDate', form.startDate)}>{voice.todo.quickOne}</button>
                <i />
                <button type="button" className="text-btn" onClick={() => set('endDate', addDays(form.startDate, 1))}>{voice.todo.quickTomorrow}</button>
                <i />
                <button type="button" className="text-btn" onClick={() => set('endDate', addDays(form.startDate, 6))}>{voice.todo.quickWeek}</button>
              </div>
            </div>
          </div>

          <div className="field time-choice">
            <span className="field-caption">{extra.period}</span>
            <div className="segmented" role="group" aria-label={extra.periodAria}>
              <button type="button" className={cx(form.allDay && 'active')} aria-pressed={form.allDay} onClick={() => set('allDay', true)}>
                {voice.todo.allDay}
              </button>
              <button type="button" className={cx(!form.allDay && 'active')} aria-pressed={!form.allDay} onClick={() => set('allDay', false)}>
                <Clock3 size={14} strokeWidth={1.6} /> {voice.todo.timed}
              </button>
            </div>
          </div>
          {!form.allDay && (
            <div className="time-range-row">
              <div className="field">
                <label htmlFor={`${fieldId}-stime`}>{extra.timeFrom}</label>
                <input id={`${fieldId}-stime`} type="time" value={form.startTime} onChange={(event) => set('startTime', event.target.value)} />
              </div>
              <span className="date-dash" aria-hidden="true">{extra.dash}</span>
              <div className="field">
                <label htmlFor={`${fieldId}-etime`}>{extra.timeTo}</label>
                <input id={`${fieldId}-etime`} type="time" value={form.endTime} onChange={(event) => set('endTime', event.target.value)} />
              </div>
            </div>
          )}
          <p className="field-hint">{extra.crossDay.replace('{start}', voice.day.startMark).replace('{end}', voice.day.endMark)}</p>
        </section>

        <section className="form-section">
          <div className="form-section-title">{voice.todo.reminderLabel}</div>
          <div className="reminder-box">
            <div className="reminder-head">
              <div className="reminder-copy">
                <strong><Bell size={16} strokeWidth={1.6} /> {voice.todo.reminderEnable}</strong>
                <span>{extra.calm}</span>
              </div>
              <button
                type="button"
                className={cx('switch', form.reminderEnabled && 'on')}
                role="switch"
                aria-checked={form.reminderEnabled}
                aria-label={voice.todo.reminderEnable}
                onClick={() => set('reminderEnabled', !form.reminderEnabled)}
              >
                <span />
              </button>
            </div>
            {form.reminderEnabled && (
              <div className="reminder-extra">
                <div className="segmented reminder-mode-tabs" role="group" aria-label={extra.modeAria}>
                  <button type="button" className={cx(form.reminderMode === 'relative' && 'active')} aria-pressed={form.reminderMode === 'relative'} onClick={() => set('reminderMode', 'relative')}>{extra.modeRelative}</button>
                  <button type="button" className={cx(form.reminderMode === 'exact' && 'active')} aria-pressed={form.reminderMode === 'exact'} onClick={() => set('reminderMode', 'exact')}>{extra.modeExact}</button>
                </div>
                {form.reminderMode === 'relative' ? (
                  <div className="field reminder-lead-field">
                    <label htmlFor={`${fieldId}-lead`}>{extra.leadLabel}</label>
                    <select id={`${fieldId}-lead`} value={form.reminderLeadMinutes} onChange={(event) => set('reminderLeadMinutes', Number(event.target.value))}>
                      {LEAD_OPTIONS.map((option, index) => <option key={option.value} value={option.value}>{extra.leadLabels[index]}</option>)}
                    </select>
                  </div>
                ) : (
                  <div className="field reminder-exact-field">
                    <label htmlFor={`${fieldId}-at`}>{extra.exactLabel}</label>
                    <input id={`${fieldId}-at`} type="datetime-local" value={form.reminderAt} onChange={(event) => set('reminderAt', event.target.value)} />
                  </div>
                )}
                <div className="field reminder-sound-field">
                  <label htmlFor={`${fieldId}-sound`}>{extra.soundLabel}</label>
                  <select id={`${fieldId}-sound`} value={form.reminderSound} onChange={(event) => set('reminderSound', event.target.value as ReminderSoundChoice)}>
                    <option value="default">{voice.todo.soundDefault}</option>
                    <option value="silent">{extra.silent}</option>
                    {REMINDER_SOUND_IDS.map((id) => <option key={id} value={id}>{REMINDER_SOUND_OPTIONS.find((item) => item.id === id)?.name ?? id}</option>)}
                  </select>
                </div>
              </div>
            )}
            <p className="field-hint">{voice.todo.reminderEnableHint}</p>
          </div>
        </section>

        <div className="field">
          <label htmlFor={`${fieldId}-note`}>{voice.todo.noteLabel} <span className="optional">{extra.optional}</span></label>
          <textarea
            id={`${fieldId}-note`}
            rows={3}
            maxLength={2000}
            placeholder={voice.todo.notePlaceholder}
            value={form.note}
            onChange={(event) => set('note', event.target.value)}
          />
        </div>
        {error && <div className="form-error" role="alert">{error}</div>}
      </div>
    </Modal>
  );
}
