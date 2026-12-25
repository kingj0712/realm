import { useState, type CSSProperties, type FC, type ReactNode } from 'react';
import { BaseTile, type TileStatus } from './BaseTile';
import { Drum, type MachineKind } from './Drum';
import { MissingTile } from './MissingTile';
import { TileModal } from './TileModal';
import { beganAt, leftParts, phaseOf, phaseWith, programOf, readCycle, type MachinePhase } from './cycle';
import { DAY_ROW, planMachines, type MachinePlan } from './laundry';
import {
  DAY_MS,
  MINUTE_MS,
  useEntities,
  useEntity,
  useEntityDisplay,
  useHassEnv,
  useStateHistory,
} from '../../hass';
import { sentenceCase, stateText } from '../../format/stateText';
import { formatClock } from '../../format/time';
import {
  ContextLine,
  Meter,
  StateDays,
  StatusGlyph,
  TagRow,
  hasStateHistory,
  isKnownState,
  readingOf,
  useHeld,
  useMinute,
  usePaneValue,
} from '../pane';
import { FRAME, FRAME_SHORT, INSET_X, lineWidth } from '../pane/fit';

interface ExtraEntity {
  label: string;
  entityId: string;
}

interface LaundryTileProps {
  label?: string;
  icon?: ReactNode;
  // running, idle, finished, error. cycle, and completion_time or time_remaining,
  // are read from their attributes.
  washerEntityId: string;
  dryerEntityId: string;
  // Sensors with the time each one is done, for machines that have one.
  washerFinishEntityId?: string;
  dryerFinishEntityId?: string;
  // More about each machine (a door, its power), where there is room for it.
  washerExtras?: ExtraEntity[];
  dryerExtras?: ExtraEntity[];
}

interface MachineConfig {
  kind: MachineKind;
  name: string;
  entityId: string;
  finishEntityId?: string;
  extras: ExtraEntity[];
  // The pane's own label says it already.
  unnamed?: boolean;
}

const WEEK_MS = 7 * DAY_MS;
const SINCE_MAX = 80;
const NONE: ExtraEntity[] = [];

