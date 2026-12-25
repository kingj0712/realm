import { useMemo, useState, type FC, type ReactNode } from 'react';
import { mdiArrowRight } from '@mdi/js';
import { Icon } from '../../components/Icon';
import { useHass } from '../../hass';
import { useHouse, type Thing } from '../../house';
import { useActiveTab, useDashboardActions } from '../../state';
import { offerUndo } from '../canvas/commands';
import { EntityPicker } from '../EntityPicker';
import { EditorWindow } from '../ui/EditorWindow';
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
  const { things, panes } = strays;
  // What somebody chose, null for "leave it". The rest is as suggested.
  const [picked, setPicked] = useState<Readonly<Record<string, Thing | null>>>({});
  const chosenFor = (stray: Stray): Thing | undefined =>
    picked[stray.id] === undefined ? stray.best : (picked[stray.id] ?? undefined);
  const chosen = new Map(things.flatMap((s) => (chosenFor(s) ? [[s.id, chosenFor(s)!] as const] : [])));
  // A pane as a whole: filled, unless somebody says no.
  const [left, setLeft] = useState<Readonly<Record<string, boolean>>>({});
  const filled = panes.filter((pane) => pane.props && !left[pane.id]);

  const isEmpty = things.length === 0 && panes.length === 0;
  const count = chosen.size + filled.length;
  const others = things.filter((s) => !s.best);
  const nothing = panes.filter((pane) => !pane.props).map((pane) => pane.name);
  const list = (of: readonly Stray[], also?: ReactNode) => (
    <ul className="ed-rows">
      {of.map((stray) => (
        <Row
          key={stray.id}
          stray={stray}
          thing={chosenFor(stray)}
          onPick={(thing) => setPicked((was) => ({ ...was, [stray.id]: thing }))}
        />
      ))}
      {also}
    </ul>
  );

  const replace = () => {
    setTileProps({
      ...withReplaced(items, chosen, house),
      ...Object.fromEntries(filled.map((pane) => [pane.id, pane.props!])),
    });
    onClose();
    offerUndo(`Replaced ${count} device${count === 1 ? '' : 's'}`);
  };

  return (
    <EditorWindow
      title="Replace devices"
      subtitle={`On the tab ${name}`}
      size="lg"
      onClose={onClose}
      foot={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {isEmpty ? 'Close' : 'Cancel'}
          </button>
          {!isEmpty && (
            <button
              type="button"
              className="btn btn--primary"
              disabled={count === 0}
              onClick={replace}
              data-testid="replace-devices"
            >
              {count === 0 ? 'Replace' : `Replace ${count}`}
            </button>
          )}
        </>
      }
    >
      {isEmpty ? (
        <p className="ed-note">Everything on this tab is in this house. There is nothing to replace.</p>
      ) : (
        <p className="ed-note">
          These are not in this house. Beside each stands what comes closest. The panes keep their look and
          their place.
        </p>
      )}
      {things.length + panes.length > others.length + nothing.length &&
        list(
          things.filter((s) => s.best),
          panes
            .filter((pane) => pane.props)
            .map(({ id, name }) => (
              <li key={id} className="ed-row swap-row">
                <div className="ed-row__text">
                  <div className="ed-row__title">{name}</div>
                </div>
                <Arrow />
                <label className="swap-whole">
                  <input
                    type="checkbox"
                    className="ed-box"
                    checked={!left[id]}
                    onChange={() => setLeft((was) => ({ ...was, [id]: !was[id] }))}
                  />
                  <span>Everything this house has for it</span>
                </label>
              </li>
            )),
        )}
      {others.length + nothing.length > 0 && (
        <section className="swap-others" aria-labelledby="swap-others">
          <h3 id="swap-others" className="ed-group">
            Nothing like it here
          </h3>
          {others.length > 0 && list(others)}
          {nothing.length > 0 && (
            <p className="swap-nothing">
              {someOf(nothing, 12)} {nothing.length === 1 ? 'stays' : 'stay'} as before.
            </p>
          )}
        </section>
      )}
    </EditorWindow>
  );
};

interface RowProps {
  stray: Stray;
  thing: Thing | undefined;
  onPick: (thing: Thing | null) => void;
}

const Row: FC<RowProps> = ({ stray, thing, onPick }) => {
  const { things } = useHouse();
  const { name, panes, look, offers, fits } = stray;
  const where = panes.filter((pane) => pane !== name);
  const best = useMemo(() => offers.map((offer) => ({ thing: offer, from: 'What comes closest' })), [offers]);
  return (
    <li className="ed-row swap-row">
      <div className="ed-row__text">
        <div className="ed-row__title">{name}</div>
        <div className="ed-row__meta">{where.length > 0 ? `In ${someOf(where, 2)}` : (look ?? stray.id)}</div>
      </div>
      <Arrow />
      <EntityPicker
        label={`Instead of ${name}`}
        value={thing?.id ?? ''}
        empty="Leave it as it is"
        best={best}
        fits={fits}
        onChange={(id) => onPick(things.get(id) ?? null)}
        onClear={() => onPick(null)}
      />
    </li>
  );
};

const Arrow: FC = () => (
  <span className="swap-row__arrow">
    <Icon path={mdiArrowRight} size={18} />
  </span>
);
