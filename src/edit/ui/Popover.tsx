import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  type FC,
  type KeyboardEvent,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import { mdiCheck, mdiChevronLeft, mdiChevronRight } from '@mdi/js';
import { Icon } from '../../components/Icon';
import { ModalPortal } from '../../components/ModalPortal';
import { useDialogFocus } from '../../components/useDialogFocus';

const EDGE = 8;
const GAP = 6;

// What a menu changes, on screen, and where the free page ends beside it.
export interface Subject {
  left: number;
  top: number;
  right: number;
  until: number;
}

interface PopoverProps {
  label: string;
  // The box of the button that opened it.
  anchor: DOMRect;
  // What the menu changes: asked for after every step, because it may have moved. The menu
  // stands beside it, so that somebody sees what each press does.
  beside?: () => Subject | undefined;
  // Which edges stand in line.
  align?: 'start' | 'end';
  onClose: () => void;
  // Where the focus goes when what opened it is gone by then.
  instead?: readonly string[];
  // For a list of the house, which needs the room.
  wide?: boolean;
  children: ReactNode;
}

const CloseContext = createContext<() => void>(() => undefined);

// A small window beside the button that opened it: the menus of the dock and of a pane.
//
// Notes to self:
// - The keyboard's side is the one of every window here (useDialogFocus): the focus goes
//   in, Escape closes, and the button has it back. In a menu the arrows walk through the
//   items as well.
// - The layer behind it takes the click that closes it, so that click does not also press
//   what is under it.
export const Popover: FC<PopoverProps> = ({
  label,
  anchor,
  beside,
  align = 'start',
  onClose,
  instead,
  wide,
  children,
}) => {
  const { ref, onKeyDown } = useDialogFocus(onClose, instead);

  const place = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const { offsetHeight: height, offsetWidth: width } = el;
    const put = (left: number, top: number) => {
      el.style.left = `${Math.max(EDGE, Math.min(left, window.innerWidth - EDGE - width))}px`;
      el.style.top = `${Math.max(EDGE, Math.min(top, window.innerHeight - EDGE - height))}px`;
    };
    // At its right, else at its left, else over the panel. Over the pane only when the
    // screen has nothing else.
    const what = beside?.();
    const right = what && what.right + EDGE;
    if (what && right! + width <= what.until - EDGE) return put(right!, what.top);
    if (what && what.left - EDGE - width >= EDGE) return put(what.left - EDGE - width, what.top);
    if (what && right! + width <= window.innerWidth - EDGE) return put(right!, what.top);
    // Under the button, or above it when the screen ends first.
    const below = anchor.bottom + GAP;
    const fits = below + height <= window.innerHeight - EDGE;
    put(align === 'start' ? anchor.left : anchor.right - width, fits ? below : anchor.top - GAP - height);
  }, [ref, anchor, beside, align]);

  // After every render, because a list inside it can take the place of another one.
  useLayoutEffect(place);
  // And the page may still be on its way to where the pane went.
  useEffect(() => {
    if (!beside) return;
    window.addEventListener('scroll', place, true);
    return () => window.removeEventListener('scroll', place, true);
  }, [beside, place]);

  const walk = (e: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step && !e.defaultPrevented) {
      const items = [...(ref.current?.querySelectorAll<HTMLElement>('.ed-item:not(:disabled)') ?? [])];
      const at = items.indexOf(e.target as HTMLElement);
      if (items.length > 0) {
        e.preventDefault();
        items[at < 0 ? (step > 0 ? 0 : items.length - 1) : (at + step + items.length) % items.length].focus();
      }
    }
    onKeyDown(e);
  };
  const stop = (e: SyntheticEvent) => e.stopPropagation();

  return (
    <ModalPortal>
      {/* A portal is still a child to React: without this a press in here would also be a
          press on the canvas. */}
      <div
        className="ed-layer"
        onPointerDown={stop}
        onClick={(e) => {
          stop(e);
          onClose();
        }}
      >
        <div
          ref={ref}
          className={`ed-popover${wide ? ' ed-popover--wide' : ''}`}
          role="dialog"
          aria-label={label}
          tabIndex={-1}
          onClick={stop}
          onKeyDown={walk}
        >
          <CloseContext.Provider value={onClose}>{children}</CloseContext.Provider>
        </div>
      </div>
    </ModalPortal>
  );
};

interface ItemProps {
  icon?: string;
  // Instead of an icon.
  picture?: ReactNode;
  children: ReactNode;
  // Why it is grey, or what it is about.
  note?: string;
  // The keys that do the same.
  keys?: string;
  checked?: boolean;
  // It opens another list.
  more?: boolean;
  disabled?: boolean;
  // Stay open after it.
  stay?: boolean;
  autoFocus?: boolean;
  testId?: string;
  onSelect: () => void;
}

export const MenuItem: FC<ItemProps> = ({
  icon,
  picture,
  children,
  note,
  keys,
  checked,
  more,
  disabled,
  stay,
  autoFocus,
  testId,
  onSelect,
}) => {
  const close = useContext(CloseContext);
  return (
    <button
      type="button"
      className="ed-item"
      disabled={disabled}
      aria-pressed={checked}
      data-autofocus={autoFocus || undefined}
      data-testid={testId}
      onClick={() => {
        if (!stay && !more) close();
        onSelect();
      }}
    >
      <span className="ed-item__icon">{picture ?? (icon && <Icon path={icon} size={18} />)}</span>
      <span className="ed-item__text">
        <span className="ed-item__name">{children}</span>
        {note && <span className="ed-item__note">{note}</span>}
      </span>
      {keys && (
        <kbd className="ed-key" aria-hidden>
          {keys}
        </kbd>
      )}
      {checked && <Icon path={mdiCheck} size={16} />}
      {more && <Icon path={mdiChevronRight} size={16} />}
    </button>
  );
};

export const MenuLine: FC = () => <hr className="ed-line" />;

export const MenuBack: FC<{ children: ReactNode; onBack: () => void }> = ({ children, onBack }) => (
  <button type="button" className="ed-back" onClick={onBack} aria-label="Back">
    <Icon path={mdiChevronLeft} size={18} />
    <span>{children}</span>
  </button>
);
