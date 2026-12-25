import { useEffect, useRef, useState, type FC, type KeyboardEvent } from 'react';

interface NumberFieldProps {
  id?: string;
  label?: string;
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  empty?: string;
  unit?: string;
}

const IDLE_MS = 450;

// "18", "18.5" and "18,5". Null for what is no number (yet): "-", "18.".
export function numberIn(text: string): number | null {
  const plain = text
    .trim()
    .replace(/\u2212/g, '-')
    .replace(',', '.');
  return /^-?(\d+\.?\d*|\.\d+)$/.test(plain) ? Number(plain) : null;
}

const textOf = (value: number | undefined): string => (value === undefined ? '' : String(value));

// A number somebody types.
//
// Notes to self:
// - It waits until nobody has typed for a moment, or until Enter or the next field. A limit
//   of 18 is a limit of 1 on the way, and the pane would be in alarm for that long.
// - Not type="number": that one changes under a wheel that was meant for the list, and it
//   does not say what was typed when that is no number.
export const NumberField: FC<NumberFieldProps> = ({ id, label, value, onChange, empty, unit }) => {
  // What is being typed. Null: what is saved.
  const [draft, setDraft] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const waiting = useRef<(() => void) | null>(null);

  const settle = () => {
    window.clearTimeout(timer.current);
    waiting.current?.();
    waiting.current = null;
  };
  // Another pane is selected in the middle of a word: what was typed still counts.
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      waiting.current?.();
    },
    [],
  );

  const type = (text: string) => {
    setDraft(text);
    const next = text.trim() === '' ? undefined : numberIn(text);
    window.clearTimeout(timer.current);
    waiting.current = next === null || next === value ? null : () => onChange(next);
    timer.current = window.setTimeout(settle, IDLE_MS);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      settle();
      setDraft(null);
      return;
    }
    const by = { ArrowUp: 1, ArrowDown: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const now = draft === null ? value : numberIn(draft);
    const decimals = String(now ?? '').split('.')[1]?.length ?? 0;
    type(((now ?? 0) + by).toFixed(decimals));
  };
  const isOdd = draft !== null && draft.trim() !== '' && numberIn(draft) === null;
  return (
    <span className={`num-field${unit ? ' has-unit' : ''}`}>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        className="ed-input num-field__input"
        aria-label={label}
        aria-invalid={isOdd || undefined}
        value={draft ?? textOf(value)}
        placeholder={empty}
        autoComplete="off"
        onChange={(e) => type(e.target.value)}
        onKeyDown={onKeyDown}
        onBlur={() => {
          settle();
          setDraft(null);
        }}
      />
      {unit && <span className="num-field__unit">{unit}</span>}
    </span>
  );
};
