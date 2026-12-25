import type { FC, KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { mdiAlert, mdiAlertBox } from '@mdi/js';
import { usePaneSize } from '../../layout/PaneContext';
import { Icon } from '../Icon';

// The square at the front of a primary row (spec 7.6, 7.7). Two kinds, one
// geometry: 32px in short panes, 36 from regular height up.
//
// A <Lamp> is pressed: it is the state indicator AND the control of a light, a
// switch, a cover, a lock. An <Annunciator> is only looked at: the window of an
// alarm or status pane. They must not be mixed up, which is why only the lamp
// ever gets a stroke.

// Px a lamp takes from the word beside it (pass it as StateWord's `lead`).
export function useLampLead(): number {
  return usePaneSize().h === 'short' ? 32 + 8 : 36 + 8;
}

const glyphPx = (h: string) => (h === 'short' ? 20 : 24);

interface LampProps {
  state: 'off' | 'on' | 'pending' | 'unavailable';
  // mdi paths. Off should be the outline variant and on the filled one, so the
  // shape says it too.
  icon: string;
  iconOn?: string;
  // A light that reports a color lights the lamp with it. Clamp it to 3:1
  // against the pane first (format/color.ts).
  color?: string;
  // What a press does, for a screen reader: "Turn off Porch light".
  label: string;
  onPress?: () => void;
}

// Notes to self: the hit area is bigger than the square (a ::after in
// pane.css): from the pane's left edge to 8px past the lamp, and from the
// header down to the bottom of the pane. The press stops here, so it never
// also opens the pane's details.
export const Lamp: FC<LampProps> = ({ state, icon, iconOn, color, label, onPress }) => {
  const { h } = usePaneSize();
  const on = state === 'on';
  const press = (e: MouseEvent) => {
    e.stopPropagation();
    onPress?.();
  };
  const keep = (e: KeyboardEvent) => e.stopPropagation();
  return (
    <button
      type="button"
      className={`lamp lamp--${state}`}
      style={on && color ? { backgroundColor: color } : undefined}
      aria-label={label}
      aria-pressed={on}
      disabled={state === 'unavailable' || !onPress}
      onClick={press}
      onKeyDown={keep}
    >
      <Icon path={on ? (iconOn ?? icon) : icon} size={glyphPx(h)} />
    </button>
  );
};

interface AnnunciatorProps {
  // 'alarm' and 'warn' light the window; anything else is at rest.
  status: 'alarm' | 'warn' | 'active' | 'rest';
  // The device's own glyph (a pane's `icon`), shown when no priority is.
  icon?: ReactNode;
}

// Notes to self: when a pane has one of these it is the pane's one indicator.
// Pass indicator="body" to BaseTile so the header does not draw a second
// triangle, and leave the header icon out: this is where it lives. The blink
// comes from the .is-blinking class BaseTile puts on the pane.
export const Annunciator: FC<AnnunciatorProps> = ({ status, icon }) => {
  const { h } = usePaneSize();
  const size = glyphPx(h);
  return (
    <span className={`annunciator annunciator--${status}`}>
      {/* The mark in words: with the window in the body the header draws none. */}
      {(status === 'alarm' || status === 'warn') && (
        <span className="sr-only">{status === 'alarm' ? 'Alarm' : 'Warning'}</span>
      )}
      {status === 'alarm' ? (
        <Icon path={mdiAlertBox} size={size} />
      ) : status === 'warn' ? (
        <Icon path={mdiAlert} size={size} />
      ) : (
        icon
      )}
    </span>
  );
};
