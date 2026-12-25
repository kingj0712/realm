import { useState, type FC, type ReactNode } from 'react';
import { mdiFridge, mdiSnowflake } from '@mdi/js';
import { BaseTile, type TileStatus } from './BaseTile';
import { MissingTile } from './MissingTile';
import { Ring } from './Ring';
import { RingSide, useRingRoom } from './ringSide';
import { leftParts, phaseOf, programOf, readCycle } from './cycle';
import { MINUTE_MS, useEntity, useEntityDisplay, useHassEnv } from '../../hass';
import { sentenceCase } from '../../format/stateText';
import { formatClock } from '../../format/time';
import { formatNumber, parseNumber } from '../../format/value';
import { EntityDetailModal } from '../EntityDetailModal';
import {
  Annunciator,
  ContextLine,
  Hero,
  HeroParts,
  StateDays,
  StateWord,
  Stats,
  amountStat,
  attrText,
  hasStateHistory,
  heldSince,
  isKnownState,
  readingOf,
  useLampLead,
  useMinute,
  usePaneSize,
  useStateStory,
  useStateWindow,
  type Stat,
  type StripTone,
} from '../pane';

interface ApplianceTileProps {
  // running, idle, finished, preheating, cooling, error. Everything else is read
  // from its attributes, each only if it is there: cycle, completion_time or
  // time_remaining, power_w, current_temp and target_temp, fridge_temp and
  // freezer_temp, door_open.
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // Leave a part out.
  showCycle?: boolean;
  showTimeRemaining?: boolean;
  showPower?: boolean;
  showTemps?: boolean;
  showDoor?: boolean;
  // Sensors for what real machines report next to their state: when the program
  // is done (a timestamp), and the power they draw.
  finishEntityId?: string;
  powerEntityId?: string;
}

// The number a working machine is about.
interface Reading {
  value: string;
  unit: string;
  // What goes under it: "Done 7:51 PM", "Set to 425 °F".
  toward: { label: string; value: string; unit?: string } | null;
  // On the ring, 0 to 1. Null when there is a number and no progress.
  share: number | null;
}

// The days under or beside the ring: what fits there in each size.
const DAYS = { T: 5, L: 6, XL: 7 } as const;

const describe = (state: string): { text: string; tone: StripTone } => {
  const phase = phaseOf(state);
  return {
    text: sentenceCase(state),
    tone: phase === 'working' ? 'active' : phase === 'fault' ? 'warn' : 'rest',
  };
};

