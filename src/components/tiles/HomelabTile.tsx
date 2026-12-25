import { useState, type CSSProperties, type FC, type ReactNode } from 'react';
import { BaseTile, type TileStatus } from './BaseTile';
import { HOST_LIMITS, type HostMetric } from './hostLimits';
import { HostTrend } from './HostTrend';
import { MissingTile } from './MissingTile';
import { TileModal } from './TileModal';
import { WIDE_LINE, planHosts, type HostForm, type HostPlan } from './homelab';
import {
  DAY_MS,
  getEntityDisplayState,
  useEntities,
  useHass,
  useHassEnv,
  useHistoryPoints,
  useStateHistories,
} from '../../hass';
import { describeMissing } from '../../format/missing';
import { ageMs, formatElapsed } from '../../format/time';
import { parseNumber } from '../../format/value';
import type { HassEntity } from '../../types';
import {
  ContextLine,
  ListSlot,
  Meter,
  StatusGlyph,
  evaluateThresholds,
  heldSince,
  hasTrend,
  readingOf,
  useAges,
  useMinute,
  usePaneValue,
  type Reading,
} from '../pane';
import { FRAME, FRAME_SHORT, INSET_X } from '../pane/fit';

interface HomelabHost {
  name: string;
  cpuEntityId: string;
  memoryEntityId: string;
  diskEntityId?: string;
  // When it booted (a timestamp, as Home Assistant's own uptime sensors have it)
  // or a number of days.
  uptimeEntityId?: string;
  // On or online while the host is up. With one, a host that goes down is a
  // warning. Without one all the pane knows is that nobody reports.
  statusEntityId?: string;
}

interface HomelabTileProps {
  label?: string;
  icon?: ReactNode;
  hosts: HomelabHost[];
}

const BUCKETS = 96;
const NAMES: Record<HostMetric, string> = { cpu: 'CPU', memory: 'RAM', disk: 'Disk' };
// "Disk" in capitals, so the bars of all three start on one line.
const LABEL_PX = 28;
const UP = new Set(['on', 'online', 'home', 'up', 'connected', 'running']);

interface Load {
  key: HostMetric;
  reading: Reading;
  status: TileStatus;
}

interface Host {
  id: string;
  name: string;
  cpuEntityId: string;
  memoryEntityId: string;
  // Its status sensor says it is down.
  down: boolean;
  // It is not known to be down, but nothing is heard of it.
  silent: boolean;
  loads: Load[];
  busy: boolean;
  uptime: string;
  // How long it has been down.
  since: string;
}

// "12 d", from a boot time or from a count of days.
function uptimeOf(entity: HassEntity | null, now: number, locale: ReturnType<typeof useHassEnv>['locale']) {
  if (!entity) return '';
  const days = parseNumber(entity.state);
  if (days != null) return `${Math.round(days)} ${entity.attributes.unit_of_measurement ?? 'd'}`;
  const age = ageMs(entity.state, now);
  return Number.isNaN(age) ? '' : formatElapsed(age, { locale });
}

// Every host, read from the store. Down ones first, then the silent ones, then
// whoever is past a limit.
// Notes to self: not sorted by load. A processor changes every few seconds and
// the hosts would trade places all day; being down or past a limit is news, and
// the rest keep the order they were given (spec V16).
function useHosts(hosts: readonly HomelabHost[]): Host[] {
  const store = useHass();
  const env = useHassEnv();
  const now = useMinute();
  const statusIds = hosts.map((h) => h.statusEntityId ?? '');
  const entities = useEntities(
    hosts.flatMap((h) => [
      h.cpuEntityId ?? '',
      h.memoryEntityId ?? '',
      h.diskEntityId ?? '',
      h.uptimeEntityId ?? '',
      h.statusEntityId ?? '',
    ]),
  );
  const histories = useStateHistories(statusIds, DAY_MS);
  const states = hosts.map((_, i) => entities[i * 5 + 4]);
  const ages = useAges(
    states.map((e, i) => (e ? heldSince(e.state, Date.parse(e.last_changed), histories[i]) : null)),
    env.locale,
  );

  const read = hosts.map((h, i): Host => {
    const [cpu, memory, disk, uptime, state] = entities.slice(i * 5, i * 5 + 5);
    const known =
      state != null && !getEntityDisplayState(h.statusEntityId!, state, store, env.locale).missing;
    const down = known && !UP.has(state.state);
    const sources: Array<[HostMetric, string | undefined, HassEntity | null]> = [
      ['cpu', h.cpuEntityId, cpu],
      ['memory', h.memoryEntityId, memory],
      ['disk', h.diskEntityId, disk],
    ];
    const loads = down
      ? []
      : sources.flatMap(([key, id, entity]) => {
          if (!id || !entity || getEntityDisplayState(id, entity, store, env.locale).missing) return [];
          const reading = readingOf(entity, env, 0);
          return reading
            ? [{ key, reading, status: evaluateThresholds(reading.value, HOST_LIMITS[key]) }]
            : [];
        });
    return {
      id: `${i}|${h.name}`,
      name: h.name,
      cpuEntityId: h.cpuEntityId ?? '',
      memoryEntityId: h.memoryEntityId ?? '',
      down,
      silent: !down && loads.length === 0,
      loads,
      busy: loads.some((l) => l.status === 'warn'),
      uptime: down ? '' : uptimeOf(uptime, now, env.locale),
      since: down ? ages[i] : '',
    };
  });
  const rank = (h: Host) => (h.down ? 0 : h.silent ? 1 : h.busy ? 2 : 3);
  // Array.sort is stable, so equals stay in the order of the pane's settings.
  return [...read].sort((a, b) => rank(a) - rank(b));
}

