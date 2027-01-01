import { useEffect, useRef, useState } from 'react';
import { Modal } from '../ui';
import type { ThemeId } from '../../shared/types';
import { INTRO_AUTHOR, INTRO_CONTACT, INTRO_SECTIONS, INTRO_SUBTITLE, INTRO_TITLE } from '../introContent';

const INTRO_VIDEO_NOTE = '成片：岁时笺 2.0 正片与 lumière 个人短片接在一起，约 1 分钟。';

/**
 * 「说明」—— 设置里点开后弹出的一页单独的纸：内嵌唯一一支成片（拼接成片）+ 程序介绍全文。
 * 初次使用（autoPlay）时自动从头播放成片；之后可随时从设置里再翻开。
 */
export default function IntroSheet({ theme, autoPlay = false, onClose }: { theme: ThemeId; autoPlay?: boolean; onClose(): void }) {
  const [src, setSrc] = useState('');
  const [loadError, setLoadError] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const autoPlayed = useRef(false);

  useEffect(() => {
    let alive = true;
    window.suishi.media.introUrls()
      .then((next) => {
        if (!alive) return;
        if (next.combined) setSrc(next.combined);
        else setLoadError('影片没有找到。');
      })
      .catch((error) => { if (alive) setLoadError('影片没有找到：' + (error instanceof Error ? error.message : String(error))); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !src) return;
    video.load();
    if (autoPlay && !autoPlayed.current) {
      autoPlayed.current = true;
      const started = video.play();
      if (started && typeof started.catch === 'function') started.catch(() => { /* 自动播放被策略拦下时，留着播放键由用户点开 */ });
    }
  }, [src, autoPlay]);

  return (
    <Modal title="说明" eyebrow={`${INTRO_TITLE} · ${INTRO_SUBTITLE}`} size="xl" className="intro-modal" theme={theme} onClose={onClose}>
      <div className="intro-sheet" data-testid="intro-sheet">
        <div className="intro-film">
          {src ? (
            <video
              ref={videoRef}
              className="intro-video"
              data-testid="intro-video"
              controls
              playsInline
              preload="metadata"
              src={src}
            />
          ) : (
            <div className="intro-video intro-video-empty">{loadError || '正在展开胶片…'}</div>
          )}
          <p className="intro-film-note">{INTRO_VIDEO_NOTE}</p>
        </div>

        <div className="intro-text">
          <header className="intro-head">
            <h3>{INTRO_TITLE}</h3>
            <span>{INTRO_SUBTITLE}</span>
          </header>
          <p className="intro-byline" data-testid="intro-author">作者：{INTRO_AUTHOR}</p>
          {INTRO_SECTIONS.map((section) => (
            <section key={section.title} className="intro-sec">
              <h4>{section.title}</h4>
              {section.blocks.map((block, blockIndex) => (
                block.kind === 'paragraph'
                  ? <p key={blockIndex}>{block.text}</p>
                  : (
                    <ul key={blockIndex}>
                      {(block.items ?? []).map((item, itemIndex) => (
                        <li key={itemIndex}>
                          {item.lead ? <><strong>{item.lead}：</strong></> : null}
                          {item.text}
                        </li>
                      ))}
                    </ul>
                  )
              ))}
            </section>
          ))}
          <footer className="intro-contact">
            <span>联系我</span>
            <a href={`mailto:${INTRO_CONTACT}`}>{INTRO_CONTACT}</a>
          </footer>
          <p className="intro-sign" aria-hidden="true">—— {INTRO_AUTHOR}</p>
        </div>
      </div>
    </Modal>
  );
}
