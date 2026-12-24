import type { FC } from 'react';

interface SwitchProps {
  on: boolean;
  onChange: (on: boolean) => void;
  // What it switches, for a screen reader.
  label: string;
  // The state in a word, printed in front of it: On, Off. Leave it out only
  // where the same line already says it (a Row with a word).
  word?: string;
  pending?: boolean;
  disabled?: boolean;
}

// On or off, where a lamp has no place: at the end of a Row, in the details, in
// a footer beside something else. A pane that is one switch uses the Lamp.
export const Switch: FC<SwitchProps> = ({ on, onChange, label, word, pending = false, disabled = false }) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    aria-label={label}
    className={`switch${on ? ' is-on' : ''}${pending ? ' is-pending' : ''}`}
    disabled={disabled}
    onClick={(e) => {
      e.stopPropagation();
      onChange(!on);
    }}
  >
    {word && <span className="switch__word">{word}</span>}
    <span className="switch__track">
      <span className="switch__knob" />
    </span>
  </button>
);
