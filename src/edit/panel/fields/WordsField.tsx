import type { FC } from 'react';
import { stateText } from '../../../format/stateText';
import { useEntity, useHassEnv } from '../../../hass';
import type { Props } from '../../looks';
import { MEANINGS, saidIn, statesOf, withSaid, type Said, type WordShape } from '../words';
import { FieldSet } from './Field';
import { SelectField } from './SelectField';
import { TextField } from './TextField';

interface WordsFieldProps {
  label: string;
  shape: WordShape;
  value: unknown;
  entityId: string | undefined;
  onChange: (value: Props | undefined) => void;
}

// Other words for the states of a thing: "Ajar" where Home Assistant says Open. In the
// empty field stands what the pane says by itself.
export const WordsField: FC<WordsFieldProps> = ({ label, shape, value, entityId, onChange }) => {
  const entity = useEntity(entityId ?? '');
  const env = useHassEnv();
  const saved = value && typeof value === 'object' ? (value as Props) : {};
  const domain = entityId?.split('.')[0];
  const usualOf = (state: string) =>
    entity
      ? stateText(
          { ...entity, state },
          { formatEntityState: env.formatEntityState, language: env.locale?.language },
        )
      : { text: state === 'on' ? 'On' : state === 'off' ? 'Off' : state, status: 'idle' as const };

  // On and off are the two that are left when the state of a contact is asked for.
  const states = shape === 'button' ? statesOf(domain, entity?.state, saved) : ['on', 'off'];
  return (
    <FieldSet label={label}>
      <div className="words">
        {states.map((state) => {
          const usual = usualOf(state);
          const said = saidIn(shape, saved, state);
          const set = (change: Said) =>
            onChange(withSaid(shape, saved, state, { ...said, ...change }, usual));
          return (
            <div key={state} className="words__state" role="group" aria-label={usual.text}>
              <TextField
                label={`Instead of ${usual.text}`}
                value={said.text}
                empty={usual.text}
                onChange={(text) => set({ text })}
              />
              {shape !== 'plain' && (
                <SelectField
                  label={`What ${usual.text} means`}
                  value={said.status}
                  options={MEANINGS}
                  empty="As usual"
                  onChange={(status) => set({ status: status as Said['status'] })}
                />
              )}
              {shape === 'button' && (
                <TextField
                  label={`On the button at ${usual.text}`}
                  value={said.button}
                  empty="On the button"
                  onChange={(button) => set({ button })}
                />
              )}
            </div>
          );
        })}
      </div>
    </FieldSet>
  );
};
