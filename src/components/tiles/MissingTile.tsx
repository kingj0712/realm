import type { FC, ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { MissingState, type MissingGhost } from '../MissingState';
import type { MissingDescriptor } from '../../format/missing';

interface MissingTileProps {
  label: string;
  icon?: ReactNode;
  state: MissingDescriptor;
  ghost?: MissingGhost;
  // A pane's own skeleton, see MissingState.
  children?: ReactNode;
}

// A whole pane in a missing state: the normal header (label, icon, the
// kind's pill and status) over a MissingState body. The usual early return:
//   const display = getEntityDisplayState(entityId, found, store);
//   if (display.missing) return <MissingTile label={label} icon={icon} state={display.missing} />;
// Not clickable on purpose: there is no reading to open a detail view for.
export const MissingTile: FC<MissingTileProps> = ({ label, icon, state, ghost, children }) => (
  <BaseTile label={label} status={state.status} icon={icon} pill={state.pill}>
    <MissingState state={state} ghost={ghost}>
      {children}
    </MissingState>
  </BaseTile>
);
