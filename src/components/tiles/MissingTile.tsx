import type { FC, ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { MissingState, type MissingGhost } from '../MissingState';
import type { MissingDescriptor, MissingKind } from '../../format/missing';

interface MissingTileProps {
  label: string;
  icon?: ReactNode;
  state: MissingDescriptor;
  ghost?: MissingGhost;
  // A pane's own skeleton, see MissingState.
  children?: ReactNode;
}

// How each kind marks its header (spec 7.8). Offline and never-reported are
// facts about the data and get the quality mark; the rest are waiting for the
// owner and say so with a tag. An empty list is neither.
const QUALITY: Partial<Record<MissingKind, 'offline' | 'stale' | 'setup'>> = {
  offline: 'offline',
  'no-data': 'stale',
  'no-entity': 'setup',
  'not-found': 'setup',
  'needs-setup': 'setup',
  demo: 'setup',
};
const TAGGED: ReadonlySet<MissingKind> = new Set(['needs-setup', 'demo']);

// A whole pane in a missing state: the normal header (label, icon, the
// kind's word, mark and status) over a MissingState body. The usual early
// return:
//   const display = useEntityDisplay(entityId);
//   if (display.missing) return <MissingTile label={label} icon={icon} state={display.missing} />;
// Not clickable on purpose: there is no reading to open a detail view for.
export const MissingTile: FC<MissingTileProps> = ({ label, icon, state, ghost, children }) => {
  const tagged = TAGGED.has(state.kind);
  return (
    <BaseTile
      label={label}
      status={state.status}
      icon={icon}
      quality={QUALITY[state.kind]}
      word={tagged ? undefined : state.pill}
      tag={tagged ? state.pill : undefined}
    >
      <MissingState state={state} ghost={ghost}>
        {children}
      </MissingState>
    </BaseTile>
  );
};
