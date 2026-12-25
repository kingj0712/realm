import { useCallback, useLayoutEffect, useRef, useState, type FC, type KeyboardEvent } from 'react';
import { mdiChevronDown } from '@mdi/js';
import { observeSize } from '../../layout/observeSize';
import { Icon } from '../Icon';
import { nameFits, segmentsFit } from './fit';
import { Menu, type Option } from './Menu';

interface SegmentedProps {
  // What is being chosen: Mode, Fan speed. Printed when the control is one
  // button, read out always.
  label: string;
  options: readonly Option[];
  // The option the device reports. Something that is not in the list (a preset
  // set in another app) lights none of them.
  value: string;
  // The option asked for, while the device has not reported it: askedText(command,
  // topic). Has to be passed, or a pick looks as if it did nothing.
  requested: string | undefined;
  onSelect: (value: string) => void;
  // Print the name over it, in both forms: for the details, where "Auto, On,
  // Circulate" among four other controls does not say that it is about the fan.
  showName?: boolean;
  pending?: boolean;
  disabled?: boolean;
}

// One of a few: Off, Low, High. Up to four options beside each other where every
// one gets 56px and its whole word; otherwise one button with the current value,
// which opens the list (spec 7.6).
//
// Notes to self:
// - It measures itself, not the pane: the same control sits in a footer, in the
//   column of an L pane and in the details.
// - The arrow keys only move the focus and Enter or Space picks, unlike a plain
//   radio group. Every pick is a command, and arrowing from Heat to Off must not
//   start the cooling on the way.
export const Segmented: FC<SegmentedProps> = ({
  label,
  options,
  value,
  requested,
  onSelect,
  showName = false,
  pending = false,
  disabled = false,
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const [form, setForm] = useState<'row' | 'button' | 'value'>('row');
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const labels = options.map((o) => o.label).join('\n');
  const shown = options.find((o) => o.value === (requested ?? value));
  const says = shown?.label ?? '';

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const all = labels.split('\n');
    // The name next to what the button says now. Measured with the longest option it was
    // left out in half a phone, and a button that says AUTO does not say of what.
    const fit = (w: number) =>
      setForm(segmentsFit(all, w) ? 'row' : nameFits(label, says, w) ? 'button' : 'value');
    // By hand first: the observer reports after the first paint (see ListSlot).
    if (el.clientWidth > 0) fit(el.clientWidth);
    return observeSize(el, fit);
  }, [labels, label, says]);

  const close = useCallback(() => {
    setAnchor(null);
    opener.current?.focus();
  }, []);

  const pick = (next: string) => {
    if (next !== (requested ?? value)) onSelect(next);
  };
  const state = `${pending ? ' is-pending' : ''}${requested != null && requested !== value ? ' is-asked' : ''}`;

  const name = showName && (
    <span className="segmented__name" aria-hidden>
      {label}
    </span>
  );

  if (form !== 'row') {
    return (
      <div ref={ref} className="segmented">
        {name}
        <button
          ref={opener}
          type="button"
          className={`btn btn--choice${state}`}
          aria-haspopup="menu"
          aria-expanded={anchor != null}
          aria-label={shown ? `${label}: ${shown.label}` : label}
          disabled={disabled}
          onClick={(e) => {
            e.stopPropagation();
            setAnchor(e.currentTarget.getBoundingClientRect());
          }}
        >
          {form === 'button' && !showName && <span className="btn__name">{label}</span>}
          {shown && <span className="btn__label">{shown.label}</span>}
          <Icon path={mdiChevronDown} size={16} />
        </button>
        {anchor && (
          <Menu
            label={label}
            options={options}
            value={shown?.value ?? ''}
            anchor={anchor}
            onClose={close}
            onSelect={(next) => {
              close();
              pick(next);
            }}
          />
        )}
      </div>
    );
  }

  const selected = Math.max(
    0,
    options.findIndex((o) => o.value === (requested ?? value)),
  );
  const move = (e: KeyboardEvent<HTMLDivElement>) => {
    const all = [...e.currentTarget.querySelectorAll('button')];
    const at = all.indexOf(e.target as HTMLButtonElement);
    const to = {
      ArrowRight: at + 1,
      ArrowDown: at + 1,
      ArrowLeft: at - 1,
      ArrowUp: at - 1,
      Home: 0,
      End: all.length - 1,
    }[e.key];
    if (to == null) return;
    e.preventDefault();
    all[(to + all.length) % all.length]?.focus();
  };

  return (
    <div ref={ref} className="segmented">
      {name}
      <div className={`segmented__row${state}`} role="radiogroup" aria-label={label} onKeyDown={move}>
        {options.map((o, i) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={o.value === value}
            className={`segmented__option${o.value === value ? ' is-selected' : ''}${
              o.value === requested && requested !== value ? ' is-requested' : ''
            }`}
            tabIndex={i === selected ? 0 : -1}
            disabled={disabled}
            onClick={(e) => {
              e.stopPropagation();
              pick(o.value);
            }}
          >
            <span className="btn__label">{o.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
};
