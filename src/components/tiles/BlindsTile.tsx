import type { CSSProperties, FC, ReactNode } from 'react';
import type { Ask } from '../pane';
import { CoverPane } from './coverPane';

interface BlindsTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // Ask before it opens. See CoverPane.
  ask?: Ask;
  // Left out, the slats have one size and a taller window gets more of them.
  slatCount?: number;
}

// Slats on two cords, let down as far as the blind really is. They open and close
// with the tilt of a blind that reports one.
export const BlindsTile: FC<BlindsTileProps> = ({ slatCount, ...pane }) => (
  <CoverPane
    {...pane}
    travel="down"
    drawing={
      <span
        className="blind"
        style={slatCount ? ({ '--pitch': `calc(100cqh / ${slatCount})` } as CSSProperties) : undefined}
      >
        <span className="blind__slats" />
        <span className="blind__rail" />
      </span>
    }
  />
);
