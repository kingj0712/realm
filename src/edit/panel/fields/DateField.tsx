import type { FC } from 'react';
import { FieldSet } from './Field';
import { TextField } from './TextField';

const PARTS = /^(\d{4}-\d\d-\d\d)(?:[T ](\d\d:\d\d)(?::\d\d)?)?$/;

interface DateFieldProps {
  label: string;
  value: unknown;
  onChange: (value: string | undefined) => void;
}

// A day, and a time when there is one. In the pickers of the browser, which write it the
// way somebody is used to.
export const DateField: FC<DateFieldProps> = ({ label, value, onChange }) => {
  const saved = typeof value === 'string' ? value : '';
  const [, day = '', time = ''] = PARTS.exec(saved) ?? [];
  // With a time zone in it, from before there was a picker. Nobody should lose that.
  if (saved && !day) {
    return (
      <FieldSet label={label}>
        <TextField label={label} value={saved} onChange={onChange} isMono />
      </FieldSet>
    );
  }
  return (
    <FieldSet label={label}>
      <div className="pair">
        <input
          type="date"
          className="ed-input"
          aria-label={`${label}, day`}
          value={day}
          onChange={(e) =>
            onChange(e.target.value ? e.target.value + (time ? `T${time}:00` : '') : undefined)
          }
        />
        <input
          type="time"
          className="ed-input"
          aria-label={`${label}, time`}
          value={time}
          disabled={!day}
          onChange={(e) => onChange(e.target.value ? `${day}T${e.target.value}:00` : day)}
        />
      </div>
    </FieldSet>
  );
};
