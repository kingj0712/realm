import type { FC } from 'react';
import { useEntity } from '../../../hass';
import type { House } from '../../../house';
import { EntityPicker } from '../../EntityPicker';
import { fromOf } from '../bring';
import type { PropDescriptor } from '../../types';
import { iconFor, type Props } from '../../looks';
import { withField } from '../rowKinds';
import type { WordShape } from '../words';
import { ActionField } from './ActionField';
import { DateField } from './DateField';
import { Field, FieldSet } from './Field';
import { IconField } from './IconField';
import { LimitsField } from './LimitsField';
import { NumberField } from './NumberField';
import { RangeField } from './RangeField';
import { RowsField } from './RowsField';
import { SelectField } from './SelectField';
import { SwitchField } from './SwitchField';
import { TextField } from './TextField';
import { WordsField } from './WordsField';

interface SchemaFieldProps {
  prop: string;
  descriptor: PropDescriptor;
  // What it is a field of: the settings of a pane, or one row of a list.
  props: Props;
  // The entity those are about.
  about?: string;
  house: House;
  // How a pane keeps the words of a state.
  wordShape?: WordShape;
  // An action can have data.
  hasData?: boolean;
  onChange: (props: Props) => void;
}

// One prop as a field, by its kind.
export const SchemaField: FC<SchemaFieldProps> = ({
  prop,
  descriptor,
  props,
  about,
  house,
  wordShape = 'plain',
  hasData = false,
  onChange,
}) => {
  const { kind, label, empty, note, unit, options = [], domains, rowKind, on = false } = descriptor;
  const { unsets, older } = descriptor;
  const value = props[prop] ?? (older && props[older.prop] === true ? older.means : undefined);
  const set = (next: unknown) => {
    let changed = withField(props, prop, next);
    if (unsets && next !== undefined) changed = withField(changed, unsets, undefined);
    if (older) changed = withField(changed, older.prop, next === older.means || undefined);
    onChange(changed);
  };
  const thing = house.things.get(about ?? '');
  switch (kind) {
    case 'string':
      return (
        <Field label={label} note={note} isHalf={descriptor.half}>
          {(id) => <TextField id={id} value={value as string | undefined} empty={empty} onChange={set} />}
        </Field>
      );
    case 'number':
      return (
        <Field label={label} note={note} isHalf={descriptor.half}>
          {(id) => (
            <NumberField
              id={id}
              value={typeof value === 'number' ? value : undefined}
              empty={empty}
              unit={unit}
              onChange={set}
            />
          )}
        </Field>
      );
    case 'select':
      return (
        <Field label={label} note={note} isHalf={descriptor.half}>
          {(id) => <SelectField id={id} value={value} options={options} empty={empty} onChange={set} />}
        </Field>
      );
    case 'boolean': {
      const isOn = typeof value === 'boolean' ? value : on;
      // What is so anyway does not have to be said.
      return (
        <SwitchField
          label={label}
          note={note}
          isOn={isOn}
          onChange={(next) => set(next === on ? undefined : next)}
        />
      );
    }
    case 'icon':
      return (
        <Field label={label} note={note} isHalf={descriptor.half}>
          {() => (
            <IconField value={value as string | undefined} usual={thing && iconFor(thing)} onChange={set} />
          )}
        </Field>
      );
    case 'entity': {
      const id = typeof value === 'string' ? value : '';
      const chosen = house.things.get(id);
      return (
        <FieldSet label={label} note={note}>
          <EntityPicker
            label={label}
            value={id}
            domains={domains}
            note={chosen && fromOf(chosen, thing, house)}
            onChange={set}
            onClear={() => set(undefined)}
          />
        </FieldSet>
      );
    }
    case 'date':
      return <DateField label={label} value={value} onChange={set} />;
    case 'limits':
      return (
        <FieldSet label={label} note={note}>
          <LimitsField props={props} kind="both" thing={thing} house={house} onChange={onChange} />
        </FieldSet>
      );
    case 'words':
      return <WordsField label={label} shape={wordShape} value={value} entityId={about} onChange={set} />;
    case 'action':
      return <ActionField label={label} empty={empty} value={value} hasData={hasData} onChange={set} />;
    case 'range':
      return <RangeOf label={label} note={note} value={value} onChange={set} unitOf={props.tempEntityId} />;
    case 'rows':
      return (
        <FieldSet label={label} note={note}>
          <RowsField rowKind={rowKind} value={value} house={house} onChange={set} />
        </FieldSet>
      );
  }
};

// In the unit of the sensor it is about.
const RangeOf: FC<{
  label: string;
  note?: string;
  value: unknown;
  unitOf: unknown;
  onChange: (value: unknown) => void;
}> = ({ unitOf, ...field }) => {
  const unit = useEntity(typeof unitOf === 'string' ? unitOf : '')?.attributes.unit_of_measurement;
  return <RangeField {...field} unit={typeof unit === 'string' ? unit : undefined} />;
};
