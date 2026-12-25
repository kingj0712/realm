import { useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { RowAxis } from './RowAxis';
import { TileModal } from './TileModal';
import {
  WEEK_MS,
  endOfRun,
  isWatering,
  lastRun,
  leftText,
  planZones,
  readZonePlan,
  shareLeft,
  waterWord,
  weekStats,
  zoneText,
  type Zone,
} from './irrigation';
import { MINUTE_MS, useEntities, useEntity, useClassifier, useHassEnv, useStateHistories } from '../../hass';
import { describeMissing } from '../../format/missing';
import { formatClock, formatSince } from '../../format/time';
import {
  Annunciator,
  Button,
  ContextLine,
  Lamp,
  ListSlot,
  POWER,
  Row,
  StateHistory,
  StateStrip,
  StateWord,
  Stats,
  Switch,
  buttonsWidth,
  hasStateHistory,
  heldSince,
  isPending,
  isKnownState,
  lampIcons,
  switchCommand,
  useAges,
  useCommand,
  useLampLead,
  useMinute,
  usePaneSize,
  usePaneValue,
  useRoomBeside,
  useTouchPx,
  wantsOn,
  type StripTone,
} from '../pane';

interface IrrigationZone {
  entityId: string;
  label: string;
}

interface IrrigationTileProps {
  label?: string;
  icon?: ReactNode;
  zones: IrrigationZone[];
  // What counts down while a zone runs: a timer, a sensor with the time it ends,
  // or one with the minutes left. Most controllers water one zone at a time, so
  // one is enough. With two running nobody knows which of them it means, and the
  // pane does not guess.
  timerEntityId?: string;
}

const NONE: IrrigationZone[] = [];

function useZones(zones: readonly IrrigationZone[], timerEntityId: string | undefined, now: number): Zone[] {
  const classify = useClassifier();
  const { locale } = useHassEnv();
  const ids = zones.map((z) => z.entityId);
  const entities = useEntities(ids);
  // A week: most zones do not run every day.
  const histories = useStateHistories(ids, WEEK_MS);
  const timer = useEntity(timerEntityId ?? '');
  const running = entities.filter((e) => e != null && isWatering(e.state)).length;
  const end = running === 1 ? endOfRun(timer, now) : null;
  const held = entities.map((entity, i) => {
    const changed = entity ? Date.parse(entity.last_changed) : NaN;
    return Number.isFinite(changed) ? heldSince(entity!.state, changed, histories[i]) : null;
  });
  const ages = useAges(held, locale);
  return zones.map(({ entityId, label }, i): Zone => {
    const entity = entities[i];
    const { missing } = classify(entityId, entity);
    const active = !missing && entity != null && isWatering(entity.state);
    const friendly = entity?.attributes.friendly_name;
    return {
      id: `${i}|${entityId}`,
      entityId,
      name: label || (typeof friendly === 'string' ? friendly : entityId),
      word: missing ? (missing.pill ?? 'No device') : active ? 'Running' : 'Off',
      words: { active: 'Running', rest: 'Off' },
      active,
      unknown: missing != null,
      since: !missing && held[i] && !held[i].atLeast ? held[i].since : null,
      held: ages[i] || undefined,
      segments: histories[i],
      end: active ? end : null,
    };
  });
}

const water = (zone: Zone, on: boolean) => ({
  ...switchCommand(zone.entityId, on),
  says: on ? 'Starting' : 'Stopping',
  what: undefined,
});

const tone = (state: string): StripTone =>
  isWatering(state) ? 'active' : isKnownState(state) ? 'rest' : 'gap';

const sayWater = (state: string) => (isWatering(state) ? 'Running' : 'Off');

// The switch and its hit area at the end of a row, for the axis under the strips.
const SWITCH_PX = 52;

interface ZoneRowProps {
  zone: Zone;
  now: number;
  // The line under the name, or beside it in a low row.
  under: boolean;
  strip: 'middle' | 'below' | 'none';
  // How much of the run is left, as a line under the row.
  gauge?: boolean;
}

// A zone and its switch. Each row has a command of its own, so two can be on
// their way at once and every answer lands in its own row.
const ZoneRow: FC<ZoneRowProps> = ({ zone, now, under, strip, gauge = false }) => {
  const { locale } = useHassEnv();
  const { w } = usePaneSize();
  const command = useCommand(zone.entityId);
  const news = command.reason ?? command.says;
  const text = news ? (
    <span className={command.reason ? 'zone__failed' : 'zone__asked'}>{news}</span>
  ) : (
    zoneText(zone, now, locale, !under || w === 'narrow')
  );
  const left = gauge && under && strip === 'none' ? shareLeft(zone, now) : null;
  const week = <StateStrip bare segments={zone.segments} windowMs={WEEK_MS} tone={tone} />;
  return (
    <Row
      name={zone.name}
      active={zone.active}
      mark={null}
      note={under && text ? text : undefined}
      aside={under || !text ? undefined : text}
      word={zone.unknown ? zone.word : undefined}
      middle={strip === 'middle' && !zone.unknown ? week : undefined}
      below={
        strip === 'below' && !zone.unknown ? (
          week
        ) : left == null ? undefined : (
          <span className="zone__left">
            <span style={{ width: `${Math.round(left * 1000) / 10}%` }} />
          </span>
        )
      }
      control={
        zone.unknown ? undefined : (
          <Switch
            on={zone.active}
            label={zone.name}
            requested={wantsOn(command, zone.active)}
            pending={isPending(command, POWER)}
            onChange={() => command.send(water(zone, !wantsOn(command, zone.active)))}
          />
        )
      }
    />
  );
};

// The sprinklers: which zone is watering and for how much longer, and a switch
// for every one of them. Nothing here is a warning, a running zone is work.
export const IrrigationTile: FC<IrrigationTileProps> = ({
  label = 'Irrigation',
  icon,
  zones: given = NONE,
  timerEntityId,
}) => {
  const { locale } = useHassEnv();
  const { cls } = usePaneSize();
  const lead = useLampLead();
  const touch = useTouchPx();
  // The middle of this minute, so a countdown is never off by more than half of one.
  const now = useMinute() - MINUTE_MS / 2;
  const [open, setOpen] = useState(false);
  const zones = useZones(given, timerEntityId, now);
  const history = zones.some((z) => hasStateHistory(z.segments));
  const { hero, context, rowPx, strip, columns, figures } = readZonePlan(
    usePaneValue((box) => planZones(box, zones.length, history, touch)),
  );
  const summary = waterWord(zones);
  const running = zones.filter((z) => z.active);
  // What the lamp and the Stop button are about: the zone that runs, or the only
  // one there is. With several to choose from the rows have the switches.
  const target =
    running.length === 1 ? running[0] : zones.length === 1 && !zones[0].unknown ? zones[0] : null;
  const command = useCommand(target?.entityId ?? '');

  // The rows have the times, so with rows the line says what they do not: when it
  // is over, and when the last water ran.
  const listed = cls !== 'S' && zones.length > 1;
  const line = contextLine(zones, listed, cls === 'W', now, locale);
  const roomBeside = useRoomBeside({ words: summary.words }, lead, buttonsWidth(['Start']), line);

  if (zones.length === 0) {
    return (
      <MissingTile
        label={label}
        icon={icon}
        state={describeMissing('empty-collection', { line: 'No zones yet', action: 'Add a zone' })}
        ghost="rows"
      />
    );
  }

  const on = target?.active ?? false;
  const press = target ? () => command.send(water(target, !wantsOn(command, on))) : undefined;
  const stats = (listed ? figures : cls !== 'S') ? weekStats(zones, locale) : [];
  const button = !listed && target && roomBeside && (on || zones.length === 1);

  return (
    <>
      <BaseTile
        label={label}
        status={summary.active ? 'info' : 'idle'}
        icon={hero ? undefined : icon}
        word={hero ? undefined : summary.text}
        // With rows the answer comes in the row that was pressed.
        command={target ? command : undefined}
        operable
        onClick={() => setOpen(true)}
        primary={
          hero ? (
            <>
              {/* Two that run have two switches, in the rows. A square lit like the one of
                  the pane beside it and dead to a press was neither. */}
              {target ? (
                <Lamp
                  state={summary.active ? 'on' : 'off'}
                  pending={command.phase === 'pending'}
                  {...lampIcons(icon, { entity_id: zones[0].entityId, attributes: {} })}
                  label={target.name}
                  onPress={press}
                />
              ) : (
                <Annunciator status={summary.active ? 'active' : 'rest'} icon={icon} />
              )}
              <StateWord
                text={summary.text}
                words={summary.words}
                short={summary.short}
                active={summary.active}
                lead={lead}
              />
            </>
          ) : null
        }
        context={hero && (context || !listed) && line ? <ContextLine>{line}</ContextLine> : undefined}
        flex={
          listed ? (
            <div className={rowPx >= 40 ? 'zones' : 'zones zones--low'}>
              <ListSlot
                rows={zones}
                first={(z) => z.active}
                rowPx={rowPx || 40}
                columnPx={columns ? 160 : undefined}
                render={(z) => (
                  <ZoneRow key={z.id} zone={z} now={now} under={rowPx >= 40} strip={strip} gauge />
                )}
                foot={
                  strip === 'none' ? undefined : (
                    <RowAxis
                      middle={strip === 'middle'}
                      wordPx={rowPx >= 40 ? 0 : SWITCH_PX}
                      span="7 d"
                      markPx={0}
                    />
                  )
                }
              />
            </div>
          ) : hasStateHistory(zones[0].segments) ? (
            cls === 'M' || cls === 'W' ? (
              <StateStrip segments={zones[0].segments} windowMs={WEEK_MS} tone={tone} />
            ) : (
              <StateHistory segments={zones[0].segments} tone={tone} word={sayWater} stats={stats} />
            )
          ) : undefined
        }
        attrs={stats.length > 0 ? <Stats items={stats} /> : undefined}
        footer={
          button ? (
            <Button
              label={on ? 'Stop' : 'Start'}
              name={`${on ? 'Stop' : 'Start'} ${target.name}`}
              onPress={press!}
            />
          ) : undefined
        }
      />
      {open && (
        <TileModal title={label} subtitle={summary.text} onClose={() => setOpen(false)}>
          <div className="list-window zones">
            {zones.map((z) => (
              <ZoneRow
                key={z.id}
                zone={z}
                now={now}
                under
                strip={hasStateHistory(z.segments) ? 'below' : 'none'}
              />
            ))}
            {history && <RowAxis span="7 d" markPx={0} />}
          </div>
        </TileModal>
      )}
    </>
  );
};

type Locale = ReturnType<typeof useHassEnv>['locale'];

// `low` = a pane with one row or two: the hero counts more than there are to be seen.
function contextLine(
  zones: readonly Zone[],
  listed: boolean,
  low: boolean,
  now: number,
  locale: Locale,
): string {
  const running = zones.filter((z) => z.active);
  const one = running.length === 1 ? running[0] : null;
  if (one) {
    if (listed) {
      if (one.end != null) return `Until ${formatClock(one.end, { locale })}`;
      return one.since != null ? `Since ${formatSince(one.since, { locale })}` : '';
    }
    const time = one.end != null ? leftText(one.end, now, locale) : one.held ? `for ${one.held}` : '';
    return [one.name, time].filter(Boolean).join(zones.length > 1 || one.end != null ? ', ' : ' ');
  }
  if (running.length > 1) return listed && !low ? '' : running.map((z) => z.name).join(', ');
  // Nothing runs. The latest run of them all.
  const runs = zones.map((zone) => ({ zone, run: lastRun(zone.segments) })).filter((r) => r.run != null);
  if (runs.length === 0) return '';
  const last = runs.reduce((a, b) => (b.run!.end > a.run!.end ? b : a));
  return listed
    ? `Last watered ${formatSince(last.run!.end, { locale })}`
    : `${last.zone.name} ran ${formatSince(last.run!.start, { locale })}`;
}