// The one that is nearest to its limit, for a line with room for one.
const tightest = (loads: readonly Load[]): Load[] => {
  const share = (l: Load) => l.reading.value / (HOST_LIMITS[l.key].warn?.gt ?? 100);
  return [...loads].sort((a, b) => share(b) - share(a)).slice(0, 1);
};

const LoadMeter: FC<{ load: Load; as?: 'row' | 'bar'; labelPx?: number }> = ({
  load,
  as,
  labelPx = LABEL_PX,
}) => (
  <Meter
    as={as}
    label={NAMES[load.key]}
    labelPx={labelPx}
    value={load.reading.value}
    text={load.reading.text}
    unit="%"
    thresholds={HOST_LIMITS[load.key]}
  />
);

// What stands where the meters would, for a host that has none.
const Silence: FC<{ host: Host }> = ({ host }) => (
  <span className="host__state">
    <StatusGlyph kind={host.down ? 'warn' : 'offline'} size={14} />
    <span className="host__word">{host.down ? 'Offline' : 'No data'}</span>
    {host.since && <span className="host__meta">{host.since}</span>}
  </span>
);

const HostName: FC<{ host: Host; aside?: boolean }> = ({ host, aside }) => (
  <span className="host__head">
    <span className="host__name" title={host.name}>
      {host.name}
    </span>
    {aside && host.uptime && <span className="host__meta">up {host.uptime}</span>}
  </span>
);

// The last day of one host.
const HostDay: FC<{ host: Host; px: number }> = ({ host, px }) => {
  const cpu = useHistoryPoints(host.cpuEntityId, BUCKETS, DAY_MS);
  const memory = useHistoryPoints(host.memoryEntityId, BUCKETS, DAY_MS);
  if (!hasTrend(cpu) && !hasTrend(memory)) return null;
  return (
    <div className="host__day" style={{ height: px }}>
      <HostTrend
        traces={[
          { name: 'CPU', points: cpu },
          { name: 'RAM', points: memory },
        ]}
        buckets={BUCKETS}
        windowMs={DAY_MS}
        heightPx={px}
      />
    </div>
  );
};

interface HostViewProps {
  host: Host;
  form: Exclude<HostForm, 'line'>;
  metrics: number;
  trendPx?: number;
  beside?: boolean;
}

const HostView: FC<HostViewProps> = ({ host, form, metrics, trendPx = 0, beside = false }) => {
  // Past its limit, the disk is worth the place of a processor that is not.
  const full = host.loads.filter((l) => l.key === 'disk' && l.status === 'warn');
  const loads =
    host.loads.length <= metrics
      ? host.loads
      : full.length > 0
        ? [...tightest(host.loads.filter((l) => l.key !== 'disk')), ...full]
        : host.loads.slice(0, metrics);
  const classes = ['host', `host--${form}`];
  if (beside) classes.push('is-beside');
  return (
    <div className={classes.join(' ')}>
      <HostName host={host} aside={form !== 'block'} />
      {loads.length === 0 ? (
        <Silence host={host} />
      ) : form === 'duo' ? (
        <div className="host__pair">
          {loads.map((l) => (
            <div key={l.key}>
              <span className="host__pair-line" aria-hidden>
                <span className="host__pair-name">{NAMES[l.key]}</span>
                <span className="host__pair-value">
                  {l.reading.text}
                  <span className="unit unit--tight">%</span>
                </span>
              </span>
              <LoadMeter load={l} as="bar" />
            </div>
          ))}
        </div>
      ) : (
        <div className="host__loads">
          {loads.map((l) => (
            <LoadMeter key={l.key} load={l} />
          ))}
        </div>
      )}
      {trendPx > 0 && loads.length > 0 && <HostDay host={host} px={trendPx} />}
    </div>
  );
};

