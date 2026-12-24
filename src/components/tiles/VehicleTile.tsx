import { useState, type FC, type MouseEvent, type ReactNode } from 'react';
import { BaseTile, type TileStatus } from './BaseTile';
import { TileModal } from './TileModal';
import { ConfirmModal } from '../ConfirmModal';
import { useEntity, useHass } from '../../hass';
import {
  isClimateOn,
  lockDisplay,
  resolveStartCall,
  type LockDisplay,
  type StartService,
} from './vehicleStart';

interface VehicleTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // Optional related entities. Wire these to actually control the vehicle.
  lockEntityId?: string;
  climateEntityId?: string;
  // What Start presses: a button, input_button, script or switch entity.
  startEntityId?: string;
  // Optional override for integrations with their own start service. It is
  // sent to startEntityId when that is set, otherwise to the vehicle entity.
  startService?: StartService;
}

export const VehicleTile: FC<VehicleTileProps> = ({
  entityId,
  label,
  icon,
  lockEntityId,
  climateEntityId,
  startEntityId,
  startService,
}) => {
  const entity = useEntity(entityId);
  const lock = useEntity(lockEntityId ?? '');
  const climate = useEntity(climateEntityId ?? '');
  const store = useHass();
  const [open, setOpen] = useState(false);
  const [pendingStart, setPendingStart] = useState(false);
  const friendly = label ?? (entity?.attributes.friendly_name as string | undefined) ?? entityId;
  if (!entity)
    return (
      <BaseTile label={friendly} status="stale" icon={icon} pill="unavail">
        <div>n/a</div>
      </BaseTile>
    );

  const stateLabel = entity.state.toUpperCase();
  const battery = entity.attributes.battery_level as number | undefined;
  const range = entity.attributes.range_miles as number | undefined;
  const charging = entity.attributes.charging as boolean | undefined;
  // The lock and climate entities come first: they are what a command
  // changes. The sensor's own locked / climate_on attributes are only a
  // fallback for setups without those entities. Reading the attributes first
  // meant the highlight never moved after a tap.
  // lockShown is 'locked', 'unlocked' or null. null (locking, jammed,
  // unavailable, nothing known) highlights neither button.
  const lockShown = lockDisplay(lock?.state, entity.attributes.locked);
  const climateOn = climate
    ? isClimateOn(climate.state)
    : ((entity.attributes.climate_on as boolean | undefined) ?? false);
  // null when no start target is configured. The button is disabled then.
  const startCall = resolveStartCall(entityId, startEntityId, startService);
  const status: TileStatus = charging ? 'info' : entity.state === 'driving' ? 'warn' : 'idle';
  const batteryStatus: TileStatus =
    battery != null ? (battery < 15 ? 'alarm' : battery < 30 ? 'warn' : 'ok') : 'idle';

  const callLock = (lockState: boolean) => (e: MouseEvent) => {
    e.stopPropagation();
    if (lockEntityId) {
      store.callService('lock', lockState ? 'lock' : 'unlock', undefined, { entity_id: lockEntityId });
    }
  };
  const remoteStart = (e: MouseEvent) => {
    e.stopPropagation();
    if (startCall) setPendingStart(true);
  };
  const confirmStart = () => {
    setPendingStart(false);
    if (!startCall) return;
    store.callService(startCall.domain, startCall.service, undefined, { entity_id: startCall.target });
  };
  const toggleClimate = (e: MouseEvent) => {
    e.stopPropagation();
    if (climateEntityId) {
      store.callService('climate', climateOn ? 'turn_off' : 'turn_on', undefined, {
        entity_id: climateEntityId,
      });
    }
  };

  return (
    <>
      <BaseTile
        label={friendly}
        status={status}
        icon={icon}
        pill={charging ? 'CHARGING' : stateLabel}
        onClick={() => setOpen(true)}
      >
        <div className="vehicle-tile">
          {battery != null && (
            <div className="vehicle-tile__battery">
              <div className="vehicle-tile__bat-bar">
                <div
                  className={`vehicle-tile__bat-fill vehicle-tile__bat-fill--${batteryStatus}`}
                  style={{ width: `${battery}%` }}
                />
              </div>
              <span className={`vehicle-tile__bat-pct vehicle-tile__bat-pct--${batteryStatus}`}>
                {battery}%
              </span>
              {range != null && <span className="vehicle-tile__range">{range} MI</span>}
            </div>
          )}
          <div className="vehicle-tile__controls">
            <button
              type="button"
              className={`vehicle-tile__btn${lockShown === 'locked' ? ' vehicle-tile__btn--active' : ''}`}
              onClick={callLock(true)}
              title="Lock"
            >
              🔒
            </button>
            <button
              type="button"
              className={`vehicle-tile__btn${lockShown === 'unlocked' ? ' vehicle-tile__btn--active' : ''}`}
              onClick={callLock(false)}
              title="Unlock"
            >
              🔓
            </button>
            <button
              type="button"
              className="vehicle-tile__btn"
              onClick={remoteStart}
              disabled={!startCall}
              title={startCall ? 'Remote start' : 'Set a remote start entity in edit mode'}
            >
              START
            </button>
            <button
              type="button"
              className={`vehicle-tile__btn${climateOn ? ' vehicle-tile__btn--active' : ''}`}
              onClick={toggleClimate}
              title="Climate"
            >
              CLIM
            </button>
          </div>
        </div>
      </BaseTile>
      {pendingStart && (
        <ConfirmModal
          title="Remote start"
          message={`Start ${friendly} engine remotely?`}
          confirmText="START"
          tone="caution"
          onCancel={() => setPendingStart(false)}
          onConfirm={confirmStart}
        />
      )}
      {open && (
        <VehicleModal
          entity={entity}
          title={friendly}
          pill={charging ? 'CHARGING' : stateLabel}
          battery={battery}
          range={range}
          lockShown={lockShown}
          climateOn={climateOn}
          charging={charging ?? false}
          canStart={startCall != null}
          onLock={callLock(true)}
          onUnlock={callLock(false)}
          onStart={remoteStart}
          onToggleClimate={toggleClimate}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
};

interface VehicleModalProps {
  entity: { state: string; attributes: Record<string, unknown> };
  title: string;
  pill?: string;
  battery?: number;
  range?: number;
  lockShown: LockDisplay;
  climateOn: boolean;
  charging: boolean;
  canStart: boolean;
  onLock: (e: MouseEvent) => void;
  onUnlock: (e: MouseEvent) => void;
  onStart: (e: MouseEvent) => void;
  onToggleClimate: (e: MouseEvent) => void;
  onClose: () => void;
}

const VehicleModal: FC<VehicleModalProps> = ({
  entity,
  title,
  pill,
  battery,
  range,
  lockShown,
  climateOn,
  charging,
  canStart,
  onLock,
  onUnlock,
  onStart,
  onToggleClimate,
  onClose,
}) => {
  const odometer = entity.attributes.odometer as number | undefined;
  const fuel = entity.attributes.fuel_level as number | undefined;
  const tirePressure = entity.attributes.tire_pressure as number | undefined;
  const batteryStatus = battery != null ? (battery < 15 ? 'alarm' : battery < 30 ? 'warn' : 'ok') : 'idle';

  return (
    <TileModal title={title} pill={pill} onClose={onClose} size="lg">
      <div className="vehicle-modal">
        <div className="vehicle-modal__readings">
          {battery != null && (
            <div className="vehicle-modal__reading">
              <div className="vehicle-modal__reading-label">BATTERY</div>
              <div className="vehicle-modal__battery">
                <div className="vehicle-modal__battery-bar">
                  <div
                    className={`vehicle-modal__battery-fill vehicle-modal__battery-fill--${batteryStatus}`}
                    style={{ width: `${battery}%` }}
                  />
                </div>
                <span className={`vehicle-modal__battery-pct vehicle-modal__battery-pct--${batteryStatus}`}>
                  {battery}%
                </span>
              </div>
              {charging && <div className="vehicle-modal__reading-note">Charging</div>}
            </div>
          )}
          {range != null && (
            <div className="vehicle-modal__reading">
              <div className="vehicle-modal__reading-label">RANGE</div>
              <div className="vehicle-modal__reading-value">
                {range} <span className="vehicle-modal__reading-unit">MI</span>
              </div>
            </div>
          )}
          {fuel != null && (
            <div className="vehicle-modal__reading">
              <div className="vehicle-modal__reading-label">FUEL</div>
              <div className="vehicle-modal__reading-value">
                {fuel}
                <span className="vehicle-modal__reading-unit unit--tight">%</span>
              </div>
            </div>
          )}
          {odometer != null && (
            <div className="vehicle-modal__reading">
              <div className="vehicle-modal__reading-label">ODOMETER</div>
              <div className="vehicle-modal__reading-value">
                {odometer.toLocaleString()} <span className="vehicle-modal__reading-unit">MI</span>
              </div>
            </div>
          )}
          {tirePressure != null && (
            <div className="vehicle-modal__reading">
              <div className="vehicle-modal__reading-label">TIRE PSI</div>
              <div className="vehicle-modal__reading-value">{tirePressure}</div>
            </div>
          )}
        </div>

        <div className="vehicle-modal__controls">
          <div className="vehicle-modal__controls-label">CONTROLS</div>
          <div className="vehicle-modal__controls-row">
            <button
              type="button"
              className={`vehicle-modal__btn${lockShown === 'locked' ? ' vehicle-modal__btn--active' : ''}`}
              onClick={onLock}
            >
              LOCK
            </button>
            <button
              type="button"
              className={`vehicle-modal__btn${lockShown === 'unlocked' ? ' vehicle-modal__btn--active' : ''}`}
              onClick={onUnlock}
            >
              UNLOCK
            </button>
            <button
              type="button"
              className="vehicle-modal__btn vehicle-modal__btn--accent"
              onClick={onStart}
              disabled={!canStart}
              title={canStart ? undefined : 'Set a remote start entity in edit mode'}
            >
              REMOTE START
            </button>
            <button
              type="button"
              className={`vehicle-modal__btn${climateOn ? ' vehicle-modal__btn--active' : ''}`}
              onClick={onToggleClimate}
            >
              CLIMATE {climateOn ? 'OFF' : 'ON'}
            </button>
          </div>
        </div>
      </div>
    </TileModal>
  );
};