// Everything a machine can say, in words, whatever is then shown of it.
function useMachine({ entityId, finishEntityId = '' }: MachineConfig) {
  const display = useEntityDisplay(entityId);
  const finish = useEntity(finishEntityId);
  const { locale } = useHassEnv();
  const minute = useMinute();
  const segments = useStateHistory(display.missing ? '' : entityId, WEEK_MS);
  const { line, held } = useHeld(display.entity, segments, locale);
  // Beside a drum there is room for "Since 10:41 PM", and not for the day in front.
  const since = lineWidth(line) > SINCE_MAX ? `For ${held}` : line;
  if (display.missing) {
    return { known: false as const, word: display.missing.pill ?? 'No device', segments };
  }
  const entity = display.entity;
  const now = minute - MINUTE_MS;
  const phase = phaseWith(entity.state, finish, now);
  const startedAt = beganAt(entity, segments);
  const cycle = phase === 'working' ? readCycle({ entity, finish, startedAt, now }) : null;
  return {
    known: true as const,
    phase,
    cycle,
    word: phase === 'done' ? 'Done' : sentenceCase(entity.state),
    program: phase === 'working' ? programOf(entity) : null,
    until: cycle?.finishAt != null ? `done ${formatClock(cycle.finishAt, { locale })}` : null,
    since,
    segments,
  };
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const Extra: FC<ExtraEntity> = ({ label, entityId }) => {
  const env = useHassEnv();
  const { entity } = useEntityDisplay(entityId);
  if (!entity) return null;
  const reading = readingOf(entity, env);
  return (
    <TagRow
      label={label}
      value={
        reading?.text ??
        stateText(entity, { formatEntityState: env.formatEntityState, language: env.locale?.language }).text
      }
      unit={reading?.unit}
    />
  );
};

const Machine: FC<{ machine: MachineConfig; plan: MachinePlan }> = ({ machine, plan }) => {
  const { kind, name, extras } = machine;
  const shown = machine.unnamed ? null : <span className="machine__name">{name}</span>;
  const { locale } = useHassEnv();
  const m = useMachine(machine);
  const cycle = m.known ? m.cycle : null;
  const running = m.known && m.phase === 'working';
  const left = cycle && leftParts(cycle.minutesLeft, locale);
  const fault = m.known && m.phase === 'fault';

  // The time left is the news of a machine that runs. Any other says what it is.
  const value = left ? (
    <span className="machine__left">
      {left.value}
      <span className="unit">{left.unit}</span>
      <span className="sr-only"> left</span>
    </span>
  ) : (
    <span
      className={`machine__word${!m.known ? ' is-unknown' : m.phase !== 'rest' ? ' is-active' : ''}`}
      title={m.word}
    >
      {fault && <StatusGlyph kind="warn" size={14} />}
      {m.word}
    </span>
  );

  if (plan.form === 'line') {
    return cycle?.share != null && left ? (
      <Meter label={name} labelPx={44} value={cycle.share * 100} text={left.value} unit={left.unit} />
    ) : (
      <div className="machine machine--line">
        <span className="machine__name">{name}</span>
        {value}
      </div>
    );
  }

  const end = m.known && running ? (m.until ?? m.since) : m.known ? m.since : '';
  const program = m.known ? m.program : null;
  const lines = (
    plan.joined
      ? [[program, end].filter(Boolean).join(', ')]
      : [end, program].slice(0, plan.tail ? 1 : plan.lines)
  )
    .filter((s): s is string => !!s)
    .map(capital);
  const classes = ['machine', `machine--${plan.form}`];
  if (plan.big) classes.push('is-big');
  if (plan.tail) classes.push('has-tail');
  if (plan.daysBeside) classes.push('has-days-beside');
  const drawDays =
    plan.days > 0 &&
    m.known &&
    hasStateHistory(m.segments) &&
    m.segments.some((s) => phaseOf(s.state) === 'working');
  return (
    <div className={classes.join(' ')}>
      <Drum
        kind={kind}
        size={plan.drumPx}
        running={running}
        share={cycle?.share ?? null}
        fault={fault}
        unknown={!m.known}
      />
      <div className="machine__text">
        {shown}
        {value}
        {lines.map((line) => (
          <ContextLine key={line}>{line}</ContextLine>
        ))}
        {plan.extras > 0 && extras.length > 0 && (
          <div className="machine__extras">
            {extras.slice(0, plan.extras).map((x) => (
              <Extra key={x.entityId} {...x} />
            ))}
          </div>
        )}
      </div>
      {drawDays && (
        // The days share the height, so it has to have one.
        <div
          className="machine__days"
          style={{ height: Math.max((plan.days + 1) * DAY_ROW, plan.daysBeside ? plan.drumPx : 0) }}
        >
          <StateDays
            segments={m.segments}
            tone={(s) => (!isKnownState(s) ? 'gap' : TONES[phaseOf(s)])}
            days={plan.days}
          />
        </div>
      )}
    </div>
  );
};

const TONES = { working: 'active', done: 'rest', fault: 'warn', rest: 'rest' } as const satisfies Record<
  MachinePhase,
  string
>;

const Machines: FC<{ machines: readonly MachineConfig[]; plan: MachinePlan }> = ({ machines, plan }) => (
  <div
    className={`machines machines--${plan.form}`}
    style={{ '--machine-cols': plan.columns } as CSSProperties}
  >
    {machines.map((m) => (
      <Machine key={m.kind} machine={m} plan={plan} />
    ))}
  </div>
);

// Washer and dryer: how long still, and a drum that turns while they run.
export const LaundryTile: FC<LaundryTileProps> = ({
  label = 'Laundry',
  icon,
  washerEntityId,
  dryerEntityId,
  washerFinishEntityId,
  dryerFinishEntityId,
  washerExtras = NONE,
  dryerExtras = NONE,
}) => {
  const [open, setOpen] = useState(false);
  const washer = useEntityDisplay(washerEntityId);
  const dryer = useEntityDisplay(dryerEntityId);
  const all: MachineConfig[] = [
    {
      kind: 'washer',
      name: 'Washer',
      entityId: washerEntityId,
      finishEntityId: washerFinishEntityId,
      extras: washerExtras,
    },
    {
      kind: 'dryer',
      name: 'Dryer',
      entityId: dryerEntityId,
      finishEntityId: dryerFinishEntityId,
      extras: dryerExtras,
    },
  ];
  // A slot nobody filled in is a house with one machine.
  const machines = all
    .filter((m) => m.entityId)
    .map((m) => ({ ...m, unnamed: m.name.toLowerCase() === label.toLowerCase() }));
  // One string, so a resize re-renders the pane only when the plan changes.
  const answer = usePaneValue((box) =>
    JSON.stringify(
      planMachines(
        box.w - 2 * INSET_X,
        Math.floor(box.h) - (box.h < 150 ? FRAME_SHORT : FRAME),
        machines.length,
      ),
    ),
  );
  const now = useMinute() - MINUTE_MS;
  const watched = useEntities(machines.flatMap((m) => [m.entityId, m.finishEntityId ?? '']));
  const phases = machines.map((_, i) => phaseWith(watched[i * 2]?.state ?? '', watched[i * 2 + 1], now));

  if (washer.missing && dryer.missing) {
    return <MissingTile label={label} icon={icon} state={washer.missing} />;
  }
  const broken = phases.indexOf('fault');
  const status: TileStatus = broken >= 0 ? 'warn' : phases.includes('working') ? 'info' : 'idle';

  return (
    <>
      <BaseTile
        entityId={machines[Math.max(0, broken)].entityId}
        label={label}
        icon={icon}
        status={status}
        indicator="body"
        onClick={() => setOpen(true)}
        primary={null}
        flex={<Machines machines={machines} plan={JSON.parse(answer) as MachinePlan} />}
      />
      {open && (
        <TileModal title={label} onClose={() => setOpen(false)} size="lg">
          <Machines machines={machines} plan={{ ...WINDOW, columns: machines.length }} />
        </TileModal>
      )}
    </>
  );
};

// The detail window: a large machine each, everything about it, and its week.
const WINDOW: MachinePlan = {
  form: 'side',
  columns: 2,
  drumPx: 140,
  big: true,
  lines: 2,
  tail: false,
  joined: false,
  extras: 20,
  days: 7,
  daysBeside: false,
};
