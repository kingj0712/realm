import { useState, type FC, type ReactNode } from 'react';
import { BaseTile, type TileStatus } from './BaseTile';
import { MissingTile } from './MissingTile';
import { useEntityDisplay } from '../../hass';
import { EntityDetailModal } from '../EntityDetailModal';

interface AlarmTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // Which state means "alarm active." Default 'on' covers smoke/water/etc.
  alarmWhen?: 'on' | 'off';
}

export const AlarmTile: FC<AlarmTileProps> = ({ entityId, label, icon, alarmWhen = 'on' }) => {
  const display = useEntityDisplay(entityId);
  const [open, setOpen] = useState(false);
  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;

  // Notes to self: this check has to stay ahead of the alarmWhen comparison.
  // Without it an unavailable smoke detector is "not on", so it rendered as a
  // green CLEAR. Now it is an Offline pane, and a warning for safety sensors.
  if (display.missing) return <MissingTile label={friendly} icon={icon} state={display.missing} />;
  const entity = display.entity;

  const isAlarm = entity.state === alarmWhen;
  const status: TileStatus = isAlarm ? 'alarm' : 'ok';
  const pill = isAlarm ? 'ACTIVE' : 'CLEAR';

  return (
    <>
      <BaseTile label={friendly} status={status} icon={icon} pill={pill} onClick={() => setOpen(true)}>
        <div className={`alarm-tile__state alarm-tile__state--${status}`}>
          {isAlarm && <span className="alarm-tile__pulse" aria-hidden />}
          {isAlarm ? 'ALARM' : 'CLEAR'}
        </div>
      </BaseTile>
      {open && (
        <EntityDetailModal entityId={entityId} title={friendly} pill={pill} onClose={() => setOpen(false)} />
      )}
    </>
  );
};
