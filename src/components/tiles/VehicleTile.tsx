import { useState, type FC, type ReactNode } from 'react';
import { mdiAirConditioner, mdiCarKey, mdiLock, mdiLockOpenVariant } from '@mdi/js';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { CarSide } from './CarSide';
import { useQuestion } from './useQuestion';
import {
  climateCommand,
  isClimateOn,
  lockDisplay,
  readVehicle,
  resolveStartCall,
  type StartService,
} from './vehicleStart';
import { useEntities, useEntity, useEntityDisplay, useHassEnv } from '../../hass';
import { stateText } from '../../format/stateText';
import { formatNumber, joinUnitText, parseNumber } from '../../format/value';
import { EntityDetailModal } from '../EntityDetailModal';
import { paneSizeFor } from '../../layout/paneSize';
import { cellOf } from '../pane/fit';
import {
  Button,
  ContextLine,
  Hero,
  LOCK,
  Meter,
  Row,
  StateWord,
  Stats,
  buttonsWidth,
  canSwitch,
  isAsked,
  isPending,
  lockCommand,
  needsCode,
  useCommand,
  usePaneSize,
  usePaneValue,
  useRoomBeside,
  useRoomInRow,
  useTouchPx,
  type Stat,
} from '../pane';

interface VehicleTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // Optional related entities. Wire these to actually control the vehicle.
  lockEntityId?: string;
  climateEntityId?: string;
  // A car gives every reading a sensor of its own. Without them the attributes of the
  // status entity are read.
  rangeEntityId?: string;
  chargingEntityId?: string;
  odometerEntityId?: string;
  tiresEntityId?: string;
  // What Start presses: a button, input_button, script or switch entity.
  startEntityId?: string;
  // Optional override for integrations with their own start service. It is
  // sent to startEntityId when that is set, otherwise to the vehicle entity.
  startService?: StartService;
}

const LOW = 20;
const CAR_PX = 132;

