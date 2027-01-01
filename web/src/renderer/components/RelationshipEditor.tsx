import { useId, useState } from 'react';
import { ArrowLeftRight, Trash2 } from 'lucide-react';
import { RELATIONSHIP_COPY } from '../../shared/themeWorld';
import type { Relationship } from '../../shared/types';
import { errorMessage, Modal, useUi } from '../ui';

interface RelationshipEditorProps {
  relationship?: Relationship;
  defaultPersonId?: string;
  onClose(): void;
}

/**
 * 直接关系只写两个人如何称呼彼此，以及一段小注。
 * 共同经历过的纪念在人物页里单独列出，不参与这里的连线。
 */
export default function RelationshipEditor({ relationship, defaultPersonId, onClose }: RelationshipEditorProps) {
  const ui = useUi();
  const { snapshot, busy } = ui;
  const copy = RELATIONSHIP_COPY[ui.bootstrap.settings.theme];
  const personAWrite = (name: string) => copy.calls.replace('{a}', name).replace('{b}', personB?.name ?? copy.fallbackB);
  const personBWrite = (name: string) => copy.calls.replace('{a}', name).replace('{b}', personA?.name ?? copy.fallbackA);
  const targetLabel = (who: 'a' | 'b') => {
    const from = who === 'a' ? (personA?.name ?? copy.fallbackA) : (personB?.name ?? copy.fallbackB);
    const to = who === 'a' ? (personB?.name ?? copy.fallbackB) : (personA?.name ?? copy.fallbackA);
    return copy.target.replace('{a}', from).replace('{b}', to);
  };
  const fieldId = useId();
  const otherFirst = snapshot.people.find((person) => person.id !== defaultPersonId);
  const [personAId, setPersonAId] = useState(
    relationship?.personAId ?? defaultPersonId ?? snapshot.people[0]?.id ?? ''
  );
  const [personBId, setPersonBId] = useState(
    relationship?.personBId ?? otherFirst?.id ?? ''
  );
  const [aCallsB, setACallsB] = useState(relationship?.aCallsB ?? '');
  const [bCallsA, setBCallsA] = useState(relationship?.bCallsA ?? '');
  const [note, setNote] = useState(relationship?.note ?? '');
  const [error, setError] = useState('');
  const [suggestionTarget, setSuggestionTarget] = useState<'a' | 'b'>('a');

  const personA = snapshot.people.find((person) => person.id === personAId);
  const personB = snapshot.people.find((person) => person.id === personBId);
  const canSave = snapshot.people.length >= 2;

  const changeA = (id: string) => {
    setPersonAId(id);
    if (id === personBId) {
      setPersonBId(snapshot.people.find((person) => person.id !== id)?.id ?? '');
    }
    setError('');
  };

  const swap = () => {
    setPersonAId(personBId);
    setPersonBId(personAId);
    setACallsB(bCallsA);
    setBCallsA(aCallsB);
    setError('');
  };

  const fillSuggestion = (label: string) => {
    if (suggestionTarget === 'a') setACallsB(label);
    else setBCallsA(label);
    setError('');
  };

  const save = async () => {
    if (busy) return;
    if (!personAId || !personBId) {
      setError(copy.errPeople);
      return;
    }
    if (personAId === personBId) {
      setError(copy.errSame);
      return;
    }
    if (!aCallsB.trim() && !bCallsA.trim()) {
      setError(copy.errNeed);
      return;
    }
    if (aCallsB.trim().length > 40 || bCallsA.trim().length > 40) {
      setError(copy.errLong);
      return;
    }
    if (note.trim().length > 500) {
      setError(copy.errNote);
      return;
    }
    try {
      const input = { personAId, personBId, aCallsB, bCallsA, note };
      const saved = await ui.commitSnapshot(
        relationship ? window.suishi.relationship.update(relationship.id, input) : window.suishi.relationship.create(input),
        relationship ? copy.savedEdit : copy.savedNew
      );
      if (saved) onClose();
    } catch (cause) {
      setError(errorMessage(cause));
    }
  };

  const remove = async () => {
    if (!relationship || busy) return;
    const confirmed = await ui.confirm({
      title: copy.confirmTitle,
      body: copy.confirmBody,
      confirmLabel: copy.confirmRemove,
      danger: true
    });
    if (!confirmed) return;
    const saved = await ui.commitSnapshot(window.suishi.relationship.remove(relationship.id), copy.removed);
    if (saved) onClose();
  };

  return (
    <Modal
      title={relationship ? copy.titleEdit : copy.titleAdd}
      eyebrow={copy.eyebrow}
      onClose={onClose}
      size="md"
      footer={
        <>
          {relationship ? (
            <button className="btn btn-danger-ghost" onClick={() => void remove()} disabled={busy}>
              <Trash2 size={15} strokeWidth={1.6} /> {copy.removeAction}
            </button>
          ) : (
            <span className="footer-note">{copy.footerNote}</span>
          )}
          <div className="footer-actions">
            <button className="btn btn-ghost" onClick={onClose} disabled={busy}>{copy.cancel}</button>
            <button className="btn btn-primary" onClick={() => void save()} disabled={busy || !canSave}>
              {busy ? copy.saving : relationship ? copy.saveEdit : copy.saveNew}
            </button>
          </div>
        </>
      }
    >
      <div className="form-body relationship-editor">
        {!canSave ? (
            <p className="form-error">{copy.needTwo}</p>
        ) : (
          <>
            <div className="relationship-note-card">
              <ArrowLeftRight size={18} strokeWidth={1.5} />
              <p>{copy.intro}</p>
            </div>
            <div className="relationship-person-pair">
              <div className="field">
                <label htmlFor={`${fieldId}-a`}>{copy.firstLabel}</label>
                <select aria-label={copy.firstAria} id={`${fieldId}-a`} value={personAId} onChange={(event) => changeA(event.target.value)}>
                  {snapshot.people.map((person) => {
                    const group = snapshot.groups.find((item) => item.id === person.groupId);
                    return <option key={person.id} value={person.id}>{person.name} · {group?.name ?? copy.ungrouped}</option>;
                  })}
                </select>
              </div>
              <button type="button" className="relationship-swap" onClick={swap} aria-label={copy.swap} title={copy.swap}>
                <ArrowLeftRight size={15} strokeWidth={1.6} />
              </button>
              <div className="field">
                <label htmlFor={`${fieldId}-b`}>{copy.secondLabel}</label>
                <select aria-label={copy.secondAria} id={`${fieldId}-b`} value={personBId} onChange={(event) => { setPersonBId(event.target.value); setError(''); }}>
                  <option value="">{copy.choose}</option>
                  {snapshot.people.filter((person) => person.id !== personAId).map((person) => {
                    const group = snapshot.groups.find((item) => item.id === person.groupId);
                    return <option key={person.id} value={person.id}>{person.name} · {group?.name ?? copy.ungrouped}</option>;
                  })}
                </select>
              </div>
            </div>
            <div className="relationship-label-pair">
              <div className="field">
                <label htmlFor={`${fieldId}-a-calls-b`}>{personAWrite(personA?.name ?? copy.fallbackA)}</label>
                <input
                  id={`${fieldId}-a-calls-b`}
                  aria-label={copy.callsAria}
                  type="text"
                  maxLength={40}
                  placeholder={copy.placeholderA}
                  value={aCallsB}
                  onFocus={() => setSuggestionTarget('a')}
                  onChange={(event) => { setACallsB(event.target.value); setError(''); }}
                />
              </div>
              <div className="field">
                <div className="field-label-row">
                  <label htmlFor={`${fieldId}-b-calls-a`}>{personBWrite(personB?.name ?? copy.fallbackB)}</label>
                  <button type="button" className="text-btn" onClick={() => { setBCallsA(aCallsB); setError(''); }} disabled={!aCallsB.trim()}>
                    {copy.copyPrev}
                  </button>
                </div>
                <input
                  id={`${fieldId}-b-calls-a`}
                  aria-label={copy.callsAriaB}
                  type="text"
                  maxLength={40}
                  placeholder={copy.placeholderB}
                  value={bCallsA}
                  onFocus={() => setSuggestionTarget('b')}
                  onChange={(event) => { setBCallsA(event.target.value); setError(''); }}
                />
              </div>
            </div>
            <div className="relationship-suggestions" aria-label={copy.suggestions}>
              <div className="relationship-suggestion-head">
                <span className="ribbon-group-label">{copy.suggestions}</span>
                <span>{copy.fill}</span>
                <button type="button" className={suggestionTarget === 'a' ? 'is-active' : ''} aria-pressed={suggestionTarget === 'a'} onClick={() => setSuggestionTarget('a')}>{targetLabel('a')}</button>
                <button type="button" className={suggestionTarget === 'b' ? 'is-active' : ''} aria-pressed={suggestionTarget === 'b'} onClick={() => setSuggestionTarget('b')}>{targetLabel('b')}</button>
              </div>
              {copy.groups.map((group) => (
                <div className="relationship-suggestion-row" key={group.title}>
                  <span className="relationship-suggestion-kind">{group.title}</span>
                  <div>
                    {group.items.map((item) => (
                      <button key={item} type="button" onClick={() => fillSuggestion(item)} title={copy.fillOne.replace('{item}', item)}>{item}</button>
                    ))}
                  </div>
                </div>
              ))}
              <p>{copy.suggestHint}</p>
            </div>
            <div className="field">
              <label htmlFor={`${fieldId}-note`}>{copy.noteLabel} <span className="optional">{copy.optional}</span></label>
              <textarea
                id={`${fieldId}-note`}
                aria-label={copy.noteAria}
                rows={3}
                maxLength={500}
                placeholder={copy.notePlaceholder}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </div>
            <p className="relationship-hint">
              {copy.hint}
            </p>
            {error && <p className="form-error" role="alert">{error}</p>}
          </>
        )}
      </div>
    </Modal>
  );
}
