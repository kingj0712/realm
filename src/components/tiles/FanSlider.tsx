import type { FC } from 'react';
import type { HassEntity } from '../../types';
import { Slider, askedNumber, isPending, type Command } from '../pane';
import { SPEED, fanSpeedCommand, fanSpeedOf, percentOfSpeed, speedOfPercent, speedsOf } from './fan';

interface FanSliderProps {
  label: string;
  // Printed in front of it (Slider).
  name?: string;
  entity: HassEntity;
  command: Command;
  // The speed under the finger in percent, null when it is let go.
  onDraft?: (percent: number | null) => void;
}

// The speed of a fan. It slides over the speeds the fan has and not over percent:
// their percentages are no equal steps (16, 33, 50), and only the exact ones come
// back as the speed that was meant.
export const FanSlider: FC<FanSliderProps> = ({ label, name, entity, command, onDraft }) => {
  const n = speedsOf(entity);
  const asked = askedNumber(command, SPEED);
  return (
    <Slider
      label={label}
      name={name}
      // At the low end while a preset runs it: that is no speed anybody chose.
      value={speedOfPercent(fanSpeedOf(entity) ?? 0, n)}
      requested={asked == null ? undefined : speedOfPercent(asked, n)}
      max={n}
      format={(k) => `${percentOfSpeed(k, n)}%`}
      pending={asked != null && isPending(command, SPEED)}
      onDraft={onDraft && ((k) => onDraft(k == null ? null : percentOfSpeed(k, n)))}
      onCommit={(k) => command.send(fanSpeedCommand(percentOfSpeed(k, n)))}
    />
  );
};
