import type { FC, PointerEvent, ReactNode } from 'react';
import { mdiCheck, mdiChevronRight, mdiPageLayoutHeader, mdiPlus } from '@mdi/js';
import { Icon } from '../../components/Icon';
import type { House, Thing } from '../../house';
import { ICON_LIBRARY } from '../iconLookup';
import { iconOf, leadOf, type Subject } from './bring';
import { NowText } from './NowText';
import { thingsOfRow, type Row } from './tree';

// What a row puts on the page, if it is something.
export const subjectOf = (row: Row): Subject | null =>
  row.kind === 'area'
    ? row.area
    : row.kind === 'device'
      ? row.device
      : row.kind === 'thing'
        ? row.thing
        : null;

export const isOpenable = (row: Row): row is Row & { isOpen: boolean } =>
  'isOpen' in row && row.isOpen !== null;

const countText = (n: number): string => (n === 1 ? '1 device' : `${n} devices`);

interface HouseRowProps {
  row: Row;
  house: House;
  isStop: boolean;
  // Entity ids that are on this page already.
  used?: ReadonlySet<string>;
  // In a list to choose from: the one that is chosen now.
  isChosen?: boolean;
  // In place of what it says now.
  aside?: string;
  onPress: () => void;
  // Without one there is no plus.
  onAdd?: () => void;
  // The rows around it have one, so what this one says ends where theirs does. Notes to self:
  // an element and not :has(), which every opening of the panel had to pay for.
  hasPlaceForPlus?: boolean;
  // It has just been added from here, and stays for a moment to say so.
  isAdded?: boolean;
  onHold?: (e: PointerEvent<HTMLElement>) => void;
}

// One row of the house: a room, a device, something on it. The name, what it says now, a
// tick when it is on this page, and a plus.
export const HouseRow: FC<HouseRowProps> = ({
  row,
  house,
  isStop,
  used,
  isChosen,
  aside,
  onPress,
  onAdd,
  hasPlaceForPlus = false,
  isAdded = false,
  onHold,
}) => {
  if (row.kind === 'head') {
    return (
      <div className="hrow-head" role="row">
        <span role="columnheader">{row.text}</span>
      </div>
    );
  }
  if (row.kind === 'empty') {
    return (
      <div className="hrow-empty" role="row">
        <span role="gridcell">{row.text}</span>
      </div>
    );
  }
  // Of a room how much of it is here. All of it is a tick, as for a device.
  const isHere = (things: readonly Thing[]) => things.some((thing) => used?.has(thing.id));
  const here = row.kind === 'area' ? row.has.filter(isHere).length : 0;
  const isUsed = row.kind === 'area' ? here > 0 && here === row.count : isHere(thingsOfRow(row));
  const { name, now, icon } = partsOf(row, house, here);
  const where = 'where' in row ? row.where : undefined;
  const fold = isOpenable(row) ? row.isOpen : null;
  const tab = isStop ? 0 : -1;
  return (
    <div
      className={`hrow hrow--${row.kind}${isChosen ? ' is-chosen' : ''}`}
      role="row"
      aria-level={row.level}
      aria-expanded={fold ?? undefined}
      aria-selected={isChosen}
      style={{ paddingLeft: (row.level - 1) * 20 }}
    >
      <span role="gridcell" className="hrow__cell">
        <button
          type="button"
          data-row-main
          className={`hrow__main${onHold ? ' drag-source' : ''}`}
          tabIndex={tab}
          disabled={isAdded}
          onPointerDown={onHold}
          onClick={onPress}
        >
          <span className={`hrow__fold${fold ? ' is-open' : ''}`}>
            {fold !== null && <Icon path={mdiChevronRight} size={18} />}
            {row.kind === 'new' && <Icon path={mdiPageLayoutHeader} size={18} />}
          </span>
          {icon && (
            <span className="hrow__icon">
              <Icon path={ICON_LIBRARY[icon]} size={18} />
            </span>
          )}
          <span className="hrow__text">
            <span className="hrow__line">
              <span className="hrow__name">{name}</span>
              {isChosen && (
                <span className="hrow__used">
                  <Icon path={mdiCheck} size={16} />
                </span>
              )}
              {isUsed && (
                <span className="hrow__used" title="On this page">
                  <Icon path={mdiCheck} size={14} />
                  <span className="sr-only">, on this page</span>
                </span>
              )}
            </span>
            {where && <span className="hrow__where">{where}</span>}
          </span>
          {isAdded ? <span className="now">Added</span> : aside ? <span className="now">{aside}</span> : now}
        </button>
      </span>
      {isAdded && (
        <span role="gridcell" className="hrow__added">
          <Icon path={mdiCheck} size={18} />
        </span>
      )}
      {hasPlaceForPlus && !onAdd && !isAdded && <span className="hrow__none" aria-hidden />}
      {onAdd && !isAdded && (
        <span role="gridcell">
          <button
            type="button"
            className="ed-icon-btn hrow__add"
            tabIndex={tab}
            onClick={onAdd}
            aria-label={`Add ${name}`}
            title={row.kind === 'area' ? 'Add as a section' : 'Add to the page'}
          >
            <Icon path={mdiPlus} size={18} />
          </button>
        </span>
      )}
    </div>
  );
};

type Shown = Exclude<Row, { kind: 'head' } | { kind: 'empty' }>;

function partsOf(row: Shown, house: House, here: number): { name: string; now?: ReactNode; icon?: string } {
  const nowOf = (thing: Thing | undefined) => thing && <NowText id={thing.id} />;
  switch (row.kind) {
    case 'new':
      return { name: row.name };
    case 'area':
      return {
        name: row.area.name,
        now: (
          <span className="now">
            {here > 0 && here < row.count ? `${here} of ${row.count} here` : countText(row.count)}
          </span>
        ),
      };
    case 'group':
      return { name: row.name, now: <span className="now">{row.count}</span> };
    case 'more':
      return { name: `${row.count} more` };
    case 'device':
      return {
        name: row.device.name,
        now: nowOf(leadOf(row.device, house)),
        icon: iconOf(row.device, house),
      };
    case 'thing':
      // On its device it stands under the name of it, and the device has the icon.
      return {
        name: row.name,
        now: nowOf(row.thing),
        icon: row.level < 3 ? iconOf(row.thing, house) : undefined,
      };
  }
}
