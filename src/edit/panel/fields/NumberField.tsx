import { useEffect, useRef, useState, type FC, type KeyboardEvent } from 'react';
import { decimalSign } from '../../../format/value';
import { useHassEnv } from '../../../hass';

interface NumberFieldProps {
  id?: string;
  label?: string;
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  empty?: string;
  unit?: string;
}

const IDLE_MS = 450;

// "18", "18.5", "18,5", "5,000" and "1 200,5". Null for what is no number (yet): "-".
//
// Notes to self: `decimal` is the sign of the language somebody reads numbers in. A comma
// is taken for one also where it is the point, because half of the keyboards of a phone
// have only the one. But "5,000" is five thousand there, and an alarm above 5 W is one that
// nobody understands.
export function numberIn(text: string, decimal = '.'): number | null {
  const bare = text
    .trim()
    .replace(/\u2212/g, '-')
    .replace(/[\s\u00a0\u202f'\u2019]/g, '');
  const signs = bare.match(/[.,]/g) ?? [];
  const last = Math.max(bare.lastIndexOf('.'), bare.lastIndexOf(','));
  const isGroups = /^-?[1-9]\d{0,2}([.,]\d{3})+$/.test(bare);
  // Both of them: the last one is the decimal sign. One of them twice: it is not.
  const hasDecimals =
    signs.length > 0 &&
    (new Set(signs).size === 2 || (signs.length === 1 && !(isGroups && bare[last] !== decimal)));
  const whole = hasDecimals ? bare.slice(0, last) : bare;
  if (/[.,]/.test(whole) && !/^-?\d{1,3}([.,]\d{3})+$/.test(whole)) return null;
  const plain = whole.replace(/[.,]/g, '') + (hasDecimals ? `.${bare.slice(last + 1)}` : '');
  return /^-?(\d+\.?\d*|\.\d+)$/.test(plain) ? Number(plain) : null;
}

const textOf = (value: number | undefined, decimal: string): string =>
  value === undefined ? '' : String(value).replace('.', decimal);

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
  // What was there before somebody began to type, for Escape.
  const before = useRef<number | undefined>(undefined);
  const decimal = decimalSign(useHassEnv().locale);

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
    if (draft === null) before.current = value;
    setDraft(text);
    const next = text.trim() === '' ? undefined : numberIn(text, decimal);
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
    // Throws away what was typed, also what has counted already on the way to 30. Once more
    // and it is the panel that closes.
    if (e.key === 'Escape' && draft !== null) {
      e.preventDefault();
      e.stopPropagation();
      e.nativeEvent.stopImmediatePropagation();
      window.clearTimeout(timer.current);
      waiting.current = null;
      setDraft(null);
      if (value !== before.current) onChange(before.current);
      return;
    }
    const by = { ArrowUp: 1, ArrowDown: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const now = draft === null ? value : numberIn(draft, decimal);
    const decimals = String(now ?? '').split('.')[1]?.length ?? 0;
    type(((now ?? 0) + by).toFixed(decimals).replace('.', decimal));
  };
  const isOdd = draft !== null && draft.trim() !== '' && numberIn(draft, decimal) === null;
  return (
    <span className={`num-field${unit ? ' has-unit' : ''}`}>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        className="ed-input num-field__input"
        aria-label={label}
        aria-invalid={isOdd || undefined}
        value={draft ?? textOf(value, decimal)}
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
