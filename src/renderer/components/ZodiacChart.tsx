import type { ReactNode } from 'react';
import {
  ZODIAC_COPY,
  ZODIAC_SEASONS,
  ZODIAC_SIGNS,
  type ZodiacSignId
} from '../../shared/zodiac';

/**
 * The twelve figures are drawn here as quiet line engravings rather than
 * relying on font glyphs. That keeps the chart consistent on every machine
 * and prevents a system emoji font from turning it into a row of stickers.
 */
const SIGN_ART: Record<ZodiacSignId, ReactNode> = {
  aries: (
    <>
      <path d="M12 21V10.5" />
      <path d="M12 10.5C12 5 8 3 5 6C2 9 5 12 8 10" />
      <path d="M12 10.5C12 5 16 3 19 6C22 9 19 12 16 10" />
    </>
  ),
  taurus: (
    <>
      <circle cx="12" cy="15.5" r="5.7" />
      <path d="M6.2 3.5C6.2 9 8.5 10.4 12 10.4C15.5 10.4 17.8 9 17.8 3.5" />
    </>
  ),
  gemini: (
    <>
      <path d="M5 4C9 6.2 15 6.2 19 4" />
      <path d="M5 20C9 17.8 15 17.8 19 20" />
      <path d="M8.5 6.5V17.5M15.5 6.5V17.5" />
    </>
  ),
  cancer: (
    <>
      <path d="M8.5 6C4.5 7 2.5 11 4 14.5C5.5 18 10 18 11.3 14.8C12.5 11.8 9.4 9.6 7.4 11.4C6.5 12.2 6.5 13.4 7.3 14.2" />
      <path d="M15.5 18C19.5 17 21.5 13 20 9.5C18.5 6 14 6 12.7 9.2C11.5 12.2 14.6 14.4 16.6 12.6C17.5 11.8 17.5 10.6 16.7 9.8" />
    </>
  ),
  leo: (
    <>
      <circle cx="8.2" cy="14" r="4" />
      <path d="M11.2 12.4C12.3 9 14.2 6 16.9 5.2C19.5 4.4 22 6.4 21.5 9C21 12 18.4 12.8 17.8 15.8C17.3 18.2 18.6 20 20.4 19.4" />
    </>
  ),
  virgo: (
    <>
      <path d="M4 5.5C4 3.8 6.8 3.8 7.6 5.2V17.2" />
      <path d="M7.6 6.4C8 4 11.8 3.7 12 6.4V15.2C12 17.5 14.2 18.6 16.4 17.2" />
      <path d="M12 6.4C12.4 4 16.2 3.7 16.4 6.4V15.4C16.4 18.6 19.3 18.3 20 15.3C21 11.6 18.5 9.5 16.7 10.9C15.5 12.1 16.7 14.1 18.7 14.4" />
    </>
  ),
  libra: (
    <>
      <path d="M4 19H20" />
      <path d="M5 15.5C5 9.5 19 9.5 19 15.5" />
      <path d="M9.3 11.6C10.2 9.5 13.8 9.5 14.7 11.6" />
    </>
  ),
  scorpio: (
    <>
      <path d="M4 6V18M4 10C4 5.8 8.2 5.8 8.2 10V18M8.2 10C8.2 5.8 12.4 5.8 12.4 10V18M12.4 10C12.4 5.8 16.6 5.8 16.6 10V16.4C16.6 19.4 19.4 20.4 22 17" />
      <path d="M18.2 17H22V13.2" />
    </>
  ),
  sagittarius: (
    <>
      <path d="M4 20L20 4" />
      <path d="M13.5 4H20V10.5" />
      <path d="M6.8 11.8L12.2 17.2" />
    </>
  ),
  capricorn: (
    <>
      <path d="M4 6C4 12 5.8 17.4 8.2 20M4 6C7 4.2 9.8 7.2 11.6 12.2C13.4 17.2 14.2 20 16.8 20C20 20 20.2 15 18.2 11C16.6 7.5 20.8 5.8 22 10C23 13.6 20.2 15.4 18 14.4" />
    </>
  ),
  aquarius: (
    <>
      <path d="M3 9.5L7 7.3L11 9.5L15 7.3L19 9.5L22 8.2" />
      <path d="M3 16L7 13.8L11 16L15 13.8L19 16L22 14.7" />
    </>
  ),
  pisces: (
    <>
      <path d="M6.8 4C1.5 8 1.5 16 6.8 20" />
      <path d="M17.2 4C22.5 8 22.5 16 17.2 20" />
      <path d="M2.7 12H21.3" />
    </>
  )
};

