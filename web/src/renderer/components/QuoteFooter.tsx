import { useEffect, useState } from 'react';
import { Heart, RefreshCw } from 'lucide-react';
import { quoteForDay } from '../theme';
import { QUOTE_RAIL_COPY, seasonalContextFor, TIME_KEEPERS, VOICE, worldOf } from '../themeCulture';
import { useUi } from '../ui';
import { todayIso } from '../../shared/date';
import TimeFigure from './TimeFigure';

/** 三栏主界面的左栏“题签”：先读一个主题的定场之句，再翻今日可换的一页。 */
export default function QuoteFooter() {
  const ui = useUi();
  const settings = ui.bootstrap.settings;
  const theme = settings.theme;
  const [shift, setShift] = useState(0);
  const [liking, setLiking] = useState(false);
  const [loreOpen, setLoreOpen] = useState(false);
  const [viewedPhase, setViewedPhase] = useState<string | null>(null);
  useEffect(() => { setShift(0); setViewedPhase(null); setLoreOpen(false); }, [settings.theme]);
  const quote = quoteForDay(theme, settings.quoteFavorites, shift);
  const liked = settings.quoteFavorites.includes(quote.id);
  const season = seasonalContextFor(todayIso(), theme);
  const viewed = season.phases.find((item) => item.key === viewedPhase) ?? season.phase;
  const seasonRoles = Object.values(worldOf(theme).roles).filter((role) => role.elements.includes(season.phaseKey));
  const viewedRoles = Object.values(worldOf(theme).roles).filter((role) => role.elements.includes(viewed.key));
  const world = worldOf(theme);
  const voice = VOICE[theme];
  const keepers = TIME_KEEPERS[theme];
  const railCopy = QUOTE_RAIL_COPY[theme];

  const toggleFavorite = async () => {
    if (liking) return;
    setLiking(true);
    try {
      const next = liked ? settings.quoteFavorites.filter((id) => id !== quote.id) : [...settings.quoteFavorites, quote.id];
      await window.suishi.settings.update({ quoteFavorites: next });
      await ui.refresh();
      ui.notify(liked ? railCopy.unlikeToast : railCopy.likeToast, 'success');
    } catch (error) {
      ui.notify(error instanceof Error ? error.message : railCopy.likeError, 'error');
    } finally { setLiking(false); }
  };

  const openPhase = (key: string) => {
    setViewedPhase(key);
    setLoreOpen((open) => !(open && viewedPhase === key));
  };

  return (
    <aside className={`quote-rail paper-card theme-motif-${theme}`} aria-label={railCopy.asideAria}>
      <div className="quote-rail-head">
        <span className="quote-rail-kicker">{theme === 'greek' ? '世界 · Κόσμος' : '四时 · 岁序'}</span>
        <span className="quote-rail-season">{season.boundaryTerm}后 · {season.phase.name}当令</span>
      </div>
      <div className="quote-rail-body">
        <div className={`quote-rail-tagline quote-hero quote-hero-${theme}`}>
          <span className="quote-hero-seal">{world.hero.seal}</span>
          <blockquote className="quote-hero-block">
            <p className="quote-hero-main">{world.hero.quote}</p>
            {world.hero.original ? <p className="quote-hero-original" lang={theme === 'greek' ? 'el' : undefined}>{world.hero.original}</p> : null}
            {world.hero.gloss ? <p className="quote-hero-gloss">{world.hero.gloss}</p> : null}
            <cite className="quote-hero-source">— {world.hero.source}</cite>
          </blockquote>
        </div>
        <div className="quote-rail-keepers" aria-label={world.scene.timeFigure}>
          <p className="quote-rail-keepers-primary">{keepers.primary}</p>
          <p className="quote-rail-keepers-secondary">{keepers.secondary.join(' · ')}</p>
        </div>
        <div className="quote-rail-timefigure">
          <TimeFigure theme={theme} season={season.season} />
        </div>
        <div className="quote-rail-rule" aria-hidden="true"><i /><b>{theme === 'greek' ? '◆' : '岁'} </b><i /></div>
        <div className="quote-rail-daily-head"><span>{voice.diary.quoteLabel}</span><small>{railCopy.tipSwap}</small></div>
        <div className={`quote-copy quote-copy-${theme}`} title={`${quote.text} —— ${quote.author}《${quote.source}》`}>
          <span className="quote-original" lang={theme === 'greek' ? 'el' : undefined}>{quote.original}</span>
          <span className="quote-translation">{quote.text}</span>
          <span className="quote-author">— {quote.author}<small> · {quote.source}</small></span>
        </div>
        <div className="quote-rail-actions">
          <button className="quote-cycle" onClick={() => setShift((value) => value + 1)} title={railCopy.cycle} aria-label={railCopy.cycle}>
            <RefreshCw size={13} strokeWidth={1.7} />
            <span>{railCopy.cycle}</span>
          </button>
          <button className={`quote-like ${liked ? 'is-liked' : ''}`} onClick={(event) => { event.stopPropagation(); void toggleFavorite(); }} disabled={liking} title={liked ? railCopy.likedTitle : railCopy.likeTitle} aria-label={liked ? railCopy.likedTitle : railCopy.likeTitle}>
            <Heart size={14} strokeWidth={1.7} fill={liked ? 'currentColor' : 'none'} />
            <span>{liked ? railCopy.liked : railCopy.like}</span>
          </button>
        </div>
      </div>
      <section className={`season-compass season-compass-${theme}`} aria-label={world.ringName}>
        <div className="season-compass-head">
          <span className="season-compass-title">{world.ringName}</span>
          <span className="season-compass-now">{season.phase.name} · {season.phase.companion}</span>
        </div>
        <div className="element-compass" role="group" aria-label={railCopy.elementGroupAria}>
          {season.phases.map((phase) => (
            <button
              key={phase.key}
              type="button"
              className={`element-step ${phase.key === season.phaseKey ? 'is-current' : ''} ${loreOpen && viewed.key === phase.key ? 'is-viewed' : ''}`}
              onClick={() => openPhase(phase.key)}
              aria-label={`${phase.name}${phase.greekName ? ` · ${phase.greekName}` : ''}，${phase.seasonName}，${phase.companion}`}
              aria-pressed={loreOpen && viewed.key === phase.key}
              title={`${phase.name}${phase.greekName ? ` · ${phase.greekName}` : ''} · ${phase.companion}`}
            >
              <span className="element-mark">{phase.mark}</span>
              {phase.greekName ? <span className="element-greek" lang="el">{phase.greekName}</span> : null}
              <span className="element-virtue">{phase.companion}</span>
            </button>
          ))}
        </div>
        <div className={`element-lore ${loreOpen ? 'is-open' : ''}`} aria-live="polite">
          {loreOpen ? (
            <>
              <div className="element-lore-title"><span>{viewed.name}{viewed.greekName ? <small lang="el"> {viewed.greekName} · {viewed.roman}</small> : null}</span><em>{viewed.seasonName} · {viewed.companion}</em></div>
              <p>{viewed.note}</p>
              <small>{world.phaseNote}</small>
            </>
          ) : (
            <p className="element-lore-hint">
              {`${season.phase.name}当令，配${season.phase.companion}。今日也宜「${seasonRoles[0]?.label ?? world.roles.diary.label}」。点一枚小印，读它在一天里的意思。`}
            </p>
          )}
          {loreOpen && viewedRoles.length > 0 ? (
            <ul className="element-practice" aria-label={railCopy.practiceAria.replace('{name}', viewed.name)}>
              {viewedRoles.slice(0, 4).map((role) => (
                <li key={role.role}><b>{role.label}</b><span>{role.caption}</span><small>{role.line}</small></li>
              ))}
            </ul>
          ) : null}
        </div>
      </section>
      <div className="quote-rail-end">
        <span>{railCopy.end}</span>
        <small>{world.footer.center}</small>
      </div>
    </aside>
  );
}
