import { useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { useEntity } from '../../hass';
import { EntityDetailModal } from '../EntityDetailModal';
import { heatmapLevel, heatmapRange, heatmapSeries } from './heatmapScale';

// Legend numbers: whole values as they are, anything else to one decimal.
function fmtLegend(v: number): string {
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

interface HeatmapTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  cols?: number;
  // Attribute name on the entity holding the array (default: 'history_28d').
  historyAttribute?: string;
}

export const HeatmapTile: FC<HeatmapTileProps> = ({
  entityId,
  label,
  icon,
  cols = 7,
  historyAttribute = 'history_28d',
}) => {
  const entity = useEntity(entityId);
  const [open, setOpen] = useState(false);
  const friendly = label ?? (entity?.attributes.friendly_name as string | undefined) ?? entityId;
  if (!entity)
    return (
      <BaseTile label={friendly} status="stale" icon={icon} pill="unavail">
        <div>n/a</div>
      </BaseTile>
    );

  // Not a cast: the attribute can be anything, so it is checked (see
  // heatmapSeries). A non-array reads as an empty series, "no data" below.
  const series = heatmapSeries(entity.attributes[historyAttribute]);
  const unit = (entity.attributes.unit_of_measurement as string | undefined) ?? '';
  // Color runs from the data's own min to its max (see heatmapScale.ts).
  const range = heatmapRange(series);
  if (!range)
    return (
      <BaseTile label={friendly} icon={icon} pill="empty">
        <div>no data</div>
      </BaseTile>
    );

  const pill = `${series.length}D`;

  return (
    <>
      <BaseTile label={friendly} icon={icon} pill={pill} onClick={() => setOpen(true)}>
        <div className="heatmap-tile">
          <div className="heatmap-tile__grid" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
            {series.map((v, i) => {
              // A gap in the data stays an empty cell. It must not borrow a
              // color, which would read as a measured low.
              if (typeof v !== 'number' || !Number.isFinite(v)) {
                return (
                  <span key={i} className="heatmap-tile__cell heatmap-tile__cell--empty" title="no data" />
                );
              }
              // Same 0.15 to 1 ramp as .heatmap-tile__legend-bar, so the ends
              // of the legend are the min and max cells.
              const opacity = (0.15 + heatmapLevel(v, range) * 0.85).toFixed(2);
              return (
                <span
                  key={i}
                  className="heatmap-tile__cell"
                  style={{ background: `rgba(34, 211, 238, ${opacity})` }}
                  title={unit ? `${v} ${unit}` : String(v)}
                />
              );
            })}
          </div>
          {/* Low end, ramp, high end with the unit: reads as "22 to 45 kWh". */}
          <div className="heatmap-tile__legend">
            <span className="heatmap-tile__legend-value">{fmtLegend(range.min)}</span>
            <div className="heatmap-tile__legend-bar" />
            <span className="heatmap-tile__legend-value">
              {fmtLegend(range.max)}
              {unit && <span className="heatmap-tile__legend-unit"> {unit}</span>}
            </span>
          </div>
        </div>
      </BaseTile>
      {open && (
        <EntityDetailModal entityId={entityId} title={friendly} pill={pill} onClose={() => setOpen(false)} />
      )}
    </>
  );
};
