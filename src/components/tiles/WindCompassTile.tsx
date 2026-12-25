import type { FC, ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { useEntity } from '../../hass';

interface WindCompassTileProps {
  label?: string;
  icon?: ReactNode;
  speedEntityId: string;
  directionEntityId: string;
}

function compassPoint(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}

export const WindCompassTile: FC<WindCompassTileProps> = ({
  label = 'WIND',
  icon,
  speedEntityId,
  directionEntityId,
}) => {
  const speed = useEntity(speedEntityId);
  const dir = useEntity(directionEntityId);
  const speedVal = speed ? parseFloat(speed.state) : NaN;
  // No direction entity, or one that is unavailable, is "no bearing". It used
  // to default to 0, which drew a confident arrow pointing north.
  const dirVal = dir ? parseFloat(dir.state) : NaN;
  const hasDir = Number.isFinite(dirVal);
  const speedUnit = (speed?.attributes.unit_of_measurement as string | undefined) ?? 'mph';
  const point = hasDir ? compassPoint(dirVal) : '---';

  return (
    <BaseTile label={label} icon={icon} pill={hasDir ? `${Math.round(dirVal)}°` : '--'}>
      <div className="wind-tile">
        <svg className="wind-tile__svg" viewBox="0 0 100 100" aria-hidden>
          <circle cx="50" cy="50" r="40" className="wind-tile__ring" />
          {['N', 'E', 'S', 'W'].map((d, i) => {
            const a = (i * 90 - 90) * (Math.PI / 180);
            const x = 50 + Math.cos(a) * 44;
            const y = 50 + Math.sin(a) * 44;
            return (
              <text key={d} x={x} y={y + 3} textAnchor="middle" className="wind-tile__cardinal">
                {d}
              </text>
            );
          })}
          {/* Bearing as a marker on the rim, pointing in from where the wind
              comes from. The old center wedge ran underneath the speed
              readout, so the main number was drawn on top of the arrow. The
              marker stays between radius 30 and 38, clear of the text in the
              middle and of the cardinal letters outside the ring. */}
          {hasDir && (
            <g transform={`rotate(${dirVal} 50 50)`}>
              <path d="M 50,20 L 45,12 L 55,12 Z" className="wind-tile__marker" />
            </g>
          )}
          <text x="50" y="53" textAnchor="middle" className="wind-tile__speed">
            {Number.isFinite(speedVal) ? speedVal.toFixed(1) : 'n/a'}
          </text>
          {/* Unit as HA reports it: mph stays mph, m/s stays m/s. */}
          <text x="50" y="62" textAnchor="middle" className="wind-tile__speed-unit">
            {speedUnit}
          </text>
        </svg>
        <div className="wind-tile__point">{point}</div>
      </div>
    </BaseTile>
  );
};
