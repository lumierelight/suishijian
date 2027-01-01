import type { CSSProperties } from 'react';
import type { ThemeId } from '../../shared/types';

/**
 * 人物册卷首不再用三个无名的“人”来比附一切关系。
 * 爱琴海从亚里士多德的灵魂三分出发；听竹从孟子四端出发。
 * 它们都是自己文化里“人如何成其为人”的图谱，和而后的人物小传相呼应。
 */
const SOUL_SCENES: Record<ThemeId, {
  title: string;
  eyebrow: string;
  intro: string;
  marks: { glyph: string; name: string; greek?: string; gloss: string; color: string }[];
  foot: string;
  source: string;
}> = {
  greek: {
    title: '灵魂',
    eyebrow: '亚里士多德 · Ψυχή 灵魂三分',
    intro: '理性、血气与欲求，不是互相排斥的三块，而是同一个人身上彼此听劝的三重活动。',
    marks: [
      { glyph: '理', name: '理性', greek: 'λόγος', gloss: '思辨 · 权衡', color: 'var(--cinnabar)' },
      { glyph: '气', name: '血气', greek: 'θυμός', gloss: '热忱 · 勇气', color: '#a65a43' },
      { glyph: '欲', name: '欲求', greek: 'ἐπιθυμία', gloss: '向往 · 节制', color: '#8a6a35' }
    ],
    foot: '德性不是把人削成同一种模样，而是让他的每一重活动，都恰如其分。',
    source: '据《尼各马可伦理学》Ⅰ.13 与Ⅱ'
  },
  chinese: {
    title: '心性',
    eyebrow: '孟子 · 四端',
    intro: '恻隐、羞恶、辞让、是非，四者人人本有。交友与自省，不过把这一点端倪养得充实。',
    marks: [
      { glyph: '恻', name: '恻隐', gloss: '不忍其伤', color: '#4d7a68' },
      { glyph: '羞', name: '羞恶', gloss: '知所当耻', color: '#a65a43' },
      { glyph: '让', name: '辞让', gloss: '相与有节', color: '#8a6a35' },
      { glyph: '是', name: '是非', gloss: '明辨可否', color: '#4b6470' }
    ],
    foot: '恻隐之心，仁之端也；羞恶之心，义之端也；辞让之心，礼之端也；是非之心，智之端也。',
    source: '《孟子 · 公孙丑上》'
  }
};

export default function FriendshipScene({ theme }: { theme: ThemeId }) {
  const scene = SOUL_SCENES[theme];
  return (
    <section className={`soul-scene soul-scene-${theme}`} aria-label={`${scene.title} · ${scene.eyebrow}`}>
      <div className="soul-scene-head">
        <span>{scene.eyebrow}</span>
        <h3>{scene.title}</h3>
        <p>{scene.intro}</p>
      </div>
      <div className="soul-marks" role="list">
        {scene.marks.map((mark) => (
          <div className="soul-mark" role="listitem" key={mark.name}>
            <span className="soul-mark-disc" style={{ '--soul-ink': mark.color } as CSSProperties} aria-hidden="true">
              {mark.glyph}
            </span>
            <strong>{mark.name}</strong>
            {mark.greek ? <em className="soul-mark-greek" lang="el">{mark.greek}</em> : null}
            <small>{mark.gloss}</small>
          </div>
        ))}
      </div>
      <p className="soul-scene-foot">“{scene.foot}”<span>—— {scene.source}</span></p>
    </section>
  );
}