const CX = 280;
const CY = 280;
const RAD = Math.PI / 180;
const R_DIAL = 252;
const R_INNER = 146;
const R_TICK_OUT = 251;
const R_MAJOR_IN = 234;
const R_MINOR_IN = 243;
const R_SIGIL = 215;
const R_NAME = 173;
const R_CORE = 57;

function polar(radius: number, degree: number): readonly [number, number] {
  const angle = (degree - 90) * RAD;
  return [CX + radius * Math.cos(angle), CY + radius * Math.sin(angle)] as const;
}

function num(value: number): string {
  return value.toFixed(2);
}

function sectorPath(index: number): string {
  const start = index * 30;
  const end = start + 30;
  const outerStart = polar(R_DIAL, start);
  const outerEnd = polar(R_DIAL, end);
  const innerEnd = polar(R_INNER, end);
  const innerStart = polar(R_INNER, start);
  return [
    `M${num(outerStart[0])} ${num(outerStart[1])}`,
    `A${R_DIAL} ${R_DIAL} 0 0 1 ${num(outerEnd[0])} ${num(outerEnd[1])}`,
    `L${num(innerEnd[0])} ${num(innerEnd[1])}`,
    `A${R_INNER} ${R_INNER} 0 0 0 ${num(innerStart[0])} ${num(innerStart[1])}`,
    'Z'
  ].join(' ');
}

const TICKS = Array.from({ length: 72 }, (_, index) => {
  const degree = index * 5;
  const major = index % 6 === 0;
  const inner = major ? R_MAJOR_IN : R_MINOR_IN;
  const from = polar(R_TICK_OUT, degree);
  const to = polar(inner, degree);
  return { degree, major, from, to };
});

/** A fixed, gentle scatter -- the chart looks the same each time it is opened. */
const STARFIELD = Array.from({ length: 34 }, (_, index) => {
  const radius = 68 + ((index * 47 + 9) % 70);
  const degree = (index * 137 + 19) % 360;
  const [x, y] = polar(radius, degree);
  return {
    key: index,
    x,
    y,
    radius: 0.55 + ((index * 11) % 4) * 0.17,
    opacity: 0.2 + ((index * 7) % 5) * 0.09
  };
});

