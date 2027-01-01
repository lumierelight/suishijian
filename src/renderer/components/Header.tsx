import { Bell, BookHeart, CalendarHeart, Database, ListChecks, Palette, UsersRound } from 'lucide-react';
import type { ThemeId } from '../../shared/types';
import { VOICE, fillCopy } from '../themeCulture';

interface HeaderProps {
  missedCount: number;
  theme: ThemeId;
  onOpenPeople: () => void;
  onOpenDiary: () => void;
  onOpenOccasions: () => void;
  onOpenTodos: () => void;
  onOpenData: () => void;
  onOpenInbox: () => void;
  onToday: () => void;
  onToggleTheme: () => void;
}

export default function Header({ missedCount, theme, onOpenPeople, onOpenDiary, onOpenOccasions, onOpenTodos, onOpenData, onOpenInbox, onToday, onToggleTheme }: HeaderProps) {
  const voice = VOICE[theme];
  return (
    <header className="topbar">
      <div className="brand" aria-label="岁时笺">
        <span className="brand-seal" aria-hidden="true">
            岁
        </span>
        <div>
          <div className="brand-name">岁时笺</div>
          <div className="brand-tagline">{voice.header.subtitle}</div>
        </div>
      </div>
      <nav className="top-actions" aria-label="常用入口">
        <button className="top-action" onClick={onToday} title={voice.header.today}>
          <span className="today-glyph" aria-hidden="true">
            {voice.calendar.today}
          </span>
          <span className="top-action-label">{voice.header.today}</span>
        </button>
        <button className="top-action diary-action" onClick={onOpenDiary} title={voice.header.diaryTitle}>
          <BookHeart size={18} strokeWidth={1.6} aria-hidden="true" />
          <span className="top-action-label">{voice.header.diary}</span>
        </button>
        <button className="top-action" onClick={onOpenOccasions} title={voice.header.occasionsTitle}>
          <CalendarHeart size={18} strokeWidth={1.6} aria-hidden="true" />
          <span className="top-action-label">{voice.header.occasions}</span>
        </button>
        <button className="top-action" onClick={onOpenTodos} title={voice.header.todosTitle}>
          <ListChecks size={18} strokeWidth={1.6} aria-hidden="true" />
          <span className="top-action-label">{voice.header.todos}</span>
        </button>
        <button className="top-action" onClick={onOpenPeople} title={voice.header.peopleTitle}>
          <UsersRound size={18} strokeWidth={1.6} aria-hidden="true" />
          <span className="top-action-label">{voice.header.people}</span>
        </button>
        <button className="top-action theme-action" onClick={onToggleTheme} title={voice.header.switchTheme}>
          <Palette size={17} strokeWidth={1.6} aria-hidden="true" />
          <span className="top-action-label">{voice.header.switchTheme}</span>
        </button>
        <button className="top-action" onClick={onOpenData} title={voice.header.settingsTitle}>
          <Database size={17} strokeWidth={1.6} aria-hidden="true" />
          <span className="top-action-label">{voice.header.settings}</span>
        </button>
        <button
          className="top-action bell-action"
          onClick={onOpenInbox}
          title={missedCount > 0 ? fillCopy(voice.header.reminderCount, { n: missedCount }) : voice.header.inbox}
          aria-label={missedCount > 0 ? `${voice.header.inbox}，${fillCopy(voice.header.reminderCount, { n: missedCount })}` : voice.header.inbox}
        >
          <Bell size={18} strokeWidth={1.6} aria-hidden="true" />
          {missedCount > 0 && <span className="bell-count">{missedCount > 99 ? '99+' : missedCount}</span>}
        </button>
      </nav>
    </header>
  );
}
