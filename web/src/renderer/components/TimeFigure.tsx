import type { ThemeId } from '../../shared/types';
import type { SeasonKey } from '../themeCulture';

const GREEK_SEASONS: { key: SeasonKey; label: string; x: number; y: number }[] = [
  { key: 'spring', label: '春 · 气', x: 180, y: 17 },
  { key: 'summer', label: '夏 · 火', x: 326, y: 84 },
  { key: 'autumn', label: '秋 · 土', x: 180, y: 141 },
  { key: 'winter', label: '冬 · 水', x: 34, y: 84 }
];

const CHINESE_GODS: { key: SeasonKey; name: string; x: number; y: number }[] = [
  { key: 'spring', name: '句芒 · 春', x: 34, y: 25 },
  { key: 'summer', name: '祝融 · 夏', x: 326, y: 25 },
  { key: 'autumn', name: '蓐收 · 秋', x: 326, y: 137 },
  { key: 'winter', name: '玄冥 · 冬', x: 34, y: 137 }
];

const RAYS = Array.from({ length: 16 }, (_, index) => index * 22.5);

/** Aion is drawn without a portrait likeness: a winged time-figure held inside the ring of seasons. */
function AionFigure({ season }: { season: SeasonKey }) {
  return (
    <div className="theme-time-figure aion-figure" role="img" aria-label="永恒时间立于黄道四时之环中">
      <svg viewBox="0 0 360 158" aria-hidden="true">
        <ellipse className="aion-ring" cx="180" cy="79" rx="114" ry="56" />
        <ellipse className="aion-ring-inner" cx="180" cy="79" rx="98" ry="46" />
        <g className="aion-rays">
          {RAYS.map((angle) => (
            <line key={angle} x1="180" y1="27" x2="180" y2="17" transform={`rotate(${angle} 180 79)`} />
          ))}
          {GREEK_SEASONS.map((item) => (
            <circle key={item.key} className={item.key === season ? 'is-current' : ''} cx={item.x === 34 ? 66 : item.x === 326 ? 294 : 180} cy={item.y === 17 ? 23 : item.y === 141 ? 135 : 79} r="4.5" />
          ))}
        </g>
        <g className="aion-wings">
          <path d="M166 88 C132 72 114 43 78 50 C98 63 108 79 127 86 C111 87 96 83 80 77 C103 98 131 99 166 97 Z" />
          <path d="M194 88 C228 72 246 43 282 50 C262 63 252 79 233 86 C249 87 264 83 280 77 C257 98 229 99 194 97 Z" />
        </g>
        <g className="aion-body">
          <circle cx="180" cy="69" r="12" />
          <path className="aion-hair" d="M168 68 C166 51 177 47 184 52 C194 51 197 62 192 70 C188 61 176 58 168 68 Z" />
          <path className="aion-stola" d="M165 91 C158 105 154 121 153 139 L207 139 C205 119 201 103 195 91 C187 98 173 98 165 91 Z" />
          <path className="aion-arm" d="M170 96 C155 100 143 108 134 119 M190 96 C205 100 217 108 226 119" />
          <path className="aion-fold" d="M180 101 V132 M171 106 C168 116 166 126 167 134 M190 106 C193 116 194 126 193 134" />
          <path className="aion-halo" d="M162 94 Q180 105 198 94" />
        </g>
        {GREEK_SEASONS.map((item) => (
          <text key={item.key} className={item.key === season ? 'is-current' : ''} x={item.x} y={item.y} textAnchor="middle">{item.label}</text>
        ))}
      </svg>
      <p><strong>永恒时间 · Αἰών</strong><span>时间不是一圈刻痕；此刻，仍在四时之中</span></p>
    </div>
  );
}

/** Xihe drives the sun across the four seasons: a solar wheel, a chariot, and its four season attendants. */
function XiheFigure({ season }: { season: SeasonKey }) {
  return (
    <div className="theme-time-figure xihe-figure" role="img" aria-label="羲和驭日，四时神轮盘">
      <svg viewBox="0 0 360 158" aria-hidden="true">
        <circle className="xihe-orbit" cx="180" cy="78" r="52" />
        <g className="xihe-rays">
          {RAYS.map((angle) => (
            <line key={angle} x1="180" y1="24" x2="180" y2="12" transform={`rotate(${angle} 180 78)`} />
          ))}
        </g>
        <circle className="xihe-sun" cx="180" cy="78" r="32" />
        <path className="xihe-bird" d="M166 78 Q180 63 194 78 Q180 90 166 78 M180 65 V91" />
        <g className="xihe-chariot">
          <path d="M116 137 Q180 149 244 137" />
          <circle cx="133" cy="137" r="14" />
          <circle cx="227" cy="137" r="14" />
          <path d="M133 126 V148 M122 137 H144 M227 126 V148 M216 137 H238" />
          <path d="M149 128 L180 106 L211 128 Z" />
          <circle cx="180" cy="105" r="8" />
          <path className="xihe-rein" d="M181 108 C195 108 208 118 218 128 M179 108 C165 108 152 118 142 128" />
          <path className="xihe-dragon" d="M62 105 C82 90 100 104 116 113 M298 105 C278 90 260 104 244 113" />
        </g>
        {CHINESE_GODS.map((item) => (
          <text key={item.key} className={item.key === season ? 'is-current' : ''} x={item.x} y={item.y} textAnchor="middle">{item.name}</text>
        ))}
      </svg>
      <p><strong>羲和驭日 · 四时神轮</strong><span>日轮有度，四时成岁；各守其位，各成其功</span></p>
    </div>
  );
}

export default function TimeFigure({ theme, season }: { theme: ThemeId; season: SeasonKey }) {
  return theme === 'greek' ? <AionFigure season={season} /> : <XiheFigure season={season} />;
}
