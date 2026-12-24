import type { FC } from 'react';
import { Icon } from '../Icon';

interface ButtonProps {
  // The verb, natural case: Open, Stop, Run test. Never the state, and never
  // Operate or Toggle: a button says what the press will do.
  label: string;
  onPress: () => void;
  // At most one primary per view. It is for the thing the pane exists to do,
  // and most panes have none.
  kind?: 'plain' | 'primary';
  // An mdi path in front of the label, never instead of it.
  icon?: string;
  // Its command is out and the device has not reported yet.
  pending?: boolean;
  disabled?: boolean;
  // More than the verb, for a screen reader: "Open Garage door".
  name?: string;
}

// Something you press (spec 7.6). Goes in BaseTile's `footer`; two or three in
// one row share the width.
export const Button: FC<ButtonProps> = ({
  label,
  onPress,
  kind = 'plain',
  icon,
  pending = false,
  disabled = false,
  name,
}) => (
  <button
    type="button"
    className={`btn btn--${kind}${pending ? ' is-pending' : ''}`}
    aria-label={name}
    disabled={disabled}
    onClick={(e) => {
      e.stopPropagation();
      onPress();
    }}
  >
    {icon && <Icon path={icon} size={16} />}
    <span className="btn__label">{label}</span>
  </button>
);
