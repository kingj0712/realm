import { useDeferredValue, useMemo, useRef, useState, type FC } from 'react';
import { mdiPlus } from '@mdi/js';
import { Icon } from '../../components/Icon';
import { useTouchPx } from '../../components/pane';
import { useHass } from '../../hass';
import { useHouse, type Thing } from '../../house';
import { looksLikeEntityId } from '../entityRemap';
import { Popover } from '../ui/Popover';
import { HouseRow } from './HouseRow';
import { RowList, type RowListHandle } from './RowList';
import { SearchField } from './SearchField';
import { choiceRows, type Choice, type Row } from './tree';

export interface ThingPickerProps extends Choice {
  label: string;
  anchor: DOMRect;
  // What is chosen now.
  chosen: ReadonlySet<string>;
  // Stays open, to choose one after the other.
  stay?: boolean;
  onPick: (id: string, thing: Thing | undefined) => void;
  onClose: () => void;
}

const LIST_PX = 372;
const canStop = (row: Row): boolean => row.kind === 'thing';

// A list of the house to choose one thing from, beside the field it is for: what suits it
// best first, then everything that fits, room by room.
export const ThingPicker: FC<ThingPickerProps> = ({
  label,
  anchor,
  chosen,
  stay = false,
  best,
  fits,
  onPick,
  onClose,
}) => {
  const house = useHouse();
  const store = useHass();
  const isCoarse = useTouchPx() > 32;
  const [query, setQuery] = useState('');
  const [isAll, setIsAll] = useState(false);
  const list = useRef<RowListHandle | null>(null);
  const asked = useDeferredValue(query);
  const rows = useMemo(() => {
    // The one it is now stands on top: that is where somebody is, and where they go back to.
    const [now] = stay ? [] : [...chosen].flatMap((id) => house.things.get(id) ?? []);
    const first = [
      ...(now ? [{ thing: now, from: 'Now' }] : []),
      ...(best ?? []).filter(({ thing }) => thing !== now),
    ];
    return choiceRows(house, { best: first, fits: isAll ? undefined : fits }, asked);
  }, [house, best, fits, isAll, asked, chosen, stay]);
  const px = isCoarse ? { head: 40, row: 48, found: 56 } : { head: 32, row: 36, found: 48 };
  const heightOf = (row: Row) =>
    row.kind === 'head' ? px.head : row.kind === 'thing' && row.where ? px.found : px.row;
  const total = rows.reduce((sum, row) => sum + heightOf(row), 0);
  // Hidden or switched off in Home Assistant, and somebody knows that it is there.
  const typed = asked.trim();
  const isId = looksLikeEntityId(typed) && !house.things.has(typed);
  const isPartial = !isAll && fits !== undefined;

  const pick = (id: string, thing?: Thing) => {
    onPick(id, thing);
    if (!stay) onClose();
  };
  return (
    <Popover label={label} anchor={anchor} wide onClose={onClose}>
      <div className="picker__search">
        <SearchField
          autoFocus={!isCoarse}
          value={query}
          onChange={setQuery}
          label={label}
          placeholder="Search your home"
          onDown={() => list.current?.enter()}
        />
      </div>
      <div className="picker__list" style={{ height: Math.min(LIST_PX, total) }}>
        <RowList ref={list} label={label} rows={rows} heightOf={heightOf} canStop={canStop}>
          {(row, isStop) => (
            <HouseRow
              row={row}
              house={house}
              isStop={isStop}
              isChosen={row.kind === 'thing' ? chosen.has(row.thing.id) : undefined}
              onPress={() => row.kind === 'thing' && pick(row.thing.id, row.thing)}
            />
          )}
        </RowList>
      </div>
      {isId && (
        <button type="button" className="ed-item picker__more" onClick={() => pick(typed)}>
          <Icon path={mdiPlus} size={18} />
          <span className="ed-item__text">
            <span className="ed-item__name mono">{typed}</span>
            <span className="ed-item__note">
              {store.getEntity(typed) ? 'Hidden in Home Assistant' : 'Not in Home Assistant now'}
            </span>
          </span>
        </button>
      )}
      {(isPartial || stay) && (
        <div className="picker__foot">
          {isPartial && (
            <button type="button" className="ed-link" onClick={() => setIsAll(true)}>
              Show everything
            </button>
          )}
          {stay && (
            <button type="button" className="btn" onClick={onClose}>
              Done
            </button>
          )}
        </div>
      )}
    </Popover>
  );
};
