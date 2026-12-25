import { useMemo, useState, type FC } from 'react';
import { mdiCancel } from '@mdi/js';
import { Icon } from '../../../components/Icon';
import { ICON_LIBRARY, ICON_NAMES } from '../../iconLookup';
import { Popover } from '../../ui/Popover';
import { SearchField } from '../SearchField';

interface IconFieldProps {
  value: string | undefined;
  onChange: (name: string | undefined) => void;
  // The one that goes with what the pane is about.
  usual?: string;
}

// mdiWaterPump is "Water pump".
export const iconName = (name: string): string => {
  const words = name
    .replace(/^mdi/, '')
    .replace(/([a-z])([A-Z0-9])/g, '$1 $2')
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

export const IconField: FC<IconFieldProps> = ({ value, onChange, usual }) => {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [query, setQuery] = useState('');
  const names = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const found = ICON_NAMES.filter((name) => words.every((w) => iconName(name).toLowerCase().includes(w)));
    // The usual one first: it is what somebody comes back for.
    return usual && found.includes(usual) ? [usual, ...found.filter((name) => name !== usual)] : found;
  }, [query, usual]);
  const path = value ? ICON_LIBRARY[value] : undefined;
  const pick = (name: string | undefined) => {
    onChange(name);
    setAnchor(null);
    setQuery('');
  };
  return (
    <>
      <button
        type="button"
        className="icon-btn"
        aria-haspopup="dialog"
        aria-expanded={anchor !== null}
        aria-label={`Icon: ${value ? iconName(value) : 'none'}`}
        title="Icon"
        onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}
      >
        <Icon path={path ?? mdiCancel} size={20} />
      </button>
      {anchor && (
        <Popover label="Icon" anchor={anchor} wide onClose={() => setAnchor(null)}>
          <div className="picker__search">
            <SearchField
              autoFocus
              value={query}
              onChange={setQuery}
              label="Search the icons"
              placeholder="Search icons"
            />
          </div>
          <div className="icon-grid">
            {query === '' && (
              <button
                type="button"
                className="icon-cell"
                aria-pressed={!value}
                aria-label="No icon"
                title="No icon"
                onClick={() => pick(undefined)}
              >
                <Icon path={mdiCancel} size={20} />
              </button>
            )}
            {names.map((name) => (
              <button
                key={name}
                type="button"
                className="icon-cell"
                aria-pressed={name === value}
                aria-label={iconName(name)}
                title={iconName(name)}
                onClick={() => pick(name)}
              >
                <Icon path={ICON_LIBRARY[name]} size={20} />
              </button>
            ))}
            {names.length === 0 && <p className="hrow-empty">{`No icon for "${query.trim()}"`}</p>}
          </div>
        </Popover>
      )}
    </>
  );
};
