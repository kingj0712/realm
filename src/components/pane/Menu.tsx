import { useEffect, useLayoutEffect, useRef, type FC, type KeyboardEvent } from 'react';
import { mdiCheck } from '@mdi/js';
import { Icon } from '../Icon';
import { ModalPortal } from '../ModalPortal';

export interface Option {
  value: string;
  // Natural case.
  label: string;
}

interface MenuProps {
  label: string;
  options: readonly Option[];
  value: string;
  // The box of the button that opened it.
  anchor: DOMRect;
  onSelect: (value: string) => void;
  onClose: () => void;
}

const EDGE = 8;

// A short list of choices beside the button that opened it. Segmented uses it
// when its options do not fit; a tile hardly ever needs it directly.
//
// Notes to self:
// - It lives in the modal root, or the pane would cut it off. React events still
//   bubble to the pane that rendered it, hence the stopPropagation.
// - The layer behind it takes the click that closes it, so that click does not
//   also press what is under it.
export const Menu: FC<MenuProps> = ({ label, options, value, anchor, onSelect, onClose }) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const items = () => [...(ref.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])];

  // Under the button, or above it when the screen ends first. Written to the
  // element before the paint, because it takes the menu's own height to know.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { height, width } = el.getBoundingClientRect();
    const below = anchor.bottom + 4;
    const fits = below + height <= window.innerHeight - EDGE;
    el.style.top = `${Math.max(EDGE, fits ? below : anchor.top - 4 - height)}px`;
    el.style.left = `${Math.max(EDGE, Math.min(anchor.left, window.innerWidth - EDGE - width))}px`;
    const all = [...el.querySelectorAll<HTMLButtonElement>('button')];
    (all.find((b) => b.getAttribute('aria-checked') === 'true') ?? all[0])?.focus();
  }, [anchor]);

  // The button it belongs to moves away under it.
  useEffect(() => {
    window.addEventListener('resize', onClose);
    return () => window.removeEventListener('resize', onClose);
  }, [onClose]);

  const move = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      onClose();
      return;
    }
    const all = items();
    const at = all.indexOf(e.target as HTMLButtonElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[e.key];
    if (to == null) return;
    e.preventDefault();
    all[(to + all.length) % all.length]?.focus();
  };

  return (
    <ModalPortal>
      <div
        className="menu-layer"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
      >
        <div
          ref={ref}
          className="menu"
          role="menu"
          aria-label={label}
          style={{ minWidth: anchor.width }}
          onKeyDown={move}
        >
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              role="menuitemradio"
              aria-checked={o.value === value}
              className={`menu__item${o.value === value ? ' is-selected' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                onSelect(o.value);
              }}
            >
              <span className="menu__label">{o.label}</span>
              {o.value === value && <Icon path={mdiCheck} size={16} />}
            </button>
          ))}
        </div>
      </div>
    </ModalPortal>
  );
};
