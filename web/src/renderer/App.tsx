import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, RefreshCw, X } from 'lucide-react';
import type { ConfirmOptions, ToastTone, UiApi } from './ui';
import { errorMessage, Modal, UiContext, cx } from './ui';
import type { Bootstrap, Occasion, ThemeId, Todo, VaultSnapshot } from '../shared/types';
import { parseIsoParts, todayIso } from '../shared/date';
import Header from './components/Header';
import Welcome from './components/Welcome';
import CalendarPanel from './components/CalendarPanel';
import DayPanel, { DayDetailModal, type DayActions } from './components/DayPanel';
import OccasionEditor from './components/OccasionEditor';
import TodoEditor from './components/TodoEditor';
import PeopleDialog from './components/PeopleDialog';
import DataSettingsDialog from './components/DataSettingsDialog';
import IntroSheet from './components/IntroSheet';
import MissedInbox from './components/MissedInbox';
import DiaryBoard from './components/DiaryBoard';
import OccasionBoard from './components/OccasionBoard';
import TodoBoard from './components/TodoBoard';
import QuoteFooter from './components/QuoteFooter';
import ThemeScene from './components/ThemeScene';
import { playReminderSound } from './theme';
import { seasonalContextFor, VOICE, worldOf } from './themeCulture';

type AppDialog = 'people' | 'data' | 'inbox' | null;
type BoardState = { kind: 'occasions' | 'todos'; date?: string } | null;
interface OccasionEditorState { occasion?: Occasion; defaultDate?: string }
interface TodoEditorState { todo?: Todo; defaultDate?: string }
interface ToastItem { id: number; message: string; tone: ToastTone }

let toastSequence = 0;

