import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FC,
  type ReactNode,
} from 'react';
import { observeSize } from './observeSize';
import { paneSizeFor, type PaneBox, type PaneSize } from './paneSize';

// How a tile learns how big it is.
//
// Notes to self:
// - A pane's size lives in a tiny store of its own, not in React state, so a
//   resize costs nothing until an answer changes. usePaneSize() re-renders its
//   caller only when the size CLASS changes; usePaneValue(fn) only when fn
//   gives a different answer. Dragging a pane wider by 80px usually re-renders
//   nothing at all.
// - The context value is that store and never changes, so the provider itself
//   never causes a render either.
// - CSS reads the same answer from the data attributes on the .pane wrapper.
//   Rule of thumb: how it LOOKS goes in pane.css off the attributes, WHAT is
//   shown (mount a trend, how many rows) goes through these hooks.
export interface PaneStore {
  get: () => PaneBox;
  set: (box: PaneBox) => void;
  subscribe: (onChange: () => void) => () => void;
}

function createPaneStore(initial: PaneBox): PaneStore {
  let box = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => box,
    set: (next) => {
      if (next.w === box.w && next.h === box.h) return;
      box = next;
      for (const listener of [...listeners]) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

// The size of a pane that nobody measures: a tile rendered bare, outside any
// <Pane>. One cell wide and two high (M), the size most types are designed at.
const DEFAULT_PANE_BOX: PaneBox = { w: 336, h: 216 };
const UNMEASURED = createPaneStore(DEFAULT_PANE_BOX);

// null = not inside a <Pane>.
export const PaneContext = createContext<PaneStore | null>(null);

// An answer worked out from the pane's px box. `select` may be a new function
// on every render, but what it returns has to compare with === (a string, a
// number, a boolean, or one of the shared PaneSize objects).
export function usePaneValue<T>(select: (box: PaneBox) => T): T {
  const store = useContext(PaneContext) ?? UNMEASURED;
  return useSyncExternalStore(store.subscribe, () => select(store.get()));
}

const sizeOf = (box: PaneBox) => paneSizeFor(box.w, box.h);

export function usePaneSize(): PaneSize {
  return usePaneValue(sizeOf);
}

interface PaneProps {
  // What to assume until the first measurement. The dashboard passes the box
  // it worked out from the grid, so the first render is already right.
  initial?: PaneBox;
  // For a pane whose height follows its content (the Components catalog, a
  // chart in a modal): the height to classify it by. Measuring it would let
  // the content pick the class that picks the content.
  nominalHeight?: number;
  // A fixed height in px, for a pane outside the grid. A slotted tile needs
  // one: its slots fill a pane, they do not give it a height.
  height?: number;
  className?: string;
  // Shown, and nothing in it can be pressed: edit mode.
  inert?: boolean;
  children: ReactNode;
}

// The box around one tile. Everything that shows a tile puts it in one of
// these: the dashboard grid, the Components page and the detail modals.
export const Pane: FC<PaneProps> = ({ initial, nominalHeight, height, className, inert, children }) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const [store] = useState(() =>
    createPaneStore(initial ?? { w: DEFAULT_PANE_BOX.w, h: nominalHeight ?? DEFAULT_PANE_BOX.h }),
  );
  const size = useSyncExternalStore(
    store.subscribe,
    useCallback(() => sizeOf(store.get()), [store]),
  );

  useLayoutEffect(() => {
    if (!ref.current) return;
    return observeSize(ref.current, (w, h) => store.set({ w, h: nominalHeight ?? h }));
  }, [store, nominalHeight]);

  return (
    <PaneContext.Provider value={store}>
      <div
        ref={ref}
        className={['pane', height != null && 'pane--sized', className].filter(Boolean).join(' ')}
        style={height == null ? undefined : { height }}
        inert={inert}
        data-pane={size.cls}
        data-pane-h={size.h}
        data-pane-w={size.w}
      >
        {children}
      </div>
    </PaneContext.Provider>
  );
};
