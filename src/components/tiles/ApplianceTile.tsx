import { useState, type FC, type ReactNode } from 'react';
import { BaseTile, type TileStatus } from './BaseTile';
import { useEntity } from '../../hass';
import { EntityDetailModal } from '../EntityDetailModal';
import { isZeroDuration } from '../../format/time';

interface ApplianceTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // Attributes to display as info rows. Defaults pick common Samsung/SmartThings shapes.
  showCycle?: boolean;
  showTimeRemaining?: boolean;
  showPower?: boolean;
  showTemps?: boolean;
  showDoor?: boolean;
}

export const ApplianceTile: FC<ApplianceTileProps> = ({
  entityId,
  label,
  icon,
  showCycle = true,
  showTimeRemaining = true,
  showPower = true,
  showTemps = true,
  showDoor = true,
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

  const state = entity.state;
  const isActive =
    state === 'running' ||
    state === 'cooking' ||
    state === 'preheating' ||
    state === 'cooling' ||
    state === 'on';
  const status: TileStatus = state === 'fault' || state === 'error' ? 'alarm' : isActive ? 'info' : 'idle';

  const cycle = entity.attributes.cycle as string | undefined;
  // Some integrations report this as a number, so normalize to text once.
  const rawRemaining = entity.attributes.time_remaining as string | number | undefined;
  const timeRemaining = rawRemaining != null ? String(rawRemaining) : undefined;
  const power = entity.attributes.power_w as number | undefined;
  const currentTemp = entity.attributes.current_temp as number | undefined;
  const targetTemp = entity.attributes.target_temp as number | undefined;
  const fridgeTemp = entity.attributes.fridge_temp as number | undefined;
  const freezerTemp = entity.attributes.freezer_temp as number | undefined;
  const doorOpen = entity.attributes.door_open as boolean | undefined;
  const unit = (entity.attributes.unit as string | undefined) ?? '°F';

  return (
    <>
      <BaseTile
        label={friendly}
        status={status}
        icon={icon}
        pill={state.toUpperCase()}
        onClick={() => setOpen(true)}
      >
        <div className="appliance-tile">
          {showCycle && cycle && (
            <div className="appliance-tile__row">
              <span className="appliance-tile__row-label">CYCLE</span>
              <span className="appliance-tile__row-val appliance-tile__row-val--word">{cycle}</span>
            </div>
          )}
          {/* Hide the row when nothing is left. Compare the parsed duration,
              not the text: idle devices say '0:00' as often as '00:00'. */}
          {showTimeRemaining && timeRemaining && !isZeroDuration(timeRemaining) && (
            <div className="appliance-tile__row">
              <span className="appliance-tile__row-label">REMAINING</span>
              <span className="appliance-tile__row-val">{timeRemaining}</span>
            </div>
          )}
          {showTemps && currentTemp != null && (
            <div className="appliance-tile__row">
              <span className="appliance-tile__row-label">TEMP</span>
              <span className="appliance-tile__row-val">
                {currentTemp}
                {unit}
                {targetTemp != null && ` → ${targetTemp}${unit}`}
              </span>
            </div>
          )}
          {showTemps && (fridgeTemp != null || freezerTemp != null) && (
            <div className="appliance-tile__row appliance-tile__row--temps">
              {fridgeTemp != null && (
                <span>
                  <span className="appliance-tile__row-label">FRIDGE</span>{' '}
                  <span className="appliance-tile__row-val">
                    {fridgeTemp}
                    {unit}
                  </span>
                </span>
              )}
              {freezerTemp != null && (
                <span>
                  <span className="appliance-tile__row-label">FREEZER</span>{' '}
                  <span className="appliance-tile__row-val">
                    {freezerTemp}
                    {unit}
                  </span>
                </span>
              )}
            </div>
          )}
          {showDoor && doorOpen != null && (
            <div className="appliance-tile__row">
              <span className="appliance-tile__row-label">DOOR</span>
              <span
                className={`appliance-tile__row-val appliance-tile__row-val--state${doorOpen ? ' appliance-tile__row-val--warn' : ''}`}
              >
                {doorOpen ? 'OPEN' : 'CLOSED'}
              </span>
            </div>
          )}
          {showPower && power != null && (
            <div className="appliance-tile__row">
              <span className="appliance-tile__row-label">POWER</span>
              <span className="appliance-tile__row-val">{power} W</span>
            </div>
          )}
        </div>
      </BaseTile>
      {open && (
        <EntityDetailModal
          entityId={entityId}
          title={friendly}
          pill={state.toUpperCase()}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
};