function isoOf(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function LoadingPage() {
  return (
    <main className="loading-page">
      <div className="loading-mark">岁</div>
      <p>正在翻开册页…</p>
      <span className="loading-line" />
    </main>
  );
}

export default function App() {
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null);
  const [fatalError, setFatalError] = useState('');
  const [today, setToday] = useState(todayIso());
  const [hour, setHour] = useState(() => new Date().getHours());
  const [selectedDate, setSelectedDate] = useState(today);
  const [view, setView] = useState(() => {
    const parts = parseIsoParts(today);
    return { year: parts?.year ?? 2026, month: parts?.month ?? 1 };
  });
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [dialog, setDialog] = useState<AppDialog>(null);
  const [introOpen, setIntroOpen] = useState(false);
  const [board, setBoard] = useState<BoardState>(null);
  const [diaryDate, setDiaryDate] = useState<string | null>(null);
  const [occasionEditor, setOccasionEditor] = useState<OccasionEditorState | null>(null);
  const [todoEditor, setTodoEditor] = useState<TodoEditorState | null>(null);
  const [dayDetailOpen, setDayDetailOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmOptions | null>(null);
  const confirmResolver = useRef<((value: boolean) => void) | null>(null);
  const previousToday = useRef(today);
  const settingsRef = useRef(bootstrap?.settings);
  settingsRef.current = bootstrap?.settings;
  const activeTheme = bootstrap?.settings.theme ?? 'chinese';
  const voice = VOICE[activeTheme];
  const world = worldOf(activeTheme);

  const notify = useCallback((message: string, tone: ToastTone = 'info') => {
    const id = ++toastSequence;
    setToasts((current) => [...current, { id, message, tone }].slice(-4));
    window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
    }, tone === 'error' ? 6500 : 3800);
  }, []);

  const dismissToast = (id: number) => setToasts((current) => current.filter((toast) => toast.id !== id));

  const refresh = useCallback(async () => {
    try {
      const next = await window.suishi.bootstrap();
      setBootstrap(next);
    } catch (error) {
      notify(errorMessage(error), 'error');
    }
  }, [notify]);

  const navigateTo = useCallback((iso: string) => {
    const parts = parseIsoParts(iso);
    if (!parts || parts.year < 1900 || parts.year > 2100) return;
    setSelectedDate(iso);
    setView({ year: parts.year, month: parts.month });
  }, []);

  const commitSnapshot = useCallback(async (
    operation: Promise<VaultSnapshot>,
    successMessage?: string
  ): Promise<VaultSnapshot | null> => {
    if (busyRef.current) return null;
    busyRef.current = true;
    setBusy(true);
    try {
      const snapshot = await operation;
      setBootstrap((current) => (current ? { ...current, vault: snapshot } : current));
      if (successMessage) notify(successMessage, 'success');
      return snapshot;
    } catch (error) {
      notify(errorMessage(error), 'error');
      return null;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [notify]);

  const confirm = useCallback((options: ConfirmOptions): Promise<boolean> => {
    if (confirmResolver.current) confirmResolver.current(false);
    return new Promise<boolean>((resolve) => {
      confirmResolver.current = resolve;
      setConfirmState(options);
    });
  }, []);

  const settleConfirm = (value: boolean) => {
    const resolver = confirmResolver.current;
    confirmResolver.current = null;
    setConfirmState(null);
    resolver?.(value);
  };

  useEffect(() => {
    let alive = true;
    window.suishi.bootstrap()
      .then((next) => {
        if (!alive) return;
        setBootstrap(next);
        if (next.introAutoShow) {
          setIntroOpen(true);
          void window.suishi.intro.ack();
        }
      })
      .catch((error) => { if (alive) setFatalError(errorMessage(error)); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const offReminders = window.suishi.onRemindersChanged(() => { void refresh(); });
    const offSettings = window.suishi.onSettingsChanged((settings) => {
      setBootstrap((current) => (current ? { ...current, settings } : current));
    });
    const offVault = window.suishi.onVaultChanged((vault) => {
      setBootstrap((current) => (current ? { ...current, vault } : current));
    });
    const offSound = window.suishi.onReminderSound((sound) => {
      const settings = settingsRef.current;
      if (sound && settings) void playReminderSound(sound, settings.reminderSoundEnabled, settings.reminderVolume);
    });
    const offNavigate = window.suishi.onNavigateDate((iso) => {
      navigateTo(iso);
      setDayDetailOpen(false);
      setDialog(null);
    });
    return () => {
      offReminders();
      offSettings();
      offVault();
      offSound();
      offNavigate();
    };
  }, [refresh, navigateTo]);

  useEffect(() => {
    const theme = bootstrap?.settings.theme ?? 'chinese';
    document.documentElement.dataset.theme = theme;
    document.body.dataset.theme = theme;
  }, [bootstrap?.settings.theme]);

  const selectTheme = async (next: ThemeId) => {
    if (busyRef.current) return;
    try {
      const updated = await window.suishi.settings.update({ theme: next });
      setBootstrap(updated);
      if (updated.vault) {
        notify(VOICE[next].toast[next === 'greek' ? 'switchedToGreek' : 'switchedToChinese'], 'success');
      }
    } catch (error) { notify(errorMessage(error), 'error'); }
  };

  const toggleTheme = () => selectTheme(bootstrap?.settings.theme === 'greek' ? 'chinese' : 'greek');

  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = todayIso();
      setToday((current) => (current === now ? current : now));
      setHour(new Date().getHours());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (previousToday.current !== today) {
      if (selectedDate === previousToday.current) navigateTo(today);
      previousToday.current = today;
    }
  }, [today, selectedDate, navigateTo]);

  const createVault = async (seedDemo: boolean, directory: string | null) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const next = await window.suishi.vault.create(seedDemo, directory);
      setBootstrap(next);
      const now = todayIso();
      setToday(now);
      const parts = parseIsoParts(now);
      if (parts) setView({ year: parts.year, month: parts.month });
      setSelectedDate(now);
      notify(seedDemo ? VOICE[next.settings.theme].toast.demoOpened : VOICE[next.settings.theme].toast.blankOpened, 'success');
    } catch (error) {
      const message = errorMessage(error);
      setBootstrap((current) => (current ? { ...current, vaultError: message } : current));
      notify(message, 'error');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const openExisting = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const opened = await window.suishi.vault.openExisting();
      if (opened) {
        setBootstrap(opened);
        const now = todayIso();
        setToday(now);
        const parts = parseIsoParts(now);
        if (parts) setView({ year: parts.year, month: parts.month });
        setSelectedDate(now);
        notify(VOICE[opened.settings.theme].toast.vaultOpened, 'success');
      }
    } catch (error) {
      notify(errorMessage(error), 'error');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const snapshot = bootstrap?.vault ?? null;
  const uiValue = useMemo<UiApi | null>(() => {
    if (!bootstrap || !bootstrap.vault) return null;
    return {
      bootstrap,
      snapshot: bootstrap.vault,
      today,
      busy,
      commitSnapshot,
      refresh,
      notify,
      confirm
    };
  }, [bootstrap, today, busy, commitSnapshot, refresh, notify, confirm]);

  if (fatalError && !bootstrap) {
    return (
      <main className="fatal-page">
        <AlertCircle size={32} strokeWidth={1.35} />
        <h1>册页没有顺利翻开</h1>
        <p>{fatalError}</p>
        <button className="btn btn-primary" onClick={() => window.location.reload()}>
          <RefreshCw size={15} /> 再试一次
        </button>
      </main>
    );
  }

  if (!bootstrap) return <LoadingPage />;

  if (!snapshot || !uiValue) {
    return (
      <>
        <Welcome
          theme={bootstrap.settings.theme}
          defaultDirectory={bootstrap.defaultVaultDir}
          busy={busy}
          vaultError={bootstrap.vaultError}
          onChooseTheme={selectTheme}
          onCreate={createVault}
          onOpenExisting={openExisting}
          onChooseFolder={() => window.suishi.vault.chooseFolder()}
        />
        {introOpen && (
          <IntroSheet
            theme={bootstrap.settings.theme}
            autoPlay
            onClose={() => setIntroOpen(false)}
          />
        )}
      </>
    );
  }

  const changeMonth = (year: number, month: number) => {
    if (year < 1900 || year > 2100) return;
    setView({ year, month });
    const old = parseIsoParts(selectedDate);
    const daysInTarget = new Date(year, month, 0).getDate();
    const day = Math.min(old?.day ?? 1, daysInTarget);
    setSelectedDate(isoOf(year, month, day));
  };

  const dayActions: DayActions = {
    onAddOccasion: (date) => setOccasionEditor({ defaultDate: date }),
    onEditOccasion: (occasion) => setOccasionEditor({ occasion }),
    onAddTodo: (date) => setTodoEditor({ defaultDate: date }),
    onEditTodo: (todo) => setTodoEditor({ todo }),
    onOpenDiary: (date) => setDiaryDate(date)
  };
  const missedCount = snapshot.missedReminders.length;

  return (
    <UiContext.Provider value={uiValue}>
      <div className={`app-backdrop theme-${bootstrap.settings.theme}`} aria-hidden="true">
        <ThemeScene
          theme={bootstrap.settings.theme}
          season={seasonalContextFor(today, bootstrap.settings.theme).season}
          hour={hour}
        />
      </div>
      <div className={`app-page theme-${bootstrap.settings.theme}`}>
        <Header
          missedCount={missedCount}
          theme={bootstrap.settings.theme}
          onToday={() => navigateTo(todayIso())}
          onOpenPeople={() => setDialog('people')}
          onOpenDiary={() => setDiaryDate(selectedDate)}
          onOpenOccasions={() => setBoard({ kind: 'occasions' })}
          onOpenTodos={() => setBoard({ kind: 'todos' })}
          onOpenData={() => setDialog('data')}
          onOpenInbox={() => setDialog('inbox')}
          onToggleTheme={() => void toggleTheme()}
        />
        <main className="workspace">
          <QuoteFooter />
          <CalendarPanel
            viewYear={view.year}
            viewMonth={view.month}
            selectedDate={selectedDate}
            today={today}
            snapshot={snapshot}
            onSelect={navigateTo}
            onMonthChange={changeMonth}
            onOpenDay={() => setDayDetailOpen(true)}
          />
          <DayPanel
            key={selectedDate}
            iso={selectedDate}
            today={today}
            actions={{ ...dayActions, onExpand: () => setDayDetailOpen(true) }}
          />
        </main>
        <footer className="app-foot app-colophon">
          <span>岁时笺</span><i /><span>{world.footer.center}</span><i /><span>{world.footer.offline}</span>
        </footer>
      </div>

      {/* 弹层不放在页面容器内，却同样需要主题变量与主题细节。 */}
      <div className={`overlay-root theme-${bootstrap.settings.theme}`}>
      {dayDetailOpen && (
        <DayDetailModal
          iso={selectedDate}
          today={today}
          onClose={() => setDayDetailOpen(false)}
          actions={dayActions}
        />
      )}

      {occasionEditor && (
        <OccasionEditor
          occasion={occasionEditor.occasion}
          defaultDate={occasionEditor.defaultDate}
          today={today}
          onClose={() => setOccasionEditor(null)}
          onManagePeople={() => setDialog('people')}
        />
      )}

      {todoEditor && (
        <TodoEditor
          todo={todoEditor.todo}
          defaultDate={todoEditor.defaultDate}
          today={today}
          onClose={() => setTodoEditor(null)}
        />
      )}

      {dialog === 'people' && <PeopleDialog onClose={() => setDialog(null)} />}
      {dialog === 'data' && <DataSettingsDialog onClose={() => setDialog(null)} />}
      {dialog === 'inbox' && (
        <MissedInbox
          onClose={() => setDialog(null)}
          onNavigate={(iso) => navigateTo(iso)}
        />
      )}
      {board?.kind === 'occasions' && (
        <OccasionBoard
          initialDate={board.date}
          onClose={() => setBoard(null)}
          onEdit={(occasion) => setOccasionEditor({ occasion })}
          onAdd={(date) => setOccasionEditor({ defaultDate: date ?? selectedDate })}
        />
      )}
      {board?.kind === 'todos' && (
        <TodoBoard
          initialDate={board.date}
          onClose={() => setBoard(null)}
          onEdit={(todo) => setTodoEditor({ todo })}
          onAdd={(date) => setTodoEditor({ defaultDate: date ?? selectedDate })}
        />
      )}
      {diaryDate && (
        <DiaryBoard
          initialDate={diaryDate}
          onClose={() => setDiaryDate(null)}
          onOpenOccasions={(date) => setBoard({ kind: 'occasions', date })}
          onOpenTodos={(date) => setBoard({ kind: 'todos', date })}
          onOpenCalendar={(date) => navigateTo(date)}
        />
      )}

      {confirmState && (
        <Modal
          title={confirmState.title}
          eyebrow={voice.confirm.eyebrow}
          size="sm"
          onClose={() => settleConfirm(false)}
          footer={
            <div className="footer-actions footer-right">
              <button className="btn btn-ghost" onClick={() => settleConfirm(false)}>
                {confirmState.cancelLabel ?? voice.confirm.cancel}
              </button>
              <button
                className={cx('btn', confirmState.danger ? 'btn-danger' : 'btn-primary')}
                onClick={() => settleConfirm(true)}
              >
                {confirmState.confirmLabel ?? voice.confirm.confirm}
              </button>
            </div>
          }
        >
          <p className="confirm-body">{confirmState.body}</p>
        </Modal>
      )}

      <div className="toast-stack" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={cx('toast', `toast-${toast.tone}`)} role="status">
            {toast.tone === 'success' ? <CheckCircle2 size={16} /> : toast.tone === 'error' ? <AlertCircle size={16} /> : <Info size={16} />}
            <span>{toast.message}</span>
            <button onClick={() => dismissToast(toast.id)} aria-label={voice.confirm.closeToast}><X size={13} /></button>
          </div>
        ))}
      </div>
      </div>
      {introOpen && (
        <IntroSheet
          theme={bootstrap.settings.theme}
          autoPlay
          onClose={() => setIntroOpen(false)}
        />
      )}
    </UiContext.Provider>
  );
}
