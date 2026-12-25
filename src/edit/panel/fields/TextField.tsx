import type { FC } from 'react';

interface TextFieldProps {
  id?: string;
  label?: string;
  value: string | undefined;
  onChange: (value: string | undefined) => void;
  // What it is as long as nobody types anything.
  empty?: string;
  isMono?: boolean;
  // What is in it cannot be used.
  isOdd?: boolean;
}

// Changes the pane with every letter, so that one sees whether the name fits. The store
// makes one undo step of it.
export const TextField: FC<TextFieldProps> = ({ id, label, value, onChange, empty, isMono, isOdd }) => (
  <input
    id={id}
    type="text"
    className={`ed-input${isMono ? ' mono' : ''}`}
    aria-label={label}
    aria-invalid={isOdd || undefined}
    value={value ?? ''}
    placeholder={empty}
    autoComplete="off"
    onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value)}
  />
);
