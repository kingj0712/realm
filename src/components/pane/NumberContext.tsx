import type { FC } from 'react';
import { formatDelta } from '../../format/value';
import { useHassEnv, useHistorySummary } from '../../hass';
import type { HassEntity } from '../../types';
import { chooseContext } from './context';
import { ContextLine } from './ContextLine';
import { changeOf, dayRangeLine } from './dayStats';
import { RangeStrip } from './RangeStrip';
import { attrText, type Reading } from './reading';
import { bandOf, type Thresholds } from './thresholds';

interface NumberContextProps {
  entity: HassEntity;
  reading: Reading;
  thresholds?: Thresholds;
  // The instrument's own range. Left out, a percentage is 0 to 100 and
  // everything else has none.
  min?: number;
  max?: number;
  // The pane lists the day's high and low itself (useListsFigures), so the line
  // compares with yesterday instead of saying them twice.
  figures?: boolean;
}

// The line under any single number: a range strip when the pane has limits, the
// high and low of the last 24 hours when it does not, the change since yesterday
// for a counter, and nothing when there is too little history to say any of it.
// Always the last 24 hours, never "today": that is what the trend beside it
// draws, and two windows on one pane print two different lows.
// The slot keeps its height either way, so the pane does not jump when a live
// entity's history arrives.
export const NumberContext: FC<NumberContextProps> = ({
  entity,
  reading,
  thresholds,
  min,
  max,
  figures = false,
}) => {
  const { locale } = useHassEnv();
  // The strip only needs the current value. Asking for a day here would
  // widen the recorder request of a short Plot with limits.
  const hasBand = bandOf(thresholds) != null;
  const day = useHistorySummary(hasBand ? '' : entity.entity_id);
  const kind = chooseContext({
    numeric: true,
    hasBand,
    deviceClass: attrText(entity, 'device_class'),
    stateClass: attrText(entity, 'state_class'),
    day,
    figures,
    decimals: reading.decimals,
  });
  const percent = reading.unit === '%';

  if (kind === 'strip' && thresholds) {
    return (
      <RangeStrip
        value={reading.value}
        thresholds={thresholds}
        min={min ?? (percent ? 0 : undefined)}
        max={max ?? (percent ? 100 : undefined)}
        format={reading.formatLimit}
      />
    );
  }
  if (kind === 'range') return <ContextLine>{dayRangeLine(day, reading)}</ContextLine>;
  if (kind === 'change' && day) {
    const delta = formatDelta(changeOf(day, reading), reading.decimals, locale);
    // A meter counted that much, whatever it stood at then.
    const line = `${delta} ${reading.meter ? 'in' : 'vs'} 24 h`;
    // It went up and down and came back: not the same as "no change".
    return <ContextLine>{/[1-9]/.test(delta) ? line : 'Same as 24 h ago'}</ContextLine>;
  }
  return kind === 'steady' ? <ContextLine>No change in 24 h</ContextLine> : null;
};
