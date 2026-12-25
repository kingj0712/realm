import {
  memo,
  startTransition,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FC,
  type ReactNode,
  type RefObject,
} from 'react';
import { TileErrorBoundary } from '../../components/TileErrorBoundary';
import { Pane } from '../../layout/PaneContext';
import { breakpointForWidth, reflow } from '../../layout/grid';
import { observeSize } from '../../layout/observeSize';
import { sameJson } from '../../state/sync/content';
import { boxOf, type Box } from '../canvas/geometry';
import { TILE_BY_TYPE } from '../tileRegistry';
import type { LayoutItem } from '../types';

// Panes before they are on a dashboard: the real ones, live, at the size they will have,
// and all of it made smaller. Not a drawing of them, which would show something else.
//
// Notes to self:
// - They are laid out for a page of `width` px and then scaled as a whole. A pane reads
//   its own size without the transform (observeSize), so it draws exactly what it will
//   draw on the page.
// - Nothing in it can be pressed or read out. What can be done with a pane lies over it
//   (`over`), at its true size: a button that is scaled with the page is too small for a
//   finger.
// - A pane asks Home Assistant for its history when it appears. So a part of the page is
//   only drawn once somebody has scrolled near it.

const PreviewPane = memo<{ item: LayoutItem; box: Box }>(
  ({ item, box }) => {
    const meta = TILE_BY_TYPE[item.type];
    return (
      <div
        className="page-view__pane"
        style={{ transform: `translate(${box.left}px, ${box.top}px)`, width: box.width, height: box.height }}
      >
        <Pane initial={{ w: box.width, h: box.height }}>
          <TileErrorBoundary tileType={item.type} isEditing={false} settings={item.props}>
            {meta?.render(item.props)}
          </TileErrorBoundary>
        </Pane>
      </div>
    );
  },
  // The items are made anew with every tick, and nearly all of them come out the same.
  (a, b) => a.item.type === b.item.type && sameJson(a.box, b.box) && sameJson(a.item.props, b.item.props),
);
PreviewPane.displayName = 'PreviewPane';

// On screen once, or close to it. As a transition: forty panes take a slow tablet a second
// or two to draw, and the buttons beside the picture have to answer before that.
function useSeen(ref: RefObject<HTMLElement | null>): boolean {
  const [seen, setSeen] = useState(typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (seen || !ref.current) return;
    const watch = new IntersectionObserver(
      (entries) => entries.some((e) => e.isIntersecting) && startTransition(() => setSeen(true)),
      {
        rootMargin: '300px',
      },
    );
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, [seen, ref]);
  return seen;
}

interface PageViewProps {
  // From row 0.
  items: readonly LayoutItem[];
  // The width of the page it is a picture of, and how much smaller the picture is.
  width: number;
  scale: number;
  // As high as this, in px of the picture. The rest is cut off, and not drawn at all.
  cut?: number;
  over?: (item: LayoutItem) => ReactNode;
}

export const PageView: FC<PageViewProps> = ({ items, width, scale, cut, over }) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const seen = useSeen(ref);
  const placed = useMemo(() => {
    const { cols } = breakpointForWidth(width);
    const metrics = { width, cols };
    return reflow(items, cols).map((item) => ({ item, box: boxOf(item, metrics) }));
  }, [items, width]);
  const height = placed.reduce((most, { box }) => Math.max(most, box.top + box.height), 0) * scale;
  const drawn = cut === undefined ? placed : placed.filter(({ box }) => box.top * scale < cut);

  return (
    <div ref={ref} className="page-view" style={{ width: width * scale, height: cut ?? height }}>
      <div className="page-view__page" style={{ width, transform: `scale(${scale})` }} aria-hidden inert>
        {seen && drawn.map(({ item, box }) => <PreviewPane key={item.id} item={item} box={box} />)}
      </div>
      {over &&
        placed.map(({ item, box }) => {
          const what = over(item);
          return (
            what && (
              <div
                key={item.id}
                className="page-view__over"
                style={{
                  left: box.left * scale,
                  top: box.top * scale,
                  width: box.width * scale,
                  height: box.height * scale,
                }}
              >
                {what}
              </div>
            )
          );
        })}
    </div>
  );
};

// How to show a page in a box of this width: laid out for a screen it could be on, and as
// much smaller as it takes. Never for less than a desktop's twelve columns, unless the box
// is on a phone or a tablet: there it is the page of that phone.
const DESKTOP_MIN = 1080;
const DESKTOP_MAX = 1368;
const READABLE = 0.72;
export function fitPage(box: number, screen?: number): { width: number; scale: number } {
  const width = screen ?? Math.round(Math.min(DESKTOP_MAX, Math.max(DESKTOP_MIN, box / READABLE)));
  return { width, scale: Math.min(1, box / width) };
}

// The width inside an element, 0 until it is known. Of one that has a height of its own: one
// that waits for this answer to have anything in it is 0 high, and not measured.
export function useWidth(): readonly [RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(
    () => (ref.current ? observeSize(ref.current, (w) => setWidth(Math.floor(w))) : undefined),
    [],
  );
  return [ref, width];
}
