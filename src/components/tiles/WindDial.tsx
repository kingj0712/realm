import type { FC } from 'react';
import { usePaneValue } from '../../layout/PaneContext';
import { paneSizeFor } from '../../layout/paneSize';
import { Digits } from '../pane/Digits';
import { NUMERAL_PX, fitForms } from '../pane/fit';

interface WindDialProps {
  size: number;
  // Where the wind comes from, in degrees. Null draws the dial without a marker.
  from: number | null;
  // The speed, in the middle. Left out beside a short pane's hero.
  text?: string;
  shorter?: readonly string[];
  unit?: string;
}

const CARDINALS = ['N', 'E', 'S', 'W'];

// A compass bezel with a marker on the inside of it, on the side the wind comes
// from and pointing the way it blows. The middle is free for the speed: the old
// arrow ran under the number.
// Drawn 1:1 in px, so the letters are the token sizes at every pane size.
export const WindDial: FC<WindDialProps> = ({ size, from, text, shorter = [], unit }) => {
  const c = size / 2;
  const small = size < 100;
  // The letters stand in the ring of ticks, in the place of the four main ones.
  const ring = small ? c - 1 : c - 7;
  const step = small ? 30 : 10;
  const ticks = [];
  for (let deg = 0; deg < 360; deg += step) {
    if (!small && deg % 90 === 0) continue;
    const main = deg % 30 === 0;
    const long = small ? (deg % 90 === 0 ? 6 : 4) : main ? 10 : 6;
    ticks.push(
      <line
        key={deg}
        className={`wind-dial__tick${main ? ' is-main' : ''}`}
        x1={c}
        x2={c}
        y1={c - ring + (small ? 0 : -5)}
        y2={c - ring + long + (small ? 0 : -5)}
        transform={`rotate(${deg} ${c} ${c})`}
      />,
    );
  }
  const tip = small ? 19 : 29;
  const wide = small ? 6 : 9;
  const base = small ? 7 : 11;
  const forms = text == null ? [''] : [text, ...shorter];
  const { form, rung } = fitForms(forms, '', 2 * (ring - tip) - 4, 'regular');
  return (
    <div className="wind-dial" style={{ width: size, height: size }}>
      <svg width={size} height={size} aria-hidden>
        {ticks}
        {!small &&
          CARDINALS.map((name, i) => {
            const a = (i * Math.PI) / 2;
            return (
              <text
                key={name}
                className={`wind-dial__letter${i === 0 ? ' is-north' : ''}`}
                x={c + Math.sin(a) * ring}
                y={c - Math.cos(a) * ring + 4}
                textAnchor="middle"
              >
                {name}
              </text>
            );
          })}
        {from != null && (
          <path
            className="wind-dial__marker"
            d={`M${c} ${c - ring + tip}L${c - wide} ${c - ring + base}Q${c} ${c - ring + base + 4} ${c + wide} ${c - ring + base}Z`}
            transform={`rotate(${from} ${c} ${c})`}
          />
        )}
      </svg>
      {text != null && (
        <div className="wind-dial__center">
          <span className={`hero hero--${rung}`} style={{ height: NUMERAL_PX[rung] }}>
            <span className="hero__num">
              <Digits>{forms[form]}</Digits>
            </span>
          </span>
          <span className="unit">{unit}</span>
        </div>
      )}
    </div>
  );
};

// The dial takes the body of the pane: all of a regular one, less `foot` px for a
// line under it, and in a tall one what its chart or its figures leave.
export function useWindDialSize(foot: number): number {
  return usePaneValue((box) => {
    const { cls } = paneSizeFor(box.w, box.h);
    const body = Math.floor(box.h) - 48;
    const height = cls === 'XL' ? body - 96 : cls === 'T' ? 168 : body - foot;
    return Math.max(56, Math.min(Math.floor(box.w) - 24, height));
  });
}
