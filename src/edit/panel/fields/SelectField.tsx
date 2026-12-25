import type { FC } from 'react';
import { mdiChevronDown } from '@mdi/js';
import { Icon } from '../../../components/Icon';

type Value = string | boolean;

interface SelectFieldProps {
  id?: string;
  label?: string;
  value: unknown;
  options: ReadonlyArray<{ value: Value; label: string }>;
  // What it is when nobody chooses. Without it one of the options has to be chosen.
  empty?: string;
  onChange: (value: Value | undefined) => void;
}

// One of a few. The list is the one of the browser: it opens over everything, and a phone
// has its own.
export const SelectField: FC<SelectFieldProps> = ({ id, label, value, options, empty, onChange }) => {
  const at = options.findIndex((option) => option.value === value);
  return (
    <span className="sel-field">
      <select
        id={id}
        className="ed-input sel-field__input"
        aria-label={label}
        value={at}
        onChange={(e) => onChange(options[Number(e.target.value)]?.value)}
      >
        {(empty !== undefined || at < 0) && <option value={-1}>{empty ?? 'Choose'}</option>}
        {options.map((option, i) => (
          <option key={String(option.value)} value={i}>
            {option.label}
          </option>
        ))}
      </select>
      <Icon path={mdiChevronDown} size={18} />
    </span>
  );
};
