import { useState, type FC, type ReactNode } from 'react';
import { BaseTile, type TileStatus } from './BaseTile';
import { MissingTile } from './MissingTile';
import { useEntityDisplay, useHassEnv } from '../../hass';
import { EntityDetailModal } from '../EntityDetailModal';
import { stateText } from '../../format/stateText';
import { decimalsFor, formatNumber, joinUnitText, parseNumber, unitClass } from '../../format/value';

interface Threshold {
  warn?: { lt?: number; gt?: number };
  alarm?: { lt?: number; gt?: number };
}

interface ValueTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // Decimals set on this pane. Wins over everything. Leave it unset and the
  // shared resolver decides (HA's display precision, then the unit, then the
  // size of the reading), see format/value.ts.
  precision?: number;
  thresholds?: Threshold;
}

function evaluateStatus(value: number, t?: Threshold): TileStatus {
  if (!t) return 'ok';
  if (t.alarm) {
    if (t.alarm.lt != null && value < t.alarm.lt) return 'alarm';
    if (t.alarm.gt != null && value > t.alarm.gt) return 'alarm';
  }
  if (t.warn) {
    if (t.warn.lt != null && value < t.warn.lt) return 'warn';
    if (t.warn.gt != null && value > t.warn.gt) return 'warn';
  }
  return 'ok';
}

export const ValueTile: FC<ValueTileProps> = ({ entityId, label, icon, precision, thresholds }) => {
  const display = useEntityDisplay(entityId);
  const env = useHassEnv();
  const [open, setOpen] = useState(false);
  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;

  if (display.missing) return <MissingTile label={friendly} icon={icon} state={display.missing} />;
  const entity = display.entity;

  const unit = (entity.attributes.unit_of_measurement as string | undefined) ?? '';
  const raw = parseNumber(entity.state);
  // A number is formatted here. A state that is a word (an enum sensor) gets
  // the same humanized wording as every other pane.
  const text =
    raw != null
      ? formatNumber(
          raw,
          precision ?? decimalsFor(entity, { displayPrecision: env.entities?.[entityId]?.display_precision }),
          env.locale,
        )
      : stateText(entity, { formatEntityState: env.formatEntityState, language: env.locale?.language }).text;
  const status: TileStatus = raw != null ? evaluateStatus(raw, thresholds) : 'idle';

  return (
    <>
      <BaseTile label={friendly} status={status} icon={icon} onClick={() => setOpen(true)}>
        <div className="value-tile__row">
          <span className="value-tile__num">{text}</span>
          {unit && <span className={unitClass('value-tile__unit', unit)}>{unit}</span>}
        </div>
      </BaseTile>
      {open && (
        <EntityDetailModal
          entityId={entityId}
          title={friendly}
          pill={joinUnitText(text, unit)}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
};
