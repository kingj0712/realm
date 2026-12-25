import { useRef, type CSSProperties, type FC, type KeyboardEvent } from 'react';
import type { Hs } from '../../format/color';
import { closestTo, type Swatch } from './lightColor';

interface ColorChartProps {
  // For a screen reader: "Accent light colors".
  label: string;
  swatches: readonly Swatch[];
  columns: number;
  // What the light shows, one of the two. Neither: nothing is marked.
  hs: Hs | null;
  kelvin: number | null;
  // askedText(command, COLOR): the one that was asked for.
  requested: string | undefined;
  // The light is off. Picking a color turns it on.
  dim?: boolean;
  onPick: (swatch: Swatch) => void;
}

// The colors of a light as a card of flat swatches, like the ones in a paint shop:
// whites on top, stronger row by row. The one nearest to what the light shows has a
// frame. Any color in between is on the sliders in the details.
//
// Notes to self: one tab stop, and the arrow keys walk over the card. Every pick is
// a command, so walking alone does not send any.
export const ColorChart: FC<ColorChartProps> = ({
  label,
  swatches,
  columns,
  hs,
  kelvin,
  requested,
  dim = false,
  onPick,
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const current = closestTo(swatches, hs, kelvin);
  const walk = (e: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns }[e.key];
    if (step == null) return;
    e.preventDefault();
    e.stopPropagation();
    const all = [...ref.current!.querySelectorAll('button')];
    all[all.indexOf(e.target as HTMLButtonElement) + step]?.focus();
  };
  return (
    <div
      ref={ref}
      className={`color-chart${dim ? ' is-dim' : ''}`}
      style={{ '--columns': columns } as CSSProperties}
      role="group"
      aria-label={label}
      onKeyDown={walk}
    >
      {swatches.map((s, i) => (
        <button
          key={`${s.name}${i}`}
          type="button"
          className={`swatch${i === current ? ' is-current' : ''}${requested === s.spec.value ? ' is-asked' : ''}`}
          style={{ backgroundColor: s.paint }}
          tabIndex={i === Math.max(0, current) ? 0 : -1}
          aria-label={s.name}
          aria-pressed={i === current}
          title={s.name}
          onClick={(e) => {
            e.stopPropagation();
            onPick(s);
          }}
        />
      ))}
    </div>
  );
};
