import { useMemo, useState, type FC } from 'react';
import { mdiChevronDown, mdiClose } from '@mdi/js';
import { Icon } from '../components/Icon';
import { useEntity } from '../hass';
import { useHouse, type Thing } from '../house';
import { ICON_LIBRARY } from './iconLookup';
import { iconFor } from './looks';
import { NowText } from './panel/NowText';
import { ThingPicker } from './panel/ThingPicker';
import { whereOf, type Choice } from './panel/tree';

interface EntityPickerProps extends Choice {
  value: string;
  onChange: (id: string) => void;
  // Only these make sense here.
  domains?: readonly string[];
  // What is being chosen, for the window and for a screen reader.
  label?: string;
  // Written in place of where it stands: "Same device".
  note?: string;
  // What it says as long as nothing is chosen.
  empty?: string;
  // With one there is a cross that takes it away.
  onClear?: () => void;
}

// Which thing of the house a field is about: its name, where it stands and what it says
// now. A press opens the house to choose another one.
export const EntityPicker: FC<EntityPickerProps> = ({
  value,
  onChange,
  domains,
  fits,
  best,
  isNear,
  becomes,
  label = 'Choose a device',
  note,
  empty = 'Choose',
  onClear,
}) => {
  const house = useHouse();
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const thing = house.things.get(value);
  const chosen = useMemo(() => new Set(value ? [value] : []), [value]);
  const byDomain = useMemo(
    () => (domains ? (one: Thing) => domains.includes(one.domain) : undefined),
    [domains],
  );
  return (
    <div className="ent-field">
      <button
        type="button"
        className={`ent${value ? '' : ' ent--empty'}`}
        aria-haspopup="dialog"
        aria-expanded={anchor !== null}
        aria-label={`${label}: ${thing?.name ?? (value || 'none')}`}
        onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}
      >
        {thing ? (
          <>
            <Icon path={ICON_LIBRARY[iconFor(thing)]} size={18} />
            <span className="ent__text">
              <span className="ent__name">{thing.name}</span>
              <span className="ent__where">{note ?? whereOf(house).ofThing(thing)}</span>
            </span>
            <NowText id={thing.id} />
          </>
        ) : value ? (
          <Unknown id={value} />
        ) : (
          <span className="ent__text">{empty}</span>
        )}
        <Icon path={mdiChevronDown} size={18} />
      </button>
      {onClear && value && (
        <button
          type="button"
          className="ed-icon-btn"
          onClick={(e) => {
            // The cross goes with what it takes away, and the keyboard stays at the field.
            e.currentTarget.parentElement?.querySelector<HTMLElement>('.ent')?.focus();
            onClear();
          }}
          aria-label={`Take ${thing?.name ?? value} away`}
          title="Take it away"
        >
          <Icon path={mdiClose} size={16} />
        </button>
      )}
      {anchor && (
        <ThingPicker
          label={label}
          anchor={anchor}
          chosen={chosen}
          best={best}
          fits={fits ?? byDomain}
          isNear={isNear}
          becomes={becomes}
          // The one it is now stands on top of the list, to go back to. It was chosen again
          // like any other, and everything somebody had set for it was gone.
          onPick={(id) => id !== value && onChange(id)}
          onClose={() => setAnchor(null)}
        />
      )}
    </div>
  );
};

// Not in the house: hidden in Home Assistant, gone, or typed by somebody.
const Unknown: FC<{ id: string }> = ({ id }) => {
  const name = useEntity(id)?.attributes.friendly_name as string | undefined;
  return (
    <>
      <span className="ent__text">
        <span className={`ent__name${name ? '' : ' mono'}`}>{name ?? id}</span>
        <span className="ent__where">{name ? 'Hidden in Home Assistant' : 'Not found in your home'}</span>
      </span>
      {name && <NowText id={id} />}
    </>
  );
};
