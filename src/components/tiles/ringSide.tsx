import type { FC, ReactNode } from 'react';
import { Stats, usePaneSize, usePaneValue, type Stat } from '../pane';
import { FRAME, INSET_X } from '../pane/fit';

// A ring as tall as the pane with its figures in a column beside it. NAS and
// Appliance.

const RING_MAX = 168;
// From here up the ring has room for a line under its number (Ring.tsx).
const RING_LINE = 140;
// Holds "12.4 MB/s" at 20px.
const FIGURES_PX = 84;
const COLUMN_GAP = 16;
const FIGURE_PITCH = 48;

export interface RingRoom {
  size: number;
  // The ring has room for a line under its number.
  lined: boolean;
  // Its figures stand beside it. In a wide pane they are under the chart, and a
  // phone half pane is all ring.
  beside: boolean;
}

// How big the ring of this pane is. `figures` = it has some to go beside it.
export function useRingRoom(figures: boolean): RingRoom {
  const { cls } = usePaneSize();
  // Not at the price of a small ring: beside the 168px of the battery next to it, a disk
  // of 114 was another kind of pane.
  const besidePx = usePaneValue((box) => box.w - 2 * INSET_X - FIGURES_PX - COLUMN_GAP);
  const beside = figures && (cls === 'M' || cls === 'T') && besidePx >= RING_LINE;
  const size = usePaneValue((box) => {
    const width = box.w - 2 * INSET_X - (beside ? FIGURES_PX + COLUMN_GAP : 0);
    return Math.floor(Math.min(RING_MAX, width, Math.floor(box.h) - FRAME) / 2) * 2;
  });
  return { size, lined: size >= RING_LINE, beside };
}

export const RingSide: FC<{ room: RingRoom; ring: ReactNode; figures: readonly Stat[] }> = ({
  room,
  ring,
  figures,
}) => {
  if (!room.beside) return ring;
  const fits = Math.max(1, Math.floor((room.size + 8) / FIGURE_PITCH));
  return (
    <div className="ring-side">
      {ring}
      <Stats items={figures.slice(0, fits)} as="cells" />
    </div>
  );
};
