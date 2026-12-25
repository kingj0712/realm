import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { observeSize } from '../../layout/observeSize';

// How wide a picture is when `least` px is the smallest one worth looking at: as many
// beside each other as that gives, and never fewer than `count`. The panel is 440px wide
// on a desk and as wide as the phone on a phone.
export function pictureWidth(room: number, gap: number, count: number, least: number): number {
  const beside = Math.max(count, Math.floor((room + gap) / (least + gap)));
  return Math.floor((room - gap * (beside - 1)) / beside);
}

export function usePictures(
  gap: number,
  count: number,
  least: number,
): { ref: RefObject<HTMLDivElement | null>; width: number } {
  const ref = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(least);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = (room: number) => room > 0 && setWidth(pictureWidth(room, gap, count, least));
    fit(el.clientWidth);
    return observeSize(el, fit);
  }, [gap, count, least]);
  return { ref, width };
}
