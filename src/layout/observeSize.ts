// One ResizeObserver for the whole panel. Panes and list slots both register
// here, so forty panes cost one observer and one callback per frame.
//
// Notes to self:
// - The callback gets layout px (contentRect), which a transform does not
//   change, so a pane that is being dragged or a sheet that is scaling in does
//   not report a new size.
// - The observer's first report comes in the same frame as the mount, after
//   layout and before paint. That is early enough for a listener whose store
//   re-renders synchronously (the pane sizes, through useSyncExternalStore). It
//   is NOT early enough for plain setState: React renders that after the paint,
//   so such a component measures itself once in its layout effect (ListSlot).
// - A box of 0 is an element that is hidden or on its way out, not a small
//   pane. It is skipped, so nothing flips to compact mode for a frame.
type SizeListener = (width: number, height: number) => void;

const listeners = new Map<Element, SizeListener>();
let observer: ResizeObserver | null = null;

function sharedObserver(): ResizeObserver | null {
  // jsdom has no ResizeObserver, and neither did Safari before 13.1. Without
  // one a pane simply keeps the size it was given at mount.
  if (observer || typeof ResizeObserver === 'undefined') return observer;
  observer = new ResizeObserver((entries) => {
    for (const { target, contentRect } of entries) {
      if (contentRect.width > 0 && contentRect.height > 0) {
        listeners.get(target)?.(contentRect.width, contentRect.height);
      }
    }
  });
  return observer;
}

export function observeSize(el: Element, onSize: SizeListener): () => void {
  listeners.set(el, onSize);
  sharedObserver()?.observe(el);
  return () => {
    listeners.delete(el);
    observer?.unobserve(el);
  };
}
