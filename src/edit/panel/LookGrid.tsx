import { startTransition, useEffect, useMemo, useState, type FC } from 'react';
import type { House } from '../../house';
import { activeTabOf, getDashboardStore } from '../../state';
import { say, setCanvas } from '../canvas/canvasStore';
import type { LayoutItem } from '../types';
import { keptOf, lookChoices, switched, type LookChoice } from './lookChoices';
import { LookPicture } from './LookPicture';
import { usePictures } from './usePictures';

export const useLookChoices = (item: LayoutItem, house: House): LookChoice[] =>
  // `kept` is read when the pane changes, which is also when it is another one.
  useMemo(() => lookChoices(item, house, keptOf(item.id)), [item, house]);

function choose(item: LayoutItem, { look, to }: LookChoice): void {
  if (!to) return;
  const { actions, history } = getDashboardStore().getState();
  const next = switched(activeTabOf(history.present).items, item, to);
  actions.changeItems(() => next, `look:${item.id}:${look.id}`);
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
  // Eight live panes take a slow tablet a third of a second. What somebody pressed the pane
  // for is over them, so that is there first, and they come when there is time.
  const [isDrawn, setIsDrawn] = useState(false);
  useEffect(() => startTransition(() => setIsDrawn(true)), []);
  return (
    <div ref={ref} className="look-grid" role="group" aria-label="Look">
      {choices.map((choice) => {
        const { look, to, about } = choice;
        return (
          <div key={look.id} className={`look-card${to === null ? ' is-own' : ''}`} style={{ width }}>
            <LookPicture
              type={to?.type ?? item.type}
              props={to?.props ?? item.props}
              width={width}
              isDrawn={isDrawn}
            />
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
