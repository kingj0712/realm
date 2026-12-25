import { useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { DayBars } from './DayBars';
import { DayFigures } from './dayFigures';
import { DayWindow } from './DayWindow';
import { HeatGrid } from './HeatGrid';
import { useDayPane, useFitsInHeader, whoseText } from './dayPane';
import { heatmapRange } from './heatmapScale';
import { ContextLine, WELL_MIN, useMicroFits, usePaneSize, usePaneValue, useRoomFor } from '../pane';
import { roomUnderLead } from '../pane/fit';

interface HeatmapTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // Days in a row. Seven puts every weekday in its own column.
  cols?: number;
  // Attribute name on the entity holding the array (default: 'history_28d'). An
  // entity without it is read from the recorder.
  historyAttribute?: string;
}

const DAYS = 28;
// Fewer days than this are no calendar, and three cells at the right edge no picture. They
// are bars, wide ones with their numbers.
const WEEK = 7;

// Four weeks as a calendar: a row per week, today in the bottom right corner. The cells of
// a big pane have their numbers. In a small one the header says from where to where the
// colors run.
export const HeatmapTile: FC<HeatmapTileProps> = ({
  entityId,
  label,
  icon,
  cols = 7,
  historyAttribute = 'history_28d',
}) => {
  const { cls } = usePaneSize();
  const [open, setOpen] = useState(false);
  const pane = useDayPane({ entityId, label, count: DAYS, attribute: historyAttribute });
  const { days, sum, formats, unit, adds, line, phase } = pane;
  const perRow = Math.max(1, Math.round(cols));
  const isMap = days.length >= WEEK;
  const roomBeside = useMicroFits(pane.text, unit, line);
  const roomForNames = useRoomFor(WELL_MIN);
  // Whole weeks only. The oldest go first.
  const rows = usePaneValue((box) => {
    const room = cls === 'M' ? roomUnderLead(box) : cls === 'L' ? box.h - 48 : roomUnderLead(box) - 56;
    return Math.max(1, Math.floor((room - 16) / 11));
  });
  const range = isMap ? heatmapRange(days, formats.mark) : null;
  const [low, high] = range ? [range.min, range.max].map((v) => formats.mark(v) || '0') : ['', ''];
  const span = range == null || range.min === range.max ? null : `${low} to ${high} in ${days.length} d`;
  // Without a number in the cells the header says where the colors run from and to.
  const hasRoom = useFitsInHeader(pane.name, icon != null, span ?? '');
  if (pane.missing) return <MissingTile label={pane.name} icon={icon} state={pane.missing} />;

  const drawn = sum != null && sum.count > 1;
  const under = cls === 'S' && drawn && !roomBeside;
  // That the number is that of today, the line under it says as well ("Usually 9 by now").
  const isSaid = !adds || (line !== '' && !under);
  const isScale = span != null && hasRoom && isSaid && (cls === 'S' || cls === 'M');
  const meta = isScale ? span : whoseText(pane) || (isMap ? `${days.length} d` : '');
  const bars = { days, formats, unit, adds };
  const map = { days, range, formats, unit };
  const small = isMap ? <HeatGrid {...map} cols={14} /> : <DayBars {...bars} plain />;
  const big = !isMap ? (
    <DayBars {...bars} average={sum?.average} plain={!roomForNames} />
  ) : cls === 'W' ? (
    // 64px is one row and its days, not four rows of slivers.
    <HeatGrid {...map} cols={days.length} names />
  ) : roomForNames ? (
    <HeatGrid {...map} days={days.slice(-rows * perRow)} cols={perRow} names weeks />
  ) : (
    small
  );

  return (
    <>
      <BaseTile
        entityId={entityId}
        label={pane.name}
        icon={icon}
        meta={meta || undefined}
        onClick={() => setOpen(true)}
        primary={pane.hero}
        context={
          under ? (
            <div className="spark-under">{small}</div>
          ) : line ? (
            <ContextLine>{line}</ContextLine>
          ) : undefined
        }
        micro={roomBeside && drawn ? <div className="spark-beside">{small}</div> : undefined}
        flex={
          // The place of the map, or the number beside it gets smaller when it comes.
          drawn ? big : phase === 'waiting' ? <div className="heat-grid chart-first" /> : undefined
        }
        attrs={pane.figures.length > 0 ? <DayFigures items={pane.figures} hero={pane} /> : undefined}
      />
      {open && (
        <DayWindow pane={pane} view={isMap ? 'map' : 'bars'} count={DAYS} onClose={() => setOpen(false)} />
      )}
    </>
  );
};