export const ApplianceTile: FC<ApplianceTileProps> = ({
  entityId,
  label,
  icon,
  showCycle = true,
  showTimeRemaining = true,
  showPower = true,
  showTemps = true,
  showDoor = true,
  finishEntityId = '',
  powerEntityId = '',
}) => {
  const display = useEntityDisplay(entityId);
  const finish = useEntity(finishEntityId);
  const powerSensor = useEntity(powerEntityId);
  const env = useHassEnv();
  const { cls, w } = usePaneSize();
  const [open, setOpen] = useState(false);
  const minute = useMinute();
  const lead = useLampLead();
  const segments = useStateWindow(display.missing ? '' : entityId);

  const { locale } = env;
  const attributes = display.missing ? {} : display.entity.attributes;
  const state = display.entity?.state ?? '';
  const phase = phaseOf(state);
  const text = phase === 'done' ? 'Done' : sentenceCase(state);
  const degrees = (display.entity && attrText(display.entity, 'unit')) ?? '\u00b0F';
  const whole = (n: number) => formatNumber(n, 0, locale);

  // What it is working on: the time that is left, or the heat it is making.
  let reading: Reading | null = null;
  if (display.entity && phase === 'working') {
    const began = heldSince(state, Date.parse(display.entity.last_changed), segments);
    const cycle = showTimeRemaining
      ? readCycle({
          entity: display.entity,
          finish,
          startedAt: began.atLeast ? null : began.since,
          now: minute - MINUTE_MS,
        })
      : null;
    const current = showTemps ? parseNumber(attributes.current_temp) : null;
    const target = parseNumber(attributes.target_temp);
    if (cycle) {
      reading = {
        ...leftParts(cycle.minutesLeft, locale),
        toward:
          cycle.finishAt == null ? null : { label: 'Done', value: formatClock(cycle.finishAt, { locale }) },
        share: cycle.share,
      };
    } else if (current != null) {
      reading = {
        value: whole(current),
        unit: degrees,
        toward: target == null ? null : { label: 'Set to', value: whole(target), unit: degrees },
        share: target ? Math.min(1, Math.max(0, current / target)) : null,
      };
    }
  }

  const fridge = showTemps ? parseNumber(attributes.fridge_temp) : null;
  const freezer = showTemps ? parseNumber(attributes.freezer_temp) : null;
  const cold = fridge != null || freezer != null;
  const doorOpen = showDoor && typeof attributes.door_open === 'boolean' ? attributes.door_open : null;

  // Counted in days only for a machine that is used now and then. A compressor
  // comes on thirty times a day and that is nobody's news.
  const story = useStateStory({
    entity: display.entity,
    describe,
    activeWord: cold ? undefined : 'Running',
    quiet: 'Not used',
    words: reading || cold ? undefined : ['Running', 'Idle', text],
    lead,
  });

  const power = powerSensor ? readingOf(powerSensor, env) : null;
  const watts = parseNumber(attributes.power_w);
  const figures: Stat[] = [];
  if (showPower && power) figures.push({ label: 'Power', value: power.text, unit: power.unit });
  else if (showPower && watts != null) figures.push({ label: 'Power', value: whole(watts), unit: 'W' });
  // Not in its first minute: that has no number.
  if (reading && /^\d/.test(story.held)) figures.push(amountStat('Running for', story.held));
  // Closed is worth a figure and no more. Open is the line under the hero.
  if (doorOpen === false) figures.push({ label: 'Door', value: 'Closed' });

  const room = useRingRoom(figures.length > 0);

  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;
  if (display.missing) return <MissingTile label={friendly} icon={icon} state={display.missing} />;
  const entity = display.entity;

  const fault = phase === 'fault';
  // Look soon: nobody has to run to a dishwasher.
  const status: TileStatus = fault ? 'warn' : phase === 'working' ? 'info' : 'idle';
  const program = showCycle && phase === 'working' ? programOf(entity) : null;
  const toward = reading?.toward;
  const line = doorOpen
    ? 'Door open'
    : toward
      ? [toward.label, toward.value, toward.unit].filter(Boolean).join(' ')
      : reading
        ? ''
        : story.line;
  const context = line ? <ContextLine>{line}</ContextLine> : undefined;

  const ring = (r: Reading, size: number, full: boolean) => (
    <Ring
      value={(r.share ?? 0) * 100}
      status="idle"
      limits={[]}
      format={String}
      size={size}
      {...(full && { text: r.value, unit: r.unit, line: room.lined ? context : undefined })}
    />
  );

  const days = cls === 'T' || cls === 'L' || cls === 'XL' ? DAYS[cls] : 0;
  const history =
    reading && days > 0 && w !== 'narrow' && hasStateHistory(segments) ? (
      <StateDays segments={segments} tone={(s) => (isKnownState(s) ? describe(s).tone : 'gap')} days={days} />
    ) : undefined;
  // Beside a ring too small to say it, where it is going is the first figure.
  const besideRing = !room.lined && toward ? [toward, ...figures] : figures;

  return (
    <>
      <BaseTile
        entityId={entityId}
        label={friendly}
        icon={reading || cold ? icon : undefined}
        status={status}
        // A fridge that stands open: worth knowing, and usually over in a minute.
        advisory={doorOpen === true && cold}
        indicator={fault ? 'body' : 'header'}
        meta={program ?? undefined}
        word={(reading || cold) && !doorOpen ? text : undefined}
        onClick={() => setOpen(true)}
        visual={
          reading ? (
            <div className={`appliance-ring${reading.share == null ? ' is-unmeasured' : ''}`}>
              <RingSide room={room} ring={ring(reading, room.size, true)} figures={besideRing} />
            </div>
          ) : undefined
        }
        primary={
          reading ? (
            <Hero value={reading.value} unit={reading.unit} />
          ) : cold ? (
            <HeroParts
              unit={degrees}
              parts={[
                { icon: mdiFridge, name: 'Fridge', temp: fridge },
                { icon: mdiSnowflake, name: 'Freezer', temp: freezer },
              ].flatMap(({ temp, ...part }) => (temp == null ? [] : [{ ...part, value: whole(temp) }]))}
            />
          ) : (
            <>
              <Annunciator status={fault ? 'warn' : phase === 'rest' ? 'rest' : 'active'} icon={icon} />
              <StateWord text={text} words={['Running', 'Idle']} active={phase !== 'rest'} lead={lead} />
            </>
          )
        }
        context={context}
        micro={
          !reading
            ? story.micro
            : w === 'narrow' || reading.share == null
              ? undefined
              : ring(reading, 62, false)
        }
        flex={reading ? (history ?? (cls === 'W' ? story.flex : undefined)) : story.flex}
        attrs={
          room.beside && reading ? undefined : figures.length > 0 && !(reading && cls === 'M') ? (
            <Stats
              items={figures}
              as={reading ? (cls === 'XL' || w === 'narrow' ? 'rows' : 'cells') : undefined}
            />
          ) : reading ? undefined : (
            story.attrs
          )
        }
      />
      {open && (
        <EntityDetailModal entityId={entityId} title={friendly} pill={text} onClose={() => setOpen(false)} />
      )}
    </>
  );
};
