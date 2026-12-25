import { useMemo, useState, type FC } from 'react';
import { mdiArrowRight, mdiChevronDown, mdiClose } from '@mdi/js';
import { TileModal } from '../../components/tiles/TileModal';
import { Icon } from '../../components/Icon';
import { stateText } from '../../format/stateText';
import { useEntity, useHass } from '../../hass';
import { searchHouse, useHouse, type House, type Thing } from '../../house';
import { useActiveTab, useDashboardActions } from '../../state';
import { offerUndo } from '../canvas/commands';
import { MenuItem, MenuLine, Popover } from '../ui/Popover';
import { useMedia } from '../ui/useMedia';
import { someOf } from './choice';
import { straysIn, withReplaced, type Stray } from './replace';

// "Replace devices": everything on this tab that is not in this house, with the best thing
// here beside each. All of it in one list and one press, and one step back.
export const ReplaceDevices: FC<{ onClose: () => void }> = ({ onClose }) => {
  const house = useHouse();
  const store = useHass();
  const { name, items } = useActiveTab();
  const { setTileProps } = useDashboardActions();
  const strays = useMemo(
    // Also there: what is hidden in Home Assistant, and what no pane is offered for.
    () =>
      straysIn(items, house, (id) =>
        store.isLive() ? store.isLiveEntity(id) : store.getEntity(id) !== null,
      ),
    [items, house, store],
  );
  // What somebody chose, null for "leave it". The rest is as suggested.
  const [picked, setPicked] = useState<Readonly<Record<string, Thing | null>>>({});
  const chosenFor = (stray: Stray): Thing | undefined =>
    picked[stray.id] === undefined ? stray.best : (picked[stray.id] ?? undefined);
  const chosen = new Map(strays.flatMap((s) => (chosenFor(s) ? [[s.id, chosenFor(s)!] as const] : [])));

  const found = strays.filter((s) => s.best);
  const others = strays.filter((s) => !s.best);
  const list = (of: readonly Stray[]) => (
    <ul className="ed-rows">
      {of.map((stray) => (
        <Row
          key={stray.id}
          stray={stray}
          thing={chosenFor(stray)}
          house={house}
          onPick={(thing) => setPicked((was) => ({ ...was, [stray.id]: thing }))}
        />
      ))}
    </ul>
  );

  const replace = () => {
    const changed = withReplaced(items, chosen, house);
    setTileProps(changed);
    onClose();
    const n = chosen.size;
    offerUndo(`Replaced ${n} device${n === 1 ? '' : 's'}`);
  };

  return (
    <TileModal title="Replace devices" subtitle={`On the tab ${name}`} onClose={onClose} size="lg">
      {strays.length === 0 ? (
        <p className="ed-note">Everything on this tab is in this house. There is nothing to replace.</p>
      ) : (
        <p className="ed-note">
          These are not in this house. Beside each stands what comes closest. The panes keep their look and
          their place.
        </p>
      )}
      {found.length > 0 && list(found)}
      {others.length > 0 && (
        <section className="swap-others" aria-labelledby="swap-others">
          <h3 id="swap-others" className="ed-group">
            Nothing like it here
          </h3>
          {list(others)}
        </section>
      )}
      <div className="ed-actions swap-actions">
        <button type="button" className="btn" onClick={onClose}>
          {strays.length === 0 ? 'Close' : 'Cancel'}
        </button>
        {strays.length > 0 && (
          <button
            type="button"
            className="btn btn--primary"
            disabled={chosen.size === 0}
            onClick={replace}
            data-testid="replace-devices"
          >
            {chosen.size === 0 ? 'Replace' : `Replace ${chosen.size}`}
          </button>
        )}
      </div>
    </TileModal>
  );
};

interface RowProps {
  stray: Stray;
  thing: Thing | undefined;
  house: House;
  onPick: (thing: Thing | null) => void;
}

const Row: FC<RowProps> = ({ stray, thing, house, onPick }) => {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const { name, panes } = stray;
  const where = panes.filter((pane) => pane !== name);
  return (
    <li className="ed-row swap-row">
      <div className="ed-row__text">
        <div className="ed-row__title">{name}</div>
        <div className="ed-row__meta">{where.length > 0 ? `In ${someOf(where, 2)}` : stray.id}</div>
      </div>
      <span className="swap-row__arrow">
        <Icon path={mdiArrowRight} size={18} />
      </span>
      <button
        type="button"
        className="swap-pick"
        aria-haspopup="dialog"
        aria-expanded={anchor !== null}
        aria-label={`Instead of ${name}: ${thing?.name ?? 'nothing'}`}
        onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}
      >
        <span className="ed-row__text">
          <span className={`ed-row__title${thing ? '' : ' swap-pick__none'}`}>
            {thing?.name ?? 'Leave it as it is'}
          </span>
          {thing && (
            <span className="ed-row__meta">
              <About thing={thing} house={house} />
            </span>
          )}
        </span>
        <Icon path={mdiChevronDown} size={18} />
      </button>
      {anchor && (
        <Picker
          title={`Instead of ${name}`}
          anchor={anchor}
          offers={stray.offers}
          current={thing}
          house={house}
          onPick={onPick}
          onClose={() => setAnchor(null)}
        />
      )}
    </li>
  );
};

const roomOf = (thing: Thing, house: House): string | undefined =>
  house.areas.find((area) => area.id === thing.areaId)?.name;

// Where it is and what it says right now: that tells two sensors apart.
const About: FC<{ thing: Thing; house: House }> = ({ thing, house }) => {
  const entity = useEntity(thing.id);
  return <>{[roomOf(thing, house), entity && stateText(entity).text].filter(Boolean).join(', ')}</>;
};

interface PickerProps {
  title: string;
  anchor: DOMRect;
  offers: readonly Thing[];
  current: Thing | undefined;
  house: House;
  onPick: (thing: Thing | null) => void;
  onClose: () => void;
}

// The ones that fit, and everything else by typing.
const Picker: FC<PickerProps> = ({ title, anchor, offers, current, house, onPick, onClose }) => {
  const [query, setQuery] = useState('');
  // On a phone the keyboard would come up over the list, which mostly has the answer.
  const isTouch = useMedia('(pointer: coarse)');
  const things = query.trim() ? searchHouse(house, query).things.slice(0, 8) : offers;
  return (
    <Popover label={title} anchor={anchor} onClose={onClose}>
      <div className="swap-search">
        <input
          type="search"
          className="ed-input"
          placeholder="Search your devices"
          aria-label="Search your devices"
          value={query}
          data-autofocus={isTouch ? undefined : true}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {things.map((thing) => (
        <MenuItem
          key={thing.id}
          checked={thing === current}
          note={[roomOf(thing, house), thing.id].filter(Boolean).join(', ')}
          onSelect={() => onPick(thing)}
        >
          {thing.name}
        </MenuItem>
      ))}
      {things.length === 0 && (
        <p className="swap-search__none">{query.trim() ? 'Nothing found.' : 'Type to find something.'}</p>
      )}
      <MenuLine />
      <MenuItem icon={mdiClose} onSelect={() => onPick(null)}>
        Leave it as it is
      </MenuItem>
    </Popover>
  );
};
