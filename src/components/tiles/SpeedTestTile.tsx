import { useState, type FC, type ReactNode } from 'react';
import { BaseTile, type TileStatus } from './BaseTile';
import { MissingTile } from './MissingTile';
import { factLine, pingText, speedPlots, useThroughput } from './throughput';
import { DAY_MS, useEntity, useEntityDisplay, useHassEnv } from '../../hass';
import type { HassEntity } from '../../types';
import { EntityDetailModal } from '../EntityDetailModal';
import { ageMs, formatAge } from '../../format/time';
import {
  Button,
  ContextLine,
  Stats,
  amountStat,
  buttonsWidth,
  useCommand,
  useMinute,
  usePaneSize,
  useRoomBeside,
  type CommandView,
  type Stat,
} from '../pane';

interface SpeedTestTileProps {
  // The test. Its download, upload, ping and last_run attributes are used for
  // whatever has no sensor below.
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // Service to call when "Run test" is pressed. Left out, a button is pressed and a
  // sensor is asked to update, which is how Home Assistant's own Speedtest runs one.
  runService?: { domain: string; service: string };
  // Home Assistant's Speedtest integration has a sensor for each. With them the
  // pane draws the results of the last week.
  downloadEntityId?: string;
  uploadEntityId?: string;
  pingEntityId?: string;
}

// A result older than this is history, not the state of the connection, so
// the pane stops showing it as healthy. Judged from the last_run attribute
// (the integration sets it per test), never from last_updated.
const STALE_AFTER_MS = 2 * DAY_MS;
// A test every few hours: a day of them is a handful of steps.
const WINDOW_MS = 7 * DAY_MS;
// Two minutes: a slow line downloads for half of that before it uploads.
const TEST_TIMEOUT_MS = 120_000;
const RUN = 'Run test';
// The two arrows of the hero and the gaps around them (HeroParts).
const ARROWS_PX = 56;
// The line under the hero and its gap.
const LINE_PX = 20;

// Notes to self: the default was button.press for everything. Sent to a sensor it does
// nothing and says so nowhere, and the pane waited two minutes for a result.
const RUN_BY_DOMAIN: Record<string, { domain: string; service: string }> = {
  button: { domain: 'button', service: 'press' },
  input_button: { domain: 'input_button', service: 'press' },
  script: { domain: 'script', service: 'turn_on' },
  sensor: { domain: 'homeassistant', service: 'update_entity' },
};

const isRunning = (entity: HassEntity) => entity.state === 'running' || entity.state === 'testing';
const lastRunOf = (entity: HassEntity) =>
  typeof entity.attributes.last_run === 'string' ? entity.attributes.last_run : undefined;

