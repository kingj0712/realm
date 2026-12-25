import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { observeSize } from '../../layout/observeSize';

interface SlotSize {
  readonly w: number;
  readonly h: number;
}

// The px of one block inside a pane, for a drawing whose room depends on what
// stands beside it (the forecast next to a hero column that is as wide as its
// words). For everything the pane's own size can answer, use usePaneValue.
//
// Notes to self:
// - The element needs a size of its own (flex: 1 and min-width/height: 0). If
//   its content could push it, the measurement would feed itself.
// - Null where there is no layout (jsdom, or the very first render). It is read
//   by hand in the layout effect, so the first paint is already right.
export function useSlotSize(): [RefObject<HTMLDivElement | null>, SlotSize | null] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<SlotSize | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const take = (w: number, h: number) => setSize((s) => (s && s.w === w && s.h === h ? s : { w, h }));
    if (el.clientHeight > 0) take(el.clientWidth, el.clientHeight);
    return observeSize(el, take);
  }, []);

  return [ref, size];
}
