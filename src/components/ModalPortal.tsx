import { useState, type FC, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { PaneContext } from '../layout/PaneContext';

let configuredRoot: HTMLElement | null = null;

export function setModalPortalRoot(root: HTMLElement): void {
  configuredRoot = root;
}

// Modals need to render OUTSIDE the grid's transform/stacking context, or
// react-grid-layout's CSS transforms scope them inside the dragging tile.
// We portal into a sibling div inside the shadow root (or document.body in
// pure dev) so the modal's `position: fixed` is anchored to the viewport.
function findOrCreatePortalRoot(): HTMLElement {
  if (configuredRoot) return configuredRoot;
  const panel = document.querySelector('realm-panel') as HTMLElement | null;
  const root: ShadowRoot | HTMLElement = panel?.shadowRoot ?? document.body;
  let target = root.querySelector('#realm-modal-root') as HTMLElement | null;
  if (!target) {
    target = document.createElement('div');
    target.id = 'realm-modal-root';
    root.appendChild(target);
  }
  return target;
}

export const ModalPortal: FC<{ children: ReactNode }> = ({ children }) => {
  const [target] = useState(() => findOrCreatePortalRoot());
  // React context crosses a portal, so without this reset a chart in the
  // detail modal of a 104px pane would lay itself out as a 104px pane.
  return createPortal(<PaneContext.Provider value={null}>{children}</PaneContext.Provider>, target);
};