export const SpeedTestTile: FC<SpeedTestTileProps> = ({
  entityId,
  label,
  icon,
  runService,
  downloadEntityId,
  uploadEntityId,
  pingEntityId,
}) => {
  const display = useEntityDisplay(entityId);
  const { locale } = useHassEnv();
  const { cls, w } = usePaneSize();
  const narrow = w === 'narrow';
  const [open, setOpen] = useState(false);
  const command = useCommand(entityId);
  const pingSensor = useEntity(pingEntityId ?? '');
  // Read for its render, once a minute: the age in the header is not a prop.
  const now = useMinute();
  const flow = useThroughput({
    entityId,
    connection: display.entity,
    attributes: { down: 'download', up: 'upload' },
    downloadEntityId,
    uploadEntityId,
    windowMs: WINDOW_MS,
    rows: 1,
    extra: cls === 'M' && !narrow ? LINE_PX : 0,
  });
  const ping = pingText(entityId, pingSensor, display.entity?.attributes.ping, locale);
  const age = display.entity ? formatAge(lastRunOf(display.entity), { locale }) : '';
  // Under 200px the header has no room for the age, and when it ran matters more
  // than the ping.
  const line = factLine(flow.unitBelow ? flow.unit : '', narrow ? [age || ping] : [ping]);
  const roomForRun = useRoomBeside(
    { value: flow.printed, unit: flow.unitBelow ? '' : flow.unit },
    ARROWS_PX,
    buttonsWidth([RUN]),
    line,
  );

  // At M the button leaves 40px for the week, which is a line and nothing that says what
  // it is. The ping moves up into the header, and the chart gets its well.
  const lifted = cls === 'M' && !narrow && !flow.trend && flow.line != null;

  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;
  // Gone, never mapped or offline: there is nothing to run a test on.
  // no-data (state `unknown`) is left out on purpose. The default run
  // service presses this very entity, and a button that has never been
  // pressed reads `unknown`, so a missing pane here would take away the only
  // way to start the first test. It gets the normal body instead: dashes,
  // "Never run" and the button.
  if (display.missing && display.missing.kind !== 'no-data') {
    return <MissingTile label={friendly} icon={icon} state={display.missing} ghost="rows" />;
  }
  const entity = display.entity;
  // no-data always comes with its entity (see getEntityDisplayState). This
  // line is for the type checker, which cannot know that.
  if (!entity) return null;

  const testing = isRunning(entity);
  const lastRun = lastRunOf(entity);
  // NaN when there is no usable last_run: then nothing was checked, and the
  // pane is idle instead of a green that was never earned.
  const runAge = ageMs(lastRun, now);
  const freshness: TileStatus = Number.isNaN(runAge) ? 'idle' : runAge > STALE_AFTER_MS ? 'stale' : 'ok';
  const status: TileStatus = testing ? 'info' : freshness;

  const service = runService ?? RUN_BY_DOMAIN[entityId.split('.')[0]];
  const runTest = () =>
    service &&
    command.send({
      ...service,
      what: RUN,
      timeoutMs: TEST_TIMEOUT_MS,
      // Done is a new result, not the press. An entity that has never reported
      // one may never do, so there the pane only says Sent.
      done:
        lastRun == null && !flow.known
          ? undefined
          : (e) =>
              !isRunning(e) &&
              (lastRun != null ? lastRunOf(e) !== lastRun : e.last_updated !== entity.last_updated),
    });
  const out = command.phase === 'asked' || command.phase === 'pending';
  // Once the test reports that it runs, the header says Testing and no longer
  // PENDING. The new numbers get the green mark.
  const shown: CommandView = testing ? { phase: 'idle' } : command;
  const run = service && (
    <Button label={RUN} name={`${RUN}, ${friendly}`} busy={testing || out} onPress={runTest} />
  );

  const stats: Stat[] = [...flow.stats];
  // The line took the age in its place.
  if (narrow && age && ping) stats.unshift(amountStat('Ping', ping.replace(/^ping /, '')));

  return (
    <>
      <BaseTile
        entityId={entityId}
        label={friendly}
        status={status}
        quality={status === 'stale' ? 'stale' : undefined}
        icon={icon}
        meta={
          testing
            ? undefined
            : [lifted && ping, age].filter(Boolean).join(', ').replace(/^p/, 'P') ||
              (flow.known ? undefined : 'Never run')
        }
        word={testing ? 'Testing' : undefined}
        command={shown}
        onClick={() => setOpen(true)}
        // An old result, or one that is being replaced, is not the line right now.
        primary={flow.hero(!flow.known || testing || status === 'stale')}
        context={line && !lifted ? <ContextLine>{line}</ContextLine> : undefined}
        flex={flow.trend ?? flow.line}
        attrs={stats.length > 0 ? <Stats items={stats} /> : undefined}
        footer={roomForRun ? run : undefined}
      />
      {open && (
        <EntityDetailModal
          entityId={entityId}
          title={friendly}
          pill={testing ? 'Testing' : age}
          controls={run}
          // A test every few hours: a day of them is no picture yet.
          plots={{ sensors: speedPlots(downloadEntityId, uploadEntityId, pingEntityId), hours: 7 * 24 }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
};
