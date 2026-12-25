import type { FC } from 'react';
import { Icon } from '../Icon';
import { ignoreHeldKey } from './heldKey';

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
  // It has just been pressed and the device has not answered: the verb goes to the
  // operator's color, from the first frame (isAsked).
  asked?: boolean;
  // Its command has been out for a second.
  pending?: boolean;
  // What it started is still going on (a speed test): a line runs along its
  // bottom edge and it takes no press.
  busy?: boolean;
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
  asked = false,
  pending = false,
  busy = false,
  disabled = false,
  name,
}) => (
  <button
    type="button"
    className={`btn btn--${kind}${asked || pending ? ' is-asked' : ''}${pending ? ' is-pending' : ''}${busy ? ' is-busy' : ''}`}
    aria-label={name}
    aria-busy={busy || undefined}
    disabled={disabled || busy}
    onKeyDown={ignoreHeldKey}
    onClick={(e) => {
      e.stopPropagation();
      onPress();
    }}
  >
    {icon && <Icon path={icon} size={16} />}
    <span className="btn__label">{label}</span>
  </button>
);
