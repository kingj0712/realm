import type { FC } from 'react';
import {
  mdiAlert,
  mdiAlertBox,
  mdiAlertBoxOutline,
  mdiAlertOutline,
  mdiAlertRhombusOutline,
  mdiCancel,
  mdiClockOutline,
} from '@mdi/js';
import { Icon } from '../Icon';

// The one indicator of the pane system (spec 7.7, 7.8). Three priorities and
// two data-quality marks, each a different SHAPE, so none of them depends on
// telling red from green.
export type GlyphKind =
  | 'alarm' // Priority 1: filled red square
  | 'warn' // Priority 2: filled amber triangle
  | 'alarm-over' // the same two when it is over (6.2): the shape stays, hollow
  | 'warn-over'
  | 'advisory' // Priority 3: outlined diamond, neutral
  | 'stale' // an old value: clock
  | 'offline'; // no value: slashed circle

const PATHS: Record<GlyphKind, string> = {
  alarm: mdiAlertBox,
  warn: mdiAlert,
  'alarm-over': mdiAlertBoxOutline,
  'warn-over': mdiAlertOutline,
  advisory: mdiAlertRhombusOutline,
  stale: mdiClockOutline,
  offline: mdiCancel,
};

// Read out in place of the picture.
const NAMES: Record<GlyphKind, string> = {
  alarm: 'Alarm',
  warn: 'Warning',
  'alarm-over': 'Alarm, cleared',
  'warn-over': 'Warning, cleared',
  advisory: 'Notice',
  stale: 'Old value',
  offline: 'Offline',
};

interface StatusGlyphProps {
  kind: GlyphKind;
  // 20 in a pane header, 14 in a list row.
  size?: number;
  // New and unseen: Priority 1 only. BaseTile works this out for a header.
  blinking?: boolean;
}

export const StatusGlyph: FC<StatusGlyphProps> = ({ kind, size = 20, blinking = false }) => (
  <span
    className={`status-glyph status-glyph--${kind}${blinking ? ' is-blinking' : ''}`}
    role="img"
    aria-label={NAMES[kind]}
  >
    <Icon path={PATHS[kind]} size={size} />
  </span>
);
