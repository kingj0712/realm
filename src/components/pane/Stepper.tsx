import type { FC } from 'react';
import { mdiMinus, mdiPlus } from '@mdi/js';
import { Icon } from '../Icon';
import { Digits } from './Digits';
import type { Setpoint } from './setpoint';

interface StepperProps {
  // What it sets: Target, Speed.
  label: string;
  // From useSetpoint().
  setpoint: Setpoint;
  // The number between the buttons, formatted. Leave it out where the pane's
  // hero is that number: then there are only the two buttons.
  text?: string;
  unit?: string;
  pending?: boolean;
  disabled?: boolean;
}

// Down, the number, up (spec 7.6).
export const Stepper: FC<StepperProps> = ({
  label,
  setpoint,
  text,
  unit = '',
  pending = false,
  disabled = false,
}) => {
  const button = (steps: 1 | -1, enabled: boolean) => (
    <button
      type="button"
      className="btn btn--square"
      aria-label={`${steps > 0 ? 'Raise' : 'Lower'} ${label}`}
      disabled={disabled || !enabled}
      onClick={(e) => {
        e.stopPropagation();
        setpoint.nudge(steps);
      }}
    >
      <Icon path={steps > 0 ? mdiPlus : mdiMinus} size={20} />
    </button>
  );
  return (
    <div className={`stepper${pending ? ' is-pending' : ''}`} role="group" aria-label={label}>
      {button(-1, setpoint.canLower)}
      {text != null && (
        <span className={`stepper__value${setpoint.asked ? ' is-asked' : ''}`} aria-live="polite">
          <Digits>{text}</Digits>
          {unit && <span className={unit === '%' ? 'unit unit--tight' : 'unit'}>{unit}</span>}
        </span>
      )}
      {button(1, setpoint.canRaise)}
    </div>
  );
};
