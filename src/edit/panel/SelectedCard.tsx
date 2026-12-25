import type { FC } from 'react';
import { mdiTuneVariant } from '@mdi/js';
import { Icon } from '../../components/Icon';
import { useHouse } from '../../house';
import { isSectionHeader, sectionOf, sectionsOf } from '../../layout/sections';
import { useActiveTab, useDashboard } from '../../state';
import { orderOn } from '../../layout/phoneOrder';
import { setCanvas, useCanvas } from '../canvas/canvasStore';
import { moveInOrderTo } from '../canvas/commands';
import { sizeName, classOf } from '../canvas/sizes';
import { countOf, tileDisplayName, typeName } from '../canvas/words';
import { lookOfType } from '../looks';
import { LookGrid, useLookChoices } from './LookGrid';
import type { LayoutItem } from '../types';

const MOST = 4;

// The pane that has just been added, under the house it came from: another look is one
// press away, and the next thing can be dragged out without going back first.
export const SelectedCard: FC = () => {
  const items = useActiveTab().items;
  const id = useDashboard((s) => s.selectedTileId);
  const item = items.find((it) => it.id === id);
  if (!item) return null;
  const isHeader = isSectionHeader(item);
  const panes = isHeader ? (sectionOf(sectionsOf(items), item.id)?.items.length ?? 1) - 1 : 0;
  const size = classOf(item);
  const look = lookOfType(item.type)?.name ?? typeName(item.type);
  return (
    <section className="sel-card" aria-label="The selected pane">
      <div className="sel-card__head">
        <div className="sel-card__text">
          <span className="sel-card__name">{tileDisplayName(item)}</span>
          <span className="sel-card__what">
            {isHeader
              ? `Section, ${countOf(panes)}`
              : size
                ? `${look}, ${sizeName(size).toLowerCase()}`
                : look}
          </span>
        </div>
        <button
          type="button"
          className="btn"
          data-testid="open-settings"
          onClick={() => setCanvas({ panel: true })}
        >
          <Icon path={mdiTuneVariant} size={16} />
          Settings
        </button>
      </div>
      <PhonePlace item={item} />
      {!isHeader && <Looks item={item} />}
    </section>
  );
};

// On a phone a new pane goes to the end of the list, and there is no page to see it land
// on. So it says where it is, with the one other place that is worth a press.
const PhonePlace: FC<{ item: LayoutItem }> = ({ item }) => {
  const list = useCanvas((s) => s.list);
  const { items, name } = useActiveTab();
  if (!list) return null;
  const order = orderOn(items, list);
  const at = order.findIndex((it) => it.id === item.id);
  const where =
    at === 0
      ? `At the top of ${name}`
      : at === order.length - 1
        ? `At the end of ${name}`
        : `Place ${at + 1} of ${order.length} in ${name}`;
  return (
    <div className="sel-card__place">
      <span>{where}</span>
      {at > 0 && (
        <button type="button" className="ed-link" onClick={() => moveInOrderTo(item.id, 0, list)}>
          To the top
        </button>
      )}
    </div>
  );
};

const Looks: FC<{ item: LayoutItem }> = ({ item }) => {
  const choices = useLookChoices(item, useHouse());
  if (choices.length < 2) return null;
  // The one it has is always among them.
  const own = choices.findIndex(({ to }) => to === null);
  const shown = own < MOST ? choices.slice(0, MOST) : [...choices.slice(0, MOST - 1), choices[own]];
  return <LookGrid item={item} choices={shown} />;
};
