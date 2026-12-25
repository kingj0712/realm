// Is Home Assistant's own sidebar out of sight? Then Realm has to offer the
// button that brings it back. Home Assistant leaves that to every panel, and on
// a phone there is no other way out of this one.
//
// The panel element is told (main.tsx), the top bar asks. One value for the
// whole page, like Home Assistant's sidebar itself.

import { useSyncExternalStore } from 'react';
import type { HassLike } from '../types';

let hidden = false;
const listeners = new Set<() => void>();

// The rule Home Assistant uses for its own button. In kiosk mode somebody has
// taken the sidebar away on purpose.
export function noteSidebar(narrow: boolean, hass: HassLike | null): void {
  const next = hass?.kioskMode !== true && (narrow || hass?.dockedSidebar === 'always_hidden');
  if (next === hidden) return;
  hidden = next;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useSidebarHidden = (): boolean => useSyncExternalStore(subscribe, () => hidden);

// Home Assistant listens for this around the panel, hence composed: it has to
// get out of the shadow root.
export function toggleSidebar(from: Element): void {
  from.dispatchEvent(new CustomEvent('hass-toggle-menu', { bubbles: true, composed: true }));
}
