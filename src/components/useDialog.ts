import { useEffect, useRef, type KeyboardEvent, type RefObject } from 'react';

const FOCUSABLE = 'button:not(:disabled), a[href], input, select, textarea, [tabindex="0"]';

// What a real dialog does with the keyboard (visual-language.md 5.6): focus
// moves in, Tab stays inside, Esc closes, focus goes back where it came from,
// and the page behind cannot be reached. Takes the dialog element, which needs
// tabIndex -1, and returns its onKeyDown. `instead` is where the focus goes when
// what had it is gone, the first selector that finds something: without that a
// keyboard starts over at the top of the page.
//
// Notes to self:
// - Focus goes to the dialog itself, not to a button. This one can open by
//   itself, and a key press meant for the page must not answer it.
// - Keys do not leave the dialog. The editor shortcuts listen on document, and
//   Ctrl+Z behind an open question would change what is being asked about.
export function useDialog(
  ref: RefObject<HTMLElement | null>,
  onClose: () => void,
  instead: string[] = [],
): (e: KeyboardEvent) => void {
  // Looked at only when the dialog goes. A new array on every render must not
  // close and open it.
  const fallback = useRef(instead);
  useEffect(() => {
    fallback.current = instead;
  });

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return undefined;
    // Inside the panel this is the shadow root, whose activeElement is the
    // real one. The document only sees <realm-panel>.
    const root = dialog.getRootNode() as Document | ShadowRoot;
    const opener = root.activeElement as HTMLElement | null;
    const page = root.querySelector('#realm-root');
    page?.setAttribute('inert', '');
    dialog.focus();
    return () => {
      page?.removeAttribute('inert');
      if (opener?.isConnected) {
        opener.focus();
        return;
      }
      for (const selector of fallback.current) {
        const next = root.querySelector<HTMLElement>(selector);
        if (next) {
          next.focus();
          return;
        }
      }
    };
  }, [ref]);

  return (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      onClose();
      return;
    }
    const dialog = ref.current;
    if (e.key !== 'Tab' || !dialog) return;
    const stops = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const active = (dialog.getRootNode() as Document | ShadowRoot).activeElement;
    const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
    if (active === edge || active === dialog) {
      e.preventDefault();
      (e.shiftKey ? stops[stops.length - 1] : stops[0])?.focus();
    }
  };
}
