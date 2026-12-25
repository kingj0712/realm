import { useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { DayBars } from './DayBars';
import { DayFigures } from './dayFigures';
import { DayWindow } from './DayWindow';
import { useDayPane, whoseText } from './dayPane';
import {
  ContextLine,
  WELL_MIN,
  evaluateThresholds,
  useMicroFits,
  usePaneSize,
  useRoomFor,
  type Thresholds,
} from '../pane';

interface HistoryBarsTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // How many days.
  bars?: number;
  precision?: number;
  // An attribute with one number per day, today last. Without it the days come
  // from the recorder.
  attributeKey?: string;
  // Of a day.
  thresholds?: Thresholds;
}

// What each day came to, and today so far, which is the solid bar at the right.
export const HistoryBarsTile: FC<HistoryBarsTileProps> = ({
  entityId,
  label,
  icon,
  bars = 14,
  precision,
  attributeKey,
  thresholds,
}) => {
  const { cls, w } = usePaneSize();
  const [open, setOpen] = useState(false);
  const count = Math.max(1, Math.round(bars));
  const pane = useDayPane({ entityId, label, count, attribute: attributeKey || undefined, precision });
  const { days, sum, formats, unit, adds, line, phase, value, isToday } = pane;
  const roomBeside = useMicroFits(pane.text, unit, line);
  const roomForAxis = useRoomFor(WELL_MIN);
  if (pane.missing) return <MissingTile label={pane.name} icon={icon} state={pane.missing} />;

  const chart = { days, formats, unit, adds, thresholds };
  const drawn = sum != null && sum.count > 1;
  const under = cls === 'S' && drawn && !roomBeside;
  // The limits are those of a day, and not of what a meter has counted since it was new.
  const isChecked = value != null && (isToday || !adds);

  return (
    <>
      <BaseTile
        entityId={entityId}
        label={pane.name}
        icon={icon}
        status={isChecked ? evaluateThresholds(value, thresholds) : 'idle'}
        meta={whoseText(pane) || undefined}
        onClick={() => setOpen(true)}
        primary={pane.hero}
        context={
          under ? (
            <div className="spark-under">
              <DayBars {...chart} days={w === 'narrow' ? days.slice(-14) : days} plain />
            </div>
          ) : line ? (
            <ContextLine>{line}</ContextLine>
          ) : undefined
        }
        micro={
          roomBeside && drawn ? (
            <div className="spark-beside">
              <DayBars {...chart} plain />
            </div>
          ) : undefined
        }
        flex={
          drawn ? (
            <DayBars {...chart} average={sum.average} plain={!roomForAxis} />
          ) : // The place of the bars, or a long number beside them gets smaller when they come.
          phase === 'waiting' ? (
            <div className="day-bars chart-first" />
          ) : undefined
        }
        attrs={pane.figures.length > 0 ? <DayFigures items={pane.figures} hero={pane} /> : undefined}
      />
      {open && (
        <DayWindow
          pane={pane}
          view="bars"
          count={count}
          thresholds={thresholds}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
};
