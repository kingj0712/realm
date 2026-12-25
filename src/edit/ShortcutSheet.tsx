import { useSyncExternalStore, type FC } from 'react';
import { SwitchField } from './panel/fields/SwitchField';
import { SHORTCUTS, SINGLE_KEYS, singleKeys, type Shortcut } from './shortcuts';
import { EditorWindow } from './ui/EditorWindow';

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
    <EditorWindow title="Shortcuts" size="lg" onClose={onClose}>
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
          <SwitchField
            label="Single-key shortcuts"
            note="Turn them off if you speak to this device instead of typing."
            isOn={isOn}
            onChange={singleKeys.set}
          />
        </section>
      </div>
    </EditorWindow>
  );
};
