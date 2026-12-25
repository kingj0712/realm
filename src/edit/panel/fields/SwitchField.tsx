import { useId, type FC } from 'react';

interface SwitchFieldProps {
  label: string;
  note?: string;
  isOn: boolean;
  onChange: (isOn: boolean) => void;
}

// On or off, over the whole line: the words are as good to press as the switch. In the
// accent and not in the color of a lamp that is on, because nothing in the house is.
export const SwitchField: FC<SwitchFieldProps> = ({ label, note, isOn, onChange }) => {
  const id = useId();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isOn}
      aria-labelledby={id}
      className="switch-field"
      onClick={() => onChange(!isOn)}
    >
      <span className="switch-field__text">
        <span id={id}>{label}</span>
        {note && <span className="field__note">{note}</span>}
      </span>
      <span className="switch-field__track">
        <span className="switch-field__knob" />
      </span>
    </button>
  );
};
