import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';

// What has the focus, also inside the panel's shadow root, where document only
// knows about the <realm-panel> element.
function focusedElement(): HTMLElement | null {
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el instanceof HTMLElement && el !== document.body ? el : null;
}

const CAN_FOCUS =
  'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]';

const stopsOf = (panel: HTMLElement): HTMLElement[] =>
  [...panel.querySelectorAll<HTMLElement>(CAN_FOCUS)].filter((el) => el.tabIndex >= 0);

// The windows that are open, the top one last. A question on top of the details is
// closed by Escape alone.
const stack: object[] = [];

// Everything behind the windows. Dimmed is not enough: a screen reader walks past the
// scrim, and a click that a script or a switch device sends lands on what is under it.
function holdPage(panel: HTMLElement | null): () => void {
  const root = panel?.getRootNode();
  const page = root instanceof ShadowRoot ? root.getElementById('realm-root') : null;
  page?.toggleAttribute('inert', true);
  return () => page?.toggleAttribute('inert', stack.length > 0);
}

interface DialogFocus {
  ref: RefObject<HTMLDivElement | null>;
  onKeyDown: (e: KeyboardEvent) => void;
}

// What makes a window a window for the keyboard: the focus goes into it when it
// opens, Tab stays in it, Escape closes it, and what opened it has the focus back
// afterwards. Give the panel tabIndex -1, the ref and the key handler.
// Notes to self:
// - The controls of a short pane are only in its details, so for a keyboard this is
//   the only way to them.
// - Mark an element data-autofocus when it should have the focus instead of the
//   panel. Not React's autoFocus: that one has moved the focus before anybody could
//   note where it came from.
export function useDialogFocus(onClose: () => void): DialogFocus {
  const ref = useRef<HTMLDivElement | null>(null);
  // Asked for in the first render, before anything has moved it.
  const [opener] = useState(focusedElement);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const me = {};
    stack.push(me);
    const panel = ref.current;
    const letGo = holdPage(panel);
    (panel?.querySelector<HTMLElement>('[data-autofocus]') ?? panel)?.focus({ preventScroll: true });
    const escape = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && stack[stack.length - 1] === me) close.current();
    };
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('keydown', escape);
      stack.splice(stack.indexOf(me), 1);
      // Before the focus goes back: what is inert cannot take it.
      letGo();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [opener]);

  const onKeyDown = (e: KeyboardEvent) => {
    const panel = ref.current;
    if (e.key !== 'Tab' || !panel) return;
    const stops = stopsOf(panel);
    const last = stops.length - 1;
    const at = stops.indexOf(e.target as HTMLElement);
    // Only at the ends: in between the browser knows the way.
    const to = e.shiftKey ? (at <= 0 ? last : null) : at === last ? 0 : null;
    if (to == null) return;
    e.preventDefault();
    stops[to]?.focus();
  };
  return { ref, onKeyDown };
}
