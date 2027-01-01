import { useState } from 'react';
import { BellRing, CalendarClock, CheckCheck, CornerUpLeft, Inbox } from 'lucide-react';
import { INBOX_EXTRA, VOICE } from '../../shared/themeWorld';
import type { ReminderDelivery } from '../../shared/types';
import { errorMessage, Modal, useUi } from '../ui';

function timeLabel(reminder: ReminderDelivery): string {
  const date = new Date(reminder.scheduledAt);
  if (Number.isNaN(date.getTime())) return reminder.scheduledAt.slice(0, 16).replace('T', ' ');
  return date.toLocaleString('zh-CN', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export default function MissedInbox({
  onClose,
  onNavigate
}: {
  onClose(): void;
  onNavigate(iso: string): void;
}) {
  const ui = useUi();
  const reminders = ui.snapshot.missedReminders;
  const theme = ui.bootstrap.settings.theme;
  const voice = VOICE[theme];
  const extra = INBOX_EXTRA[theme];
  const [working, setWorking] = useState<string | null>(null);

  const dismissOne = async (reminder: ReminderDelivery) => {
    if (working) return;
    setWorking(reminder.key);
    try {
      const saved = await ui.commitSnapshot(window.suishi.reminders.dismiss(reminder.key));
      if (!saved) return;
      if (reminder.key.startsWith('occasion:')) {
        // 由下面的“去看这一天”按钮负责跳转；这里只标为已读。
      }
    } finally {
      setWorking(null);
    }
  };

  const visit = async (reminder: ReminderDelivery) => {
    if (working) return;
    setWorking(reminder.key);
    try {
      const saved = await window.suishi.reminders.dismiss(reminder.key);
      if (saved) await ui.refresh();
      onClose();
      onNavigate(reminder.navigateDate);
    } catch (error) {
      ui.notify(errorMessage(error), 'error');
    } finally {
      setWorking(null);
    }
  };

  const readAll = async () => {
    if (working || reminders.length === 0) return;
    setWorking('__all__');
    try {
      for (const reminder of reminders) await window.suishi.reminders.dismiss(reminder.key);
      await ui.refresh();
      ui.notify(extra.allReadDone, 'success');
    } catch (error) {
      ui.notify(errorMessage(error), 'error');
    } finally {
      setWorking(null);
    }
  };

  return (
    <Modal
      title={voice.inbox.title}
      eyebrow={voice.inbox.eyebrow}
      size="md"
      onClose={() => { if (!working) onClose(); }}
      footer={reminders.length > 0 ? (
        <div className="footer-actions footer-between">
          <span className="muted-caption">{extra.count.replace('{n}', String(reminders.length))}</span>
          <button className="btn btn-ghost btn-sm" onClick={() => void readAll()} disabled={working !== null}>
            <CheckCheck size={15} strokeWidth={1.7} /> {voice.inbox.markAll}
          </button>
        </div>
      ) : undefined}
    >
      {reminders.length === 0 ? (
        <div className="inbox-empty">
          <span className="inbox-empty-art"><Inbox size={34} strokeWidth={1.25} /></span>
          <h3>{voice.inbox.emptyTitle}</h3>
          <p>{voice.inbox.emptyHint}</p>
        </div>
      ) : (
        <div className="inbox-list">
          <p className="inbox-lead">
            <BellRing size={15} strokeWidth={1.6} />
            {extra.intro}
          </p>
          {reminders.map((reminder) => {
            const isWorking = working === reminder.key;
            return (
              <article key={reminder.key} className="inbox-item">
                <div className="inbox-stamp"><CalendarClock size={17} strokeWidth={1.55} /></div>
                <div className="inbox-copy">
                  <span className="inbox-time">{timeLabel(reminder)} · {reminder.entityType === 'occasion' ? voice.inbox.kindOccasion : voice.inbox.kindTodo}</span>
                  <h4>{reminder.title}</h4>
                  <p>{reminder.body}</p>
                  <div className="inbox-item-actions">
                    <button className="quiet-link" onClick={() => void visit(reminder)} disabled={working !== null}>
                      <CornerUpLeft size={13} /> {voice.inbox.open}
                    </button>
                    <button className="quiet-link is-muted" onClick={() => void dismissOne(reminder)} disabled={working !== null}>
                      {isWorking ? extra.emptying : voice.inbox.markRead}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
