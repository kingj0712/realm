import { useSyncExternalStore, type FC } from 'react';
import { TileModal } from '../components/tiles/TileModal';
import { SHORTCUTS, SINGLE_KEYS, singleKeys, type Shortcut } from './shortcuts';

const Rows: FC<{ rows: readonly Shortcut[] }> = ({ rows }) => (
  <dl className="keys">
    {rows.map(({ keys, does }) => (
      <div key={does} className="keys__row">
        <dt>{does}</dt>
        <dd>
          {keys.map((key) => (
            <kbd key={key} className="ed-key">
              {key}
            </kbd>
          ))}
        </dd>
      </div>
    ))}
  </dl>
);

export const ShortcutSheet: FC<{ onClose: () => void }> = ({ onClose }) => {
  const isOn = useSyncExternalStore(singleKeys.subscribe, singleKeys.get);
  return (
    <TileModal title="Shortcuts" size="lg" onClose={onClose}>
      <div className="key-sheet">
        {SHORTCUTS.map((group) => (
          <section key={group.name}>
            <h3 className="ed-group">{group.name}</h3>
            <Rows rows={group.rows} />
          </section>
        ))}
        <section>
          <h3 className="ed-group">One key</h3>
          <div className={isOn ? undefined : 'keys-off'}>
            <Rows rows={SINGLE_KEYS} />
          </div>
          <label className="ed-check">
            <input type="checkbox" checked={isOn} onChange={(e) => singleKeys.set(e.target.checked)} />
            <span>
              Single-key shortcuts
              <small>Turn them off if you speak to this device instead of typing.</small>
            </span>
          </label>
        </section>
      </div>
    </TileModal>
  );
};
