import type { FC } from 'react';
import type { MixPart, PowerFormat } from './powerRoles';

// Where the power comes from as one bar, each source in its own color. The words
// above it name the parts, biggest first, in the same order.
export const MixBar: FC<{ parts: readonly MixPart[] }> = ({ parts }) => (
  <div className="mix-bar" aria-hidden>
    {parts.map((p, i) => (
      <span
        key={`${p.name}${i}`}
        className={`mix-bar__part power--${p.role}`}
        style={{ flexGrow: p.share }}
      />
    ))}
  </div>
);

export interface PowerRowData {
  key: string;
  label: string;
  value: number;
  unit?: string;
  // What the bar is painted with: one source, or the mix that feeds a load.
  paint: readonly Pick<MixPart, 'role' | 'share'>[];
  // Of the whole, 0 to 1. Printed where there is a lot of room.
  share?: number;
}

// One load or source: name, a bar on the scale of the biggest, the value.
export const PowerRow: FC<{ row: PowerRowData; most: number; format: PowerFormat }> = ({
  row,
  most,
  format,
}) => (
  <div className="power-row">
    <span className="power-row__name">{row.label}</span>
    <span className="power-row__track">
      <span
        className="power-row__bar"
        style={{ width: `${most > 0 ? Math.min(100, (row.value / most) * 100) : 0}%` }}
      >
        {row.paint.map((p, i) => (
          <span key={i} className={`power--${p.role}`} style={{ flexGrow: p.share }} />
        ))}
      </span>
    </span>
    <span className="power-row__value">
      {format.num(row.value)}
      <span className="unit">{row.unit ?? format.unit}</span>
    </span>
    {row.share != null && <span className="power-row__share">{Math.round(row.share * 100)}%</span>}
  </div>
);
