import { useMemo, type FC } from 'react';
import type { House } from '../../house';
import { CANONICAL_COLS, collides, repairLayout } from '../../layout/grid';
import { getDashboardStore } from '../../state';
import { say, setCanvas } from '../canvas/canvasStore';
import { resizeAlone } from '../canvas/moves';
import { classOf, sizesFor } from '../canvas/sizes';
import type { Carried } from '../looks';
import { SIZE, type LayoutItem } from '../types';
import { holdOn, keptOf, lookChoices, type LookChoice } from './lookChoices';
import { LookPicture } from './LookPicture';
import { usePictures } from './usePictures';

export const useLookChoices = (item: LayoutItem, house: House): LookChoice[] =>
  // `kept` is read when the pane changes, which is also when it is another one.
  useMemo(() => lookChoices(item, house, keptOf(item.id)), [item, house]);

// The tab with the pane in its new look. A pane nobody has given a size gets the one that
// look is made for, if there is room: a dial in the strip an alarm stood in is a
// disappointment. One that somebody has sized keeps it.
function withLook(items: LayoutItem[], item: LayoutItem, { type, props, w, h }: Carried): LayoutItem[] {
  const dressed = items.map((it) => (it.id === item.id ? { ...it, type, props } : it));
  const best = SIZE[sizesFor({ type, props })[0]];
  if (classOf(item) === sizesFor(item)[0]) {
    const alone = resizeAlone(dressed, item.id, best);
    if (alone) return alone;
    const isFree = !items.some((it) => it.id !== item.id && collides(it, { ...item, ...best }));
    if (isFree && item.x + best.w <= CANONICAL_COLS) {
      return dressed.map((it) => (it.id === item.id ? { ...it, ...best } : it));
    }
  }
  return repairLayout(
    dressed.map((it) => (it.id === item.id ? { ...it, w, h } : it)),
    CANONICAL_COLS,
    [item.id],
  ).items;
}

function choose(item: LayoutItem, { look, to }: LookChoice): void {
  if (!to) return;
  holdOn(item.id, to.kept);
  getDashboardStore()
    .getState()
    .actions.changeItems((items) => withLook(items, item, to), `look:${item.id}:${look.id}`);
  // It may have grown out of sight.
  setCanvas({ goTo: { id: item.id, stay: true } });
  say(look.name);
}

interface LookGridProps {
  item: LayoutItem;
  choices: readonly LookChoice[];
}

const GAP = 8;
const BESIDE = 4;
const LEAST = 95;

// The looks of a pane as pictures of the pane itself. One press and it is that one, with
// everything still in its place.
export const LookGrid: FC<LookGridProps> = ({ item, choices }) => {
  const { ref, width } = usePictures(GAP, BESIDE, LEAST);
  return (
    <div ref={ref} className="look-grid" role="group" aria-label="Look">
      {choices.map((choice) => {
        const { look, to, about } = choice;
        return (
          <div key={look.id} className={`look-card${to === null ? ' is-own' : ''}`} style={{ width }}>
            <LookPicture type={to?.type ?? item.type} props={to?.props ?? item.props} width={width} />
            <span className="look-card__name">{look.name}</span>
            {about && <span className="look-card__about">{about.short}</span>}
            {/* Over it and not around it: the picture is a pane, with buttons of its own. */}
            <button
              type="button"
              className="look-card__press"
              aria-pressed={to === null}
              aria-label={about ? `${look.name}, ${about.short}` : look.name}
              onClick={() => choose(item, choice)}
            />
          </div>
        );
      })}
    </div>
  );
};