// A car: how far it will go is the hero, the car itself the picture, and under it
// what can be done from here. Unlocking and starting it ask first.
export const VehicleTile: FC<VehicleTileProps> = ({
  entityId,
  label,
  icon,
  lockEntityId,
  climateEntityId,
  rangeEntityId,
  chargingEntityId,
  odometerEntityId,
  tiresEntityId,
  startEntityId,
  startService,
}) => {
  const display = useEntityDisplay(entityId);
  const lock = useEntity(lockEntityId ?? '');
  const climate = useEntity(climateEntityId ?? '');
  const [range, charging, odometer, tires] = useEntities([
    rangeEntityId ?? '',
    chargingEntityId ?? '',
    odometerEntityId ?? '',
    tiresEntityId ?? '',
  ]);
  // null when no start target is configured. There is no button then.
  const startCall = resolveStartCall(entityId, startEntityId, startService);
  const locking = useCommand(lockEntityId ?? '');
  const cooling = useCommand(climateEntityId ?? '');
  const starting = useCommand(startCall?.target ?? '');
  const env = useHassEnv();
  const { locale } = env;
  const { cls } = usePaneSize();
  // A small pane has no width for the car beside the number, nor for an icon in front
  // of each of three words. There the level is a bar.
  const slim = usePaneValue((box) => box.w < 290);
  // The keys with their icons want 350px, which neither one row nor the left cell of a
  // wide pane has on a small laptop.
  const keysPx = usePaneValue((box) => {
    const { cls: size } = paneSizeFor(box.w, box.h);
    return size === 'XL' ? cellOf(box) : size === 'L' ? 280 : size === 'W' ? box.w - 24 - 216 : box.w - 24;
  });
  const plainKeys = keysPx < 350;
  // Start is not one of three equal keys: it stands apart, or it is in the details.
  const roomForStart = keysPx >= 270;
  // Two rows over the buttons, in the column of an L pane as well.
  const touch = useTouchPx();
  const roomForBoth = usePaneValue((box) => box.h >= 280 || box.h - 48 - 64 - 16 - (16 + touch) >= 40);
  const [open, setOpen] = useState(false);
  const { ask, question } = useQuestion();
  // Beside two keys on a small laptop it was a toy car.
  const roomForSlot = useRoomInRow(
    CAR_PX,
    lockEntityId || climateEntityId || startCall ? buttonsWidth(['Unlock', 'Climate off']) : 0,
  );

  const entity = display.missing ? null : display.entity;
  const car = entity && readVehicle(entity, { range, charging, odometer, tires }, env);
  const opts = { formatEntityState: env.formatEntityState, language: locale?.language };
  // The lock and climate entities come first: they are what a command changes. The
  // sensor's own locked / climate_on attributes are only for setups without those
  // entities. Reading the attributes first meant that nothing moved after a tap.
  const lockShown = lockDisplay(lock?.state, entity?.attributes.locked);
  const lockWord = lock ? stateText(lock, opts).text : lockShown && stateText('lock', lockShown);
  const climateKnown = climate
    ? climate.state !== 'unavailable' && climate.state !== 'unknown'
    : typeof entity?.attributes.climate_on === 'boolean';
  const climateOn = climate ? isClimateOn(climate.state) : entity?.attributes.climate_on === true;

  const level = car?.level ?? null;
  const text = level == null ? '' : formatNumber(level, 0, locale);
  const reach = car?.range == null ? '' : joinUnitText(car.range.text, car.range.unit);
  // The battery sensor itself has a number for a state, and that is the hero.
  const said = entity && parseNumber(entity.state) == null ? stateText(entity, opts).text : '';
  const word = car?.charging ? 'Charging' : said;
  const short = cls === 'S' || cls === 'W';
  const line = short
    ? sentence([reach, lockWord || ''])
    : car?.kind === 'fuel'
      ? reach
        ? `Fuel for ${reach}`
        : 'Fuel'
      : reach && `${reach} range`;
  const roomForCar = useRoomBeside(
    level == null ? { words: [word] } : { value: text, unit: '%' },
    0,
    CAR_PX,
    line,
  );

  const friendly = label ?? (entity?.attributes.friendly_name as string | undefined) ?? entityId;
  if (!entity || !car) return <MissingTile label={friendly} icon={icon} state={display.missing!} />;

  // ---- commands ----
  const busy = [locking, cooling, starting].find((c) => c.phase !== 'idle') ?? locking;
  const locked = lockShown === 'locked';
  // Locking asks only for the code.
  const coded = lock != null && needsCode(lock);
  const lockButton = (on: boolean) => (
    <Button
      key={on ? 'lock' : 'unlock'}
      label={on ? 'Lock' : 'Unlock'}
      name={`${on ? 'Lock' : 'Unlock'} ${friendly}`}
      icon={plainKeys ? undefined : on ? mdiLock : mdiLockOpenVariant}
      asked={isAsked(locking, LOCK, on ? 'lock' : 'unlock')}
      pending={isPending(locking, LOCK, on ? 'lock' : 'unlock')}
      onPress={() => {
        if (on && !coded) return locking.send(lockCommand(true));
        ask({
          verb: on ? 'Lock' : 'Unlock',
          name: friendly,
          askCode: coded,
          onYes: (code) => locking.send(lockCommand(on, code)),
        });
      }}
    />
  );
  const climateButton = climateEntityId && climate && canSwitch(climate, !climateOn) && (
    <Button
      key="climate"
      label={climateOn ? 'Climate off' : 'Climate on'}
      name={`${climateOn ? 'Climate off' : 'Climate on'}, ${friendly}`}
      icon={plainKeys ? undefined : mdiAirConditioner}
      asked={isAsked(cooling, '')}
      pending={isPending(cooling, '')}
      onPress={() => cooling.send(climateCommand(!climateOn))}
    />
  );
  const startButton = startCall && (
    <span key="start" className="vehicle-start">
      <Button
        label="Start"
        name={`Start ${friendly}`}
        icon={plainKeys ? undefined : mdiCarKey}
        asked={isAsked(starting, '')}
        pending={isPending(starting, '')}
        onPress={() =>
          ask({
            verb: 'Start',
            name: friendly,
            message: `Start ${friendly} engine remotely?`,
            onYes: () =>
              starting.send({ domain: startCall.domain, service: startCall.service, says: 'Starting' }),
          })
        }
      />
    </span>
  );
  // Not known (jammed, offline): Lock, which is the one that is safe to be wrong
  // about. The details have both.
  const main = lockEntityId && lock && lockButton(!locked);
  const keys = [main, climateButton, roomForStart ? startButton : null].filter(Boolean);
  const row = keys.length > 0 && <div className="vehicle-keys">{keys}</div>;

  // ---- what is known about it ----
  const low = level != null && level < LOW && !car.charging;
  const picture = (
    <CarSide level={level} low={low} charging={car.charging} driving={entity.state === 'driving'} />
  );
  const states = [
    lockWord && <Row key="doors" name="Doors" word={lockWord} active={lockShown === 'unlocked'} />,
    climateKnown && <Row key="climate" name="Climate" word={climateOn ? 'On' : 'Off'} active={climateOn} />,
  ].filter(Boolean);
  const figures: Stat[] = [];
  if (car.kind === 'battery' && car.fuel != null)
    figures.push({ label: 'Fuel', value: formatNumber(car.fuel, 0, locale), unit: '%' });
  const amounts = { Odometer: car.odometer, Tires: car.tires };
  for (const [name, amount] of Object.entries(amounts))
    if (amount) figures.push({ label: name, value: amount.text, unit: amount.unit });
  const facts = (
    <div className="vehicle-facts">
      {roomForBoth ? states : states[0]}
      {/* At M and L the doors and the climate take the room. A car that has neither has
          it. */}
      {((cls !== 'M' && cls !== 'L') || states.length === 0) && figures.length > 0 && (
        <Stats items={figures} as="rows" />
      )}
    </div>
  );
  const bar = level != null && (
    <Meter
      as="bar"
      label={car.kind === 'fuel' ? 'Fuel' : 'Battery'}
      value={level}
      text={text}
      unit="%"
      thresholds={{ warn: { lt: LOW } }}
    />
  );

  return (
    <>
      <BaseTile
        entityId={entityId}
        label={friendly}
        icon={icon}
        status={low ? 'warn' : car.charging || entity.state === 'driving' ? 'info' : 'idle'}
        word={level == null ? undefined : word || undefined}
        command={busy}
        onClick={() => setOpen(true)}
        primary={
          <>
            {level == null ? (
              <StateWord text={word} words={[word]} active={entity.state === 'driving'} />
            ) : (
              <Hero value={text} unit="%" />
            )}
            {cls === 'M' && !slim && <span className="car-aside">{picture}</span>}
          </>
        }
        context={line ? <ContextLine>{line}</ContextLine> : undefined}
        micro={roomForCar ? picture : undefined}
        flex={
          cls === 'M' ? (
            slim ? (
              <div className="vehicle-slim">
                {bar}
                {states[0] ?? (figures.length > 0 && <Stats items={figures} as="rows" />)}
              </div>
            ) : (
              facts
            )
          ) : (
            (cls !== 'W' || roomForSlot) && <div className="car-slot">{picture}</div>
          )
        }
        flexAtXL="side"
        attrs={cls === 'W' ? undefined : facts}
        footer={cls === 'S' ? undefined : row || undefined}
      />
      {open && (
        <EntityDetailModal
          entityId={entityId}
          title={friendly}
          pill={word}
          command={busy}
          onClose={() => setOpen(false)}
          controls={
            <>
              <Stats
                items={[
                  ...(level == null
                    ? []
                    : [{ label: car.kind === 'fuel' ? 'Fuel' : 'Battery', value: text, unit: '%' }]),
                  ...(car.range == null
                    ? []
                    : [{ label: 'Range', value: car.range.text, unit: car.range.unit }]),
                  ...figures,
                ]}
                as="cells"
              />
              {states}
              <div className="control-row">
                {main && lockButton(true)}
                {main && lockButton(false)}
              </div>
              <div className="control-row">
                {climateButton}
                {startButton}
              </div>
            </>
          }
        />
      )}
      {question}
    </>
  );
};

// "192 mi, locked"
const sentence = (parts: string[]) => {
  const [first, ...rest] = parts.filter(Boolean);
  return [first, ...rest.map((p) => p.charAt(0).toLowerCase() + p.slice(1))].filter(Boolean).join(', ');
};