const HostLine: FC<{ host: Host; wide: boolean }> = ({ host, wide }) => {
  const pair = host.loads.filter((l) => l.key !== 'disk');
  const loads = wide && !(host.busy && pair.every((l) => l.status !== 'warn')) ? pair : tightest(host.loads);
  return (
    <div className="host host--line">
      <HostName host={host} />
      {loads.length === 0 ? (
        <Silence host={host} />
      ) : (
        loads.map((l) => <LoadMeter key={l.key} load={l} labelPx={loads.length > 1 ? 24 : undefined} />)
      )}
    </div>
  );
};

// The computers of the house: how busy each one is, and which one is down.
export const HomelabTile: FC<HomelabTileProps> = ({ label = 'Homelab', icon, hosts }) => {
  const [open, setOpen] = useState(false);
  const all = useHosts(hosts);
  const disks = all.some((h) => h.loads.some((l) => l.key === 'disk'));
  // One string, so a resize re-renders the pane only when the plan changes.
  const answer = usePaneValue((box) =>
    JSON.stringify(
      planHosts({
        width: box.w - 2 * INSET_X,
        height: Math.floor(box.h) - (box.h < 150 ? FRAME_SHORT : FRAME),
        count: hosts.length,
        disks,
      }),
    ),
  );
  const wideLine = usePaneValue((box) => box.w - 2 * INSET_X >= WIDE_LINE);
  const plan = JSON.parse(answer) as HostPlan;

  if (hosts.length === 0) {
    return (
      <MissingTile
        label={label}
        icon={icon}
        state={describeMissing('empty-collection', {
          line: 'No hosts in this list yet',
          action: 'Add a host',
        })}
        ghost="rows"
      />
    );
  }

  const down = all.filter((h) => h.down).length;
  const silent = all.filter((h) => h.silent).length;
  const status: TileStatus =
    down > 0 || all.some((h) => h.busy) ? 'warn' : silent < all.length ? 'ok' : 'idle';
  const count = `${hosts.length} ${hosts.length === 1 ? 'host' : 'hosts'}`;
  const tally =
    down > 0 ? `${down} of ${hosts.length} down` : silent > 0 ? `${silent} of ${hosts.length} silent` : count;

  return (
    <>
      <BaseTile
        label={label}
        icon={icon}
        status={status}
        meta={tally}
        onClick={() => setOpen(true)}
        primary={null}
        flex={<HostList hosts={all} plan={plan} wideLine={wideLine} />}
      />
      {open && <HomelabWindow title={label} tally={tally} hosts={hosts} onClose={() => setOpen(false)} />}
    </>
  );
};

const HostList: FC<{ hosts: readonly Host[]; plan: HostPlan; wideLine: boolean }> = ({
  hosts,
  plan,
  wideLine,
}) => {
  if (plan.form === 'line') {
    return (
      <ListSlot
        rows={hosts}
        rowPx={plan.rowPx}
        columnPx={220}
        first={(h) => h.down || h.silent || h.busy}
        render={(h) => <HostLine key={h.id} host={h} wide={wideLine} />}
      />
    );
  }
  const form = plan.form;
  return (
    <div className={`hosts hosts--${form}`} style={{ '--host-cols': plan.columns } as CSSProperties}>
      {hosts.map((h) => (
        <HostView key={h.id} host={h} {...plan} form={form} />
      ))}
    </div>
  );
};

// Every host with all it reports and its day.
const HomelabWindow: FC<{ title: string; tally: string; hosts: HomelabHost[]; onClose: () => void }> = ({
  title,
  tally,
  hosts,
  onClose,
}) => {
  const all = useHosts(hosts);
  return (
    <TileModal title={title} subtitle={tally} onClose={onClose} size="lg">
      <div className="hosts hosts--card hosts--window">
        {all.map((h) => (
          <div key={h.id}>
            <HostView host={h} form="card" metrics={3} trendPx={120} />
            {h.silent && <ContextLine>Nothing heard from its sensors</ContextLine>}
          </div>
        ))}
      </div>
    </TileModal>
  );
};