export default function ZodiacChart() {
  return (
    <section className="zodiac-atelier" aria-labelledby="zodiac-chart-title">
      <div className="zodiac-stage">
        <svg className="zodiac-wheel" viewBox="0 0 560 560" role="img" aria-labelledby="zodiac-wheel-title zodiac-wheel-desc">
          <title id="zodiac-wheel-title">黄道十二宫星盘</title>
          <desc id="zodiac-wheel-desc">自春分点起，顺时针均分十二宫：白羊、金牛、双子、巨蟹、狮子、处女、天秤、天蝎、射手、摩羯、水瓶、双鱼。</desc>
          <defs>
            <radialGradient id="zodiac-disc-fill" cx="38%" cy="32%" r="74%">
              <stop offset="0" stopColor="#fbfdff" />
              <stop offset="0.58" stopColor="#edf5fa" />
              <stop offset="1" stopColor="#d5e4ef" />
            </radialGradient>
            <radialGradient id="zodiac-core-fill" cx="34%" cy="28%" r="82%">
              <stop offset="0" stopColor="#fffdf7" />
              <stop offset="0.7" stopColor="#f2e9d7" />
              <stop offset="1" stopColor="#e5d3b4" />
            </radialGradient>
            <radialGradient id="zodiac-aura-fill" cx="50%" cy="50%" r="50%">
              <stop offset="0.76" stopColor="#acc8dc" stopOpacity="0.2" />
              <stop offset="1" stopColor="#acc8dc" stopOpacity="0" />
            </radialGradient>
          </defs>

          <circle className="zodiac-aura" cx={CX} cy={CY} r="279" fill="url(#zodiac-aura-fill)" />
          <circle className="zodiac-disc" cx={CX} cy={CY} r={R_DIAL} fill="url(#zodiac-disc-fill)" />

          <g className="zodiac-sectors" aria-hidden="true">
            {ZODIAC_SIGNS.map((sign, index) => (
              <path key={sign.id} className={index % 2 === 0 ? 'zodiac-sector is-even' : 'zodiac-sector is-odd'} d={sectorPath(index)} />
            ))}
          </g>
          <circle className="zodiac-rim" cx={CX} cy={CY} r="258" />
          <circle className="zodiac-ring" cx={CX} cy={CY} r={R_DIAL} />
          <circle className="zodiac-inner-ring" cx={CX} cy={CY} r={R_INNER} />
          <g className="zodiac-cusps" aria-hidden="true">
            {Array.from({ length: 12 }, (_, index) => {
              const from = polar(R_INNER, index * 30);
              const to = polar(R_MAJOR_IN, index * 30);
              return <line key={index} x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} />;
            })}
          </g>
          <g className="zodiac-ticks" aria-hidden="true">
            {TICKS.map((tick) => (
              <line key={tick.degree} className={tick.major ? 'is-major' : 'is-minor'} x1={tick.from[0]} y1={tick.from[1]} x2={tick.to[0]} y2={tick.to[1]} />
            ))}
          </g>

          <g className="zodiac-stars" aria-hidden="true">
            {STARFIELD.map((star) => (
              <circle key={star.key} cx={star.x} cy={star.y} r={star.radius} opacity={star.opacity} />
            ))}
          </g>

          <g className="zodiac-season-marks" aria-hidden="true">
            {ZODIAC_SEASONS.map((season) => {
              const [x, y] = polar(110, season.degree);
              const [dotX, dotY] = polar(94, season.degree);
              return (
                <g key={season.id} className={`zodiac-season-mark season-${season.id}`}>
                  <circle cx={dotX} cy={dotY} r="2.2" />
                  <text x={x} y={y + 5} textAnchor="middle">{season.beginsAt}</text>
                </g>
              );
            })}
          </g>

          <g className="zodiac-houses">
            {ZODIAC_SIGNS.map((sign, index) => {
              const midline = index * 30 + 15;
              const [sigilX, sigilY] = polar(R_SIGIL, midline);
              const [nameX, nameY] = polar(R_NAME, midline);
              return (
                <g key={sign.id} className={`zodiac-house zodiac-house-${sign.id} season-${sign.season}`}>
                  <g className="zodiac-sigil" transform={`translate(${num(sigilX - 15)} ${num(sigilY - 15)}) scale(1.25)`} aria-hidden="true">
                    {SIGN_ART[sign.id]}
                  </g>
                  <text className="zodiac-house-name" x={nameX} y={nameY + 5.5} textAnchor="middle">{sign.name}</text>
                </g>
              );
            })}
          </g>

          <g className="zodiac-core">
            <circle className="zodiac-core-halo" cx={CX} cy={CY} r="68" />
            <circle className="zodiac-core-disc" cx={CX} cy={CY} r={R_CORE} fill="url(#zodiac-core-fill)" />
            <circle className="zodiac-core-ring" cx={CX} cy={CY} r="49" />
            <path className="zodiac-core-star" d="M280 250L283 275L308 280L283 285L280 310L277 285L252 280L277 275Z" />
            <text className="zodiac-core-small" x={CX} y={273} textAnchor="middle">{ZODIAC_COPY.centerTop}</text>
            <text className="zodiac-core-large" x={CX} y={299} textAnchor="middle">{ZODIAC_COPY.centerBottom}</text>
          </g>
        </svg>
      </div>

      <div className="zodiac-legend">
        <span className="zodiac-eyebrow">{ZODIAC_COPY.eyebrow}</span>
        <h4 id="zodiac-chart-title">{ZODIAC_COPY.title}</h4>
        <p className="zodiac-lede">{ZODIAC_COPY.lede}</p>
        <div className="zodiac-season-grid">
          {ZODIAC_SEASONS.map((season) => (
            <div className={`zodiac-season-group season-${season.id}`} key={season.id}>
              <div className="zodiac-season-head">
                <strong>{season.name}</strong>
                <span>{season.beginsAt} · {season.degree}°</span>
              </div>
              <ul>
                {ZODIAC_SIGNS.filter((sign) => sign.season === season.id).map((sign) => (
                  <li key={sign.id}>
                    <i aria-hidden="true" />
                    <b>{sign.name}</b>
                    <small>{sign.startDegree}°–{sign.startDegree + 30}°</small>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <p className="zodiac-note">{ZODIAC_COPY.note}</p>
      </div>
    </section>
  );
}
