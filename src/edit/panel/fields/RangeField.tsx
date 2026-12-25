import type { FC } from 'react';
import { FieldSet } from './Field';
import { NumberField } from './NumberField';
import { SwitchField } from './SwitchField';

interface Range {
  idealMin?: number;
  idealMax?: number;
}

interface RangeFieldProps {
  label: string;
  note?: string;
  value: unknown;
  unit?: string;
  onChange: (value: Range | undefined) => void;
}

// From and to. Left out the pane takes what is usual, and an empty one checks nothing.
export const RangeField: FC<RangeFieldProps> = ({ label, note, value, unit, onChange }) => {
  const range = value as Range | undefined;
  const isChecked = range === undefined || range.idealMin !== undefined || range.idealMax !== undefined;
  const isCelsius = unit === '\u00b0C';
  const set = (change: Range) => {
    const { idealMin, idealMax } = { ...range, ...change };
    const next = { ...(idealMin !== undefined && { idealMin }), ...(idealMax !== undefined && { idealMax }) };
    onChange(Object.keys(next).length > 0 ? next : undefined);
  };
  return (
    <FieldSet label={label} note={note}>
      {isChecked && (
        <div className="pair">
          <NumberField
            label="From"
            value={range?.idealMin}
            unit={unit}
            empty={isCelsius ? '32' : '90'}
            onChange={(idealMin) => set({ idealMin })}
          />
          <span className="pair__to">to</span>
          <NumberField
            label="To"
            value={range?.idealMax}
            unit={unit}
            empty={isCelsius ? '36' : '96'}
            onChange={(idealMax) => set({ idealMax })}
          />
        </div>
      )}
      <SwitchField label="Check it" isOn={isChecked} onChange={(isOn) => onChange(isOn ? undefined : {})} />
    </FieldSet>
  );
};
