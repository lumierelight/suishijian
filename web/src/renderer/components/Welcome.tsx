import { useState } from 'react';
import { Feather, FolderOpen, LoaderCircle, ShieldCheck } from 'lucide-react';
import iconUrl from '../../../assets/icon.png';
import type { ThemeId } from '../../shared/types';
import { WELCOME_COPY } from '../themeCulture';

interface WelcomeProps {
  theme: ThemeId;
  defaultDirectory: string;
  busy: boolean;
  vaultError: string | null;
  onChooseTheme(theme: ThemeId): Promise<void>;
  onCreate(seedDemo: boolean, directory: string | null): Promise<void>;
  onOpenExisting(): Promise<void>;
  onChooseFolder(): Promise<string | null>;
}

export default function Welcome({
  theme,
  defaultDirectory,
  busy,
  vaultError,
  onChooseTheme,
  onCreate,
  onOpenExisting,
  onChooseFolder
}: WelcomeProps) {
  const [directory, setDirectory] = useState<string | null>(null);
  const copy = WELCOME_COPY[theme];

  const choose = async () => {
    const picked = await onChooseFolder();
    if (picked) setDirectory(picked);
  };

  return (
    <main className={`welcome theme-${theme}`}>
      <section className="welcome-card">
        <div className="welcome-cover">
          <div className="cover-top">
            <span className="cover-mark">{copy.coverMark}</span>
            <span className="cover-year">{copy.coverYear}</span>
          </div>
          <div className="cover-center">
            <div className="cover-title">{copy.coverTitle}</div>
            <p className="cover-verse">
              {copy.coverVerse.map((line, index) => (
                <span key={line}>
                  {line}
                  {index < copy.coverVerse.length - 1 && <br />}
                </span>
              ))}
            </p>
          </div>
          <div className="cover-bottom">
            <span>{copy.coverBottomLeft}</span>
            <span className="cover-seal">{copy.coverSeal}</span>
            <span>{copy.coverBottomRight}</span>
          </div>
        </div>

        <div className="welcome-content">
          <div className="welcome-kicker">
            <img src={iconUrl} alt="" />
            <span>{copy.kicker}</span>
          </div>
          <h1>{copy.title}</h1>
          <p className="welcome-lead">{copy.lead}</p>

          <section className="welcome-theme-picker" aria-label={copy.themeLabel}>
            <div className="welcome-theme-heading">
              <strong>{copy.themeLabel}</strong>
              <small>{copy.themeHint}</small>
            </div>
            <div className="welcome-theme-options" role="radiogroup" aria-label={copy.themeLabel}>
              {(['chinese', 'greek'] as ThemeId[]).map((option) => {
                const item = copy.themeOptions[option];
                const selected = theme === option;
                return (
                  <button
                    key={option}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    className={`welcome-theme-option ${selected ? 'is-selected' : ''}`}
                    disabled={busy}
                    onClick={() => { if (!selected) void onChooseTheme(option); }}
                  >
                    <span className="welcome-theme-seal" aria-hidden="true">{item.seal}</span>
                    <span>
                      <strong>{item.name}</strong>
                      <small>{item.subtitle}</small>
                    </span>
                    <span className="welcome-theme-check" aria-hidden="true">{selected ? copy.themeCurrent : copy.themeSwitch}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {vaultError && (
            <div className="notice notice-warn" role="alert">
              <strong>{copy.errorTitle}</strong>
              <span>{vaultError}</span>
              <span>{copy.errorNote}</span>
            </div>
          )}

          <div className="welcome-options">
            <button className="welcome-option welcome-primary" disabled={busy} onClick={() => onCreate(true, directory)}>
              <span className="option-icon" aria-hidden="true">
                {busy ? <LoaderCircle size={20} className="spin" /> : <Feather size={21} strokeWidth={1.5} />}
              </span>
              <span className="option-copy">
                <strong>{busy ? copy.opening : copy.demoTitle}</strong>
                <small>{copy.demoBody}</small>
              </span>
              <span className="option-arrow">{copy.demoArrow}</span>
            </button>

            <button
              className="welcome-option"
              disabled={busy}
              onClick={() => onCreate(false, directory)}
              aria-label={copy.blankTitle}
            >
              <span className="option-icon is-ink option-seal" aria-hidden="true">
                {copy.blankSeal}
              </span>
              <span className="option-copy">
                <strong>{copy.blankTitle}</strong>
                <small>{copy.blankBody}</small>
              </span>
              <span className="option-arrow">{copy.blankArrow}</span>
            </button>
          </div>

          <div className="welcome-divider">
            <span>{copy.divider}</span>
          </div>

          <button className="welcome-open" disabled={busy} onClick={() => void onOpenExisting()}>
            <FolderOpen size={17} strokeWidth={1.6} />
            {copy.openExisting}
          </button>

          <div className="store-location">
            <div>
              <span className="field-caption">{copy.directoryLabel}</span>
              <code title={directory ?? defaultDirectory}>{directory ?? defaultDirectory}</code>
            </div>
            <button className="text-btn" disabled={busy} onClick={() => void choose()}>
              {copy.change}
            </button>
          </div>

          <p className="welcome-privacy">
            <ShieldCheck size={15} strokeWidth={1.6} />
            {copy.privacy}
          </p>
        </div>
      </section>
      <footer className="welcome-foot">{copy.footer}</footer>
    </main>
  );
}
