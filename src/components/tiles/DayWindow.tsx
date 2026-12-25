import type { FC } from 'react';
import { DayBars } from './DayBars';
import { HeatGrid } from './HeatGrid';
import { HourBars } from './HourBars';
import { EntityHistory } from './EntityHistory';
import { meterOf, usualByNow } from './dailyValues';
import { amountFigures, dayPill, meterFigure, type DayPane } from './dayPane';
import { heatmapRange } from './heatmapScale';
import { useSlotSize } from './useSlotSize';
import { useEntity, useHassEnv, useHistoryHours } from '../../hass';
import { houseZone } from '../../format/zone';
import { parseNumber } from '../../format/value';
import { EntityDetailModal } from '../EntityDetailModal';
import { Stats, type Stat, type Thresholds } from '../pane';
import { Pane } from '../../layout/PaneContext';

interface DayWindowProps {
  pane: DayPane;
  view: 'bars' | 'map';
  // As many days as the pane has.
  count: number;
  thresholds?: Thresholds;
  onClose: () => void;
}

// What stands beside the bars in the well: its insets, and the least place for the number
// of the average.
const CHART_FRAME = 40;
const WINDOW_PX = 740;

// The window of a pane with a figure per day: the same days with all their numbers, then
// today hour by hour beside what is usual, and what the pane has rounded in full.
// Notes to self: it was the last 24 hours of the total, a flat line between 12,600 and
// 13,200 behind a pane with fourteen bars.
export const DayWindow: FC<DayWindowProps> = ({ pane, view, count, thresholds, onClose }) => (
  <EntityDetailModal
    entityId={pane.entityId}
    title={pane.name}
    pill={dayPill(pane)}
    onClose={onClose}
    history={
      pane.sum == null || pane.sum.count < 2 ? undefined : (
        <Pane className="entity-detail__chart" nominalHeight={240}>
          <Days {...{ pane, view, count, thresholds }} />
        </Pane>
      )
    }
  />
);

const Days: FC<Omit<DayWindowProps, 'onClose'>> = ({ pane, view, count, thresholds }) => {
  const { days, formats, unit, adds, sum, listed } = pane;
  const { locale } = useHassEnv();
  const entity = useEntity(pane.entityId);
  const [ref, size] = useSlotSize();
  const meter = entity && !listed ? meterOf(entity) : null;
  const hours = useHistoryHours(meter ? pane.entityId : '', count, meter, houseZone(locale));
  const { exact } = formats;
  const usual = pane.signed ? null : usualByNow(days);
  const today = days[days.length - 1].value;
  const cells: Stat[] = adds
    ? [
        ...(today == null ? [] : [{ label: 'Today', value: exact(today) }]),
        ...(usual == null ? [] : [{ label: 'Usually by now', value: exact(usual) }]),
        ...amountFigures(days, sum!, '', exact),
        ...meterFigure(parseNumber(entity?.state), today, exact),
      ]
    : pane.figures;
  return (
    <div className="day-window">
      <div ref={ref} className="day-window__days">
        {view === 'map' ? (
          <HeatGrid
            {...{ days, formats, unit }}
            range={heatmapRange(days, formats.mark)}
            cols={7}
            names
            weeks
            alone
          />
        ) : (
          <DayBars
            {...{ days, formats, unit, adds, thresholds }}
            average={sum?.average}
            width={(size?.w ?? WINDOW_PX) - CHART_FRAME}
          />
        )}
      </div>
      {cells.length > 0 && <Stats items={cells} as="cells" />}
      {adds ? (
        <HourBars hours={hours} formats={formats} unit={unit} />
      ) : (
        !listed && <EntityHistory entityId={pane.entityId} />
      )}
    </div>
  );
};
