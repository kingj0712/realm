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

// For the keys of the page itself: they are not for it while a window is in front.
export const isWindowOpen = (): boolean => stack.length > 0;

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
// - Keys do not leave the window. The editor shortcuts listen on document, and Ctrl+Z
//   behind an open question would change what is being asked about. Only Escape goes
//   on, to the listener below, which knows the window on top.
// - `instead` is where the focus goes when what opened the window is gone by the time
//   it closes, the first selector that finds something. Without it a keyboard starts
//   over at the top of the page.
// - `keepsPlace` is for a window with a list. A row that is taken out takes the button along
//   that did it, and the focus with it. So after a render the stop that has come to its
//   place has it, or the last one. Not in the details of a pane: there the next button sends
//   a command, and an Enter that is still held would press it.
export function useDialogFocus(
  onClose: () => void,
  instead: readonly string[] = [],
  keepsPlace = false,
): DialogFocus {
  const ref = useRef<HTMLDivElement | null>(null);
  // Asked for in the first render, before anything has moved it.
  const [opener] = useState(focusedElement);
  const close = useRef(onClose);
  // How far down the window the keyboard was.
  const at = useRef(-1);
  const fallback = useRef(instead);
  useEffect(() => {
    close.current = onClose;
    fallback.current = instead;
  });

  const token = useRef<object | null>(null);
  useEffect(() => {
    const panel = ref.current;
    if (!keepsPlace || !panel || at.current < 0) return;
    if (stack.at(-1) !== token.current || focusedElement()) return;
    const stops = stopsOf(panel);
    (stops[Math.min(at.current, stops.length - 1)] ?? panel).focus({ preventScroll: true });
  });

  useEffect(() => {
    const me = {};
    token.current = me;
    stack.push(me);
    const panel = ref.current;
    const note = () => {
      if (panel) at.current = stopsOf(panel).indexOf(focusedElement()!);
    };
    panel?.addEventListener('focusin', note);
    // Noted now: a panel that is gone is in no root any more.
    const root = panel?.getRootNode() as Document | ShadowRoot | undefined;
    const letGo = holdPage(panel);
    (panel?.querySelector<HTMLElement>('[data-autofocus]') ?? panel)?.focus({ preventScroll: true });
    const escape = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && stack[stack.length - 1] === me) close.current();
    };
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('keydown', escape);
      panel?.removeEventListener('focusin', note);
      stack.splice(stack.indexOf(me), 1);
      // Before the focus goes back: what is inert cannot take it.
      letGo();
      const back = opener?.isConnected
        ? opener
        : fallback.current
            .map((selector) => root?.querySelector<HTMLElement>(selector))
            .find((el) => el != null);
      back?.focus({ preventScroll: true });
    };
  }, [opener]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') e.stopPropagation();
    const panel = ref.current;
    if (e.key !== 'Tab' || !panel) return;
    const stops = stopsOf(panel);
    const last = stops.length - 1;
    const now = stops.indexOf(e.target as HTMLElement);
    // Only at the ends: in between the browser knows the way.
    const to = e.shiftKey ? (now <= 0 ? last : null) : now === last ? 0 : null;
    if (to == null) return;
    e.preventDefault();
    stops[to]?.focus();
  };
  return { ref, onKeyDown };
}
