import type { ThemeId } from '../../shared/types';
import { ELEMENT_LABEL, elementPhase, worldOf, type SeasonKey } from '../themeCulture';

type SceneHour = 'night' | 'dawn' | 'day' | 'dusk';

function sceneHour(hour: number): SceneHour {
  if (hour < 6 || hour >= 20) return 'night';
  if (hour < 9) return 'dawn';
  if (hour < 17) return 'day';
  return 'dusk';
}

/**
 * 两个主题各自的天地布景。全部由本地内联 SVG 与 CSS 绘制，不载入外部图片。
 * 它只占背景与边缘，正文卡片的阅读面仍保持低纹理、高对比。
 */
export default function ThemeScene({ theme, season, hour }: { theme: ThemeId; season: SeasonKey; hour: number }) {
  const time = sceneHour(hour);
  const seasonElementForScene = theme === 'greek'
    ? ({ spring: 'air', summer: 'fire', autumn: 'earth', winter: 'water' } as const)[season]
    : ({ spring: 'wood', summer: 'fire', autumn: 'metal', winter: 'water' } as const)[season];
  const seasonPhase = elementPhase(theme, seasonElementForScene);
  const lit = time === 'day' ? 'chronos' : time === 'night' ? 'aion' : 'kairos';
  const world = worldOf(theme);
  if (theme === 'greek') {
    return (
      <div className={`culture-scene aegean-scene season-${season} time-${time} element-${seasonElementForScene}`} aria-hidden="true">
        <span className="aegean-stars"><i /><i /><i /><i /><i /><i /></span>
        <span className="aegean-sun"><i /></span>
        <span className="aegean-cloud cloud-one" />
        <span className="aegean-cloud cloud-two" />
        <span className="aegean-forces">四根 · 友爱 · 争辩</span>
        <svg className="aegean-olive-swag" viewBox="0 0 360 260">
          <path className="olive-branch" d="M-8 14 C56 24 95 36 138 65 C170 87 196 112 236 128 C269 141 298 148 336 168" />
          <path className="olive-branch thin" d="M70 31 C103 20 135 21 165 31 M122 55 C151 51 180 58 205 75 M160 82 C183 73 214 77 242 93 M200 112 C220 132 244 148 276 157 M232 128 C256 119 282 111 315 111" />
          {[[24, 19, -16], [42, 35, 28], [71, 30, -28], [96, 47, 20], [126, 38, -25], [144, 62, 30], [171, 58, -26], [184, 90, 30], [211, 75, -26], [227, 108, 27], [253, 96, -22], [272, 130, 33], [302, 135, -18], [319, 151, 25], [286, 162, -24], [166, 105, -36]].map(([x, y, rotate], index) => (
            <ellipse key={index} className="olive-leaf" cx={x} cy={y} rx="19" ry="5.8" transform={`rotate(${rotate} ${x} ${y})`} />
          ))}
          {[[102, 43], [156, 67], [219, 100], [284, 143], [321, 158]].map(([x, y], index) => <circle key={index} className="olive-fruit" cx={x} cy={y} r="4.6" />)}
        </svg>
        <div className={`aegean-timewheel ${lit === 'aion' ? 'is-aion' : ''}`}>
          <span className="aegean-arc">
            <i className={lit === 'chronos' ? 'is-lit' : ''}>时间之河</i>
            <b className={lit === 'kairos' ? 'is-lit' : ''}>恰好的此刻</b>
            <em className={lit === 'aion' ? 'is-lit' : ''}>永恒</em>
            <span className="aegean-horae">四时</span>
          </span>
        </div>
        <div className="aegean-stoicheia">
          {(['fire', 'air', 'water', 'earth'] as const).map((key) => (
            <span key={key} className={`aegean-root ${key === seasonElementForScene ? 'is-current' : ''}`}>
              <b>{elementPhase(theme, key).mark}</b>
              <small>{ELEMENT_LABEL[key]}</small>
            </span>
          ))}
        </div>
        <svg className="aegean-acropolis" viewBox="0 0 920 330" preserveAspectRatio="xMidYMax meet">
          <path className="temple-hill" d="M0 302 C120 282 220 286 330 268 C442 249 527 256 610 229 C710 199 790 214 920 148 L920 330 L0 330 Z" />
          <g className="temple-building">
            <path className="temple-step" d="M238 286 L703 286 L734 302 L208 302 Z" />
            <path className="temple-step" d="M250 270 L692 270 L704 286 L238 286 Z" />
            <rect className="temple-base" x="262" y="251" width="420" height="19" />
            {[0, 1, 2, 3, 4, 5, 6, 7].map((column) => (
              <g key={column} transform={`translate(${285 + column * 51} 0)`}>
                <rect className="temple-column" x="0" y="133" width="24" height="118" rx="2" />
                <path className="temple-capital" d="M-7 133 H31 L24 123 H0 Z" />
                <rect className="temple-flute" x="6" y="140" width="2" height="103" />
                <rect className="temple-flute" x="15" y="140" width="2" height="103" />
              </g>
            ))}
            <rect className="temple-architrave" x="262" y="112" width="420" height="19" />
            <path className="temple-frieze" d="M272 112 V99 H672 V112 M297 99 V112 M326 99 V112 M355 99 V112 M384 99 V112 M413 99 V112 M442 99 V112 M471 99 V112 M500 99 V112 M529 99 V112 M558 99 V112 M587 99 V112 M616 99 V112 M645 99 V112" />
            <path className="temple-pediment" d="M250 96 L472 10 L694 96 Z" />
            <path className="temple-pediment-inner" d="M297 88 L472 27 L647 88 Z" />
            <circle className="temple-roundel" cx="472" cy="67" r="9" />
          </g>
          <path className="temple-road" d="M449 302 C431 330 403 353 365 390 L469 390 C470 351 470 326 486 302 Z" />
        </svg>
        <svg className="aegean-sea" viewBox="0 0 1440 280" preserveAspectRatio="none">
          <path d="M0 48 C138 22 262 69 410 44 C566 18 688 68 846 41 C1014 13 1193 59 1440 28 L1440 280 L0 280 Z" />
          <path className="wave wave-a" d="M0 94 C170 65 318 122 512 91 C698 61 835 113 1019 85 C1187 59 1318 92 1440 76" />
          <path className="wave wave-b" d="M0 142 C170 112 318 171 512 135 C698 101 835 158 1019 130 C1187 104 1318 136 1440 119" />
          <path className="wave wave-c" d="M0 189 C183 164 358 211 550 183 C725 157 880 205 1040 178 C1207 150 1322 180 1440 167" />
        </svg>
        <svg className="aegean-olive" viewBox="0 0 320 420">
          <path className="olive-branch" d="M24 410 C91 321 118 238 170 163 C203 116 252 80 308 55" />
          <path className="olive-branch thin" d="M92 315 C128 293 165 278 211 267 M126 237 C98 207 82 167 77 126 M169 162 C199 150 235 144 273 148" />
          {[[117, 282, -32], [148, 288, 24], [163, 259, -30], [201, 249, 36], [96, 205, -54], [76, 163, 18], [89, 142, -28], [132, 207, 40], [202, 119, -37], [245, 105, 34], [272, 88, -23], [287, 66, 28]].map(([x, y, rotate], index) => (
            <ellipse key={index} className="olive-leaf" cx={x} cy={y} rx="20" ry="6" transform={`rotate(${rotate} ${x} ${y})`} />
          ))}
          {[[220, 264], [248, 274], [179, 275], [300, 57]].map(([x, y], index) => <circle key={index} className="olive-fruit" cx={x} cy={y} r="5" />)}
        </svg>
        <svg className="aegean-laurel" viewBox="0 0 270 190">
          <path className="laurel-stem" d="M7 176 C49 141 93 109 137 82 C176 57 218 34 262 14" />
          {[[37, 147, -49], [57, 132, 33], [81, 122, -52], [101, 105, 29], [124, 97, -53], [147, 77, 29], [171, 66, -48], [193, 49, 27], [216, 42, -48], [239, 25, 18]].map(([x, y, rotate], index) => (
            <ellipse key={index} className="laurel-leaf" cx={x} cy={y} rx="17" ry="5.2" transform={`rotate(${rotate} ${x} ${y})`} />
          ))}
        </svg>
      </div>
    );
  }

  return (
    <div className={`culture-scene bamboo-scene season-${season} time-${time} element-${seasonElementForScene}`} aria-hidden="true">
      <span className="bamboo-sun-ring"><i /><em>{world.scene.seasonFigures[season]}</em></span>
      <span className="bamboo-moon"><i>望舒</i></span>
      <span className="bamboo-season-sign">{world.seasonLabel[season]}</span>
      <span className="bamboo-season-element">{ELEMENT_LABEL[seasonElementForScene]} · {seasonPhase.companion}当令</span>
      <span className="season-weather" />
      <svg className="shan-shui" viewBox="0 0 1440 440" preserveAspectRatio="none">
        <path className="shan far" d="M0 247 C94 214 159 178 235 204 C311 229 359 175 430 154 C500 133 541 180 607 194 C685 209 746 154 810 164 C902 177 944 228 1034 211 C1117 195 1177 139 1259 155 C1349 174 1374 195 1440 174 L1440 440 L0 440 Z" />
        <path className="shan mid" d="M0 287 C111 252 175 238 262 257 C347 276 404 208 486 232 C573 257 648 233 716 250 C817 276 847 226 930 240 C1024 255 1076 284 1175 256 C1270 230 1338 250 1440 238 L1440 440 L0 440 Z" />
        <path className="shan near" d="M0 339 C122 310 211 322 314 314 C420 306 493 274 578 295 C680 320 747 318 838 302 C934 285 1036 324 1143 307 C1250 289 1341 307 1440 288 L1440 440 L0 440 Z" />
        <path className="shan mist" d="M0 279 C190 254 288 303 452 274 C626 244 775 294 950 267 C1110 242 1257 275 1440 254" />
      </svg>
      <svg className="bamboo-swag swag-one" viewBox="0 0 360 260">
        <path className="bamboo-twig" d="M350 10 C296 45 250 50 202 78 C150 109 125 144 83 180" />
        <path className="bamboo-twig thin" d="M250 50 C242 86 219 108 184 119 M202 78 C217 112 204 144 173 165 M150 109 C117 95 92 92 53 99" />
        {[[296, 36, -20], [241, 95, -44], [223, 133, 15], [184, 101, -32], [160, 155, 32], [143, 136, -46], [95, 193, 38], [119, 91, -8], [79, 104, 31], [335, 61, -52]].map(([x, y, rotate], index) => (
          <ellipse key={index} className="bamboo-leaf" cx={x} cy={y} rx="29" ry="6.5" transform={`rotate(${rotate} ${x} ${y})`} />
        ))}
      </svg>
      <svg className="bamboo-swag swag-two" viewBox="0 0 300 240">
        <path className="bamboo-twig" d="M5 230 C40 170 55 117 113 73 C155 43 208 36 275 8" />
        <path className="bamboo-twig thin" d="M73 118 C103 126 125 126 161 113 M113 73 C98 49 80 38 52 28 M157 44 C164 69 186 87 214 98" />
        {[[43, 155, -40], [91, 99, -14], [129, 95, -39], [153, 122, 20], [96, 57, -48], [67, 39, 19], [192, 71, -46], [226, 94, 27], [269, 20, -9], [122, 129, -19]].map(([x, y, rotate], index) => (
          <ellipse key={index} className="bamboo-leaf" cx={x} cy={y} rx="28" ry="6" transform={`rotate(${rotate} ${x} ${y})`} />
        ))}
      </svg>
      <div className="moon-window"><span className="window-branch" /><span className="window-moon" /></div>
      <span className="lattice-screen" />
      <svg className="pine-sway" viewBox="0 0 280 180" aria-hidden="true">
        <path className="pine-bough" d="M276 6 C242 34 214 52 180 76 C148 98 116 124 80 153" />
        <path className="pine-bough thin" d="M216 52 C205 35 184 24 158 19 M180 76 C175 52 164 38 146 30 M140 110 C123 99 103 95 81 95 M112 128 C104 140 92 152 74 163" />
        {[[182, 52], [158, 24], [145, 34], [110, 105], [80, 148], [61, 169]].map(([x, y], index) => (
          <g key={index} transform={`translate(${x} ${y}) rotate(${index % 2 === 0 ? -12 : 18})`}>
            <path className="pine-needle" d="M0 0 L-19 -3 M0 0 L-20 6 M0 0 L-15 14 M0 0 L-8 20 M0 0 L3 22 M0 0 L12 18 M0 0 L19 10 M0 0 L21 0" />
          </g>
        ))}
      </svg>
      <svg className="plum-sway" viewBox="0 0 280 190" aria-hidden="true">
        <path className="plum-bough" d="M2 184 C32 159 54 126 85 107 C113 90 132 64 159 46 C180 32 194 23 208 8" />
        <path className="plum-bough thin" d="M95 104 C102 82 117 63 136 54 M61 129 C77 139 98 139 118 128 M148 53 C139 38 127 26 111 17 M118 128 C116 145 108 158 94 170" />
        {[[99, 93, 7], [137, 54, 6], [165, 44, 5], [118, 128, 6], [91, 169, 5], [203, 12, 4], [68, 124, 4]].map(([x, y, r], index) => (
          <g key={index} transform={`translate(${x} ${y})`}>
            <circle className="plum-blossom" r={r} />
            <circle className="plum-heart" r={r * 0.34} />
          </g>
        ))}
      </svg>
      <span className="inkstone"><i /></span>
      <span className="ink-seal-lines">四时&nbsp;成岁</span>
      <span className="tea-smoke"><i /><b /><em /></span>
    </div>
  );
}
