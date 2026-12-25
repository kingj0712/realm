import { useState, type FC, type ReactNode } from 'react';
import { BaseTile, type TileStatus } from './BaseTile';
import { MissingTile } from './MissingTile';
import { DAY_MS, useEntityDisplay, useHassEnv, useStateHistory, type StateSegment } from '../../hass';
import { sentenceCase } from '../../format/stateText';
import { formatAge, formatElapsed } from '../../format/time';
import { formatNumber, parseNumber } from '../../format/value';
import type { FormatLocale } from '../../format/locale';
import { EntityDetailModal } from '../EntityDetailModal';
import {
  Annunciator,
  ContextLine,
  Meter,
  StateDays,
  StateWord,
  Stats,
  Vessel,
  amountStat,
  attrText,
  evaluateThresholds,
  isKnownState,
  limitsOf,
  tallyStates,
  useHeld,
  useLampLead,
  useMinute,
  usePaneSize,
  usePaneValue,
  type Stat,
} from '../pane';
import { FRAME, ROW_PX, roomUnderLead } from '../pane/fit';

interface GeneratorTileProps {
  // standby, running, exercising or fault. fuel_level (percent), last_run and
  // runtime_hours are read from its attributes, each only if it is there.
  entityId: string;
  label?: string;
  icon?: ReactNode;
}

const WEEK_MS = 7 * DAY_MS;
// Time to order fuel. The same mark the tanks have.
const FUEL = { warn: { lt: 25 } };
// The tank, the window and STANDBY next to each other.
const TANK_MIN_PANE = 300;
const WORDS = ['Standby', 'Running'];
const WORKING = new Set(['running', 'exercising', 'on', 'starting', 'cooldown', 'cooling_down']);
const FAULTY = new Set(['fault', 'error', 'alarm', 'failed']);
// Integrations and template sensors do not agree on capitals.
const plain = (state: string) => state.trim().toLowerCase();
const works = (state: string) => WORKING.has(plain(state));
const failed = (state: string) => FAULTY.has(plain(state));

// "Ran, 7 d: 20 min": did it do its weekly test? Only when the week is known.
function weekStat(segments: readonly StateSegment[], locale: FormatLocale | undefined): Stat | null {
  const { activeMs, knownMs, events } = tallyStates(segments, works);
  if (knownMs < 0.9 * WEEK_MS) return null;
  return events === 0
    ? { label: 'Ran, 7 d', value: 'None' }
    : amountStat('Ran, 7 d', formatElapsed(activeMs, { locale }));
}

export const GeneratorTile: FC<GeneratorTileProps> = ({ entityId, label, icon }) => {
  const display = useEntityDisplay(entityId);
  const { locale } = useHassEnv();
  const { cls, h, w } = usePaneSize();
  const [open, setOpen] = useState(false);
  const segments = useStateHistory(display.missing ? '' : entityId, WEEK_MS);
  const { held, line: since } = useHeld(display.entity, segments, locale);
  const lampLead = useLampLead();
  // Read for its render, once a minute: "6 d ago" is not a prop.
  const now = useMinute();
  const roomForTank = usePaneValue((box) => box.w >= TANK_MIN_PANE);
  // Rows under the meter of a regular pane. The meter is one itself.
  const rowsBelow = usePaneValue((box) =>
    cls === 'M' ? Math.max(0, Math.floor(roomUnderLead(box) / ROW_PX) - 1) : Infinity,
  );
  const vesselH = usePaneValue((box) => Math.max(80, Math.floor(box.h) - FRAME));

  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;
  if (display.missing) return <MissingTile label={friendly} icon={icon} state={display.missing} />;
  const entity = display.entity;

  const { state, attributes } = entity;
  const working = works(state);
  const fault = failed(state);
  const fuel = parseNumber(attributes.fuel_level);
  const fuelStatus = fuel == null ? 'idle' : evaluateThresholds(fuel, FUEL);
  // Running and exercising are activity. A fault, or a tank that has to be filled
  // before the next outage, is something to look at soon and not this minute.
  const status: TileStatus =
    fault || fuelStatus === 'warn' ? 'warn' : working ? 'info' : plain(state) === 'standby' ? 'ok' : 'idle';

  const text = sentenceCase(state);
  const age = formatAge(attrText(entity, 'last_run'), { locale, now });
  // At rest the news is when it last ran; at work or broken, since when.
  const line = working || fault || !age ? since : age === 'now' ? 'Just ran' : `Last ran ${age}`;

  const narrow = w === 'narrow';
  const short = h === 'short';
  // Stored fuel is a tank wherever there is room to draw one beside the word (spec
  // 7.4). Everywhere else it is a meter.
  const tank = fuel != null && !short && roomForTank;
  const percent = fuel == null ? '' : formatNumber(fuel, 0, locale);
  const meter = fuel != null && <Meter label="Fuel" value={fuel} text={percent} unit="%" thresholds={FUEL} />;
  const hours = parseNumber(attributes.runtime_hours);
  const week = weekStat(segments, locale);
  const figures: Stat[] = [];
  if (hours != null)
    figures.push({ label: 'Engine hours', value: formatNumber(hours, 1, locale), unit: 'h' });
  if (week) figures.push(week);

  // A week of blank bars says less than "Ran, 7 d: None".
  const ran =
    tallyStates(segments, works).events > 0 && segments[segments.length - 1].end - segments[0].start > DAY_MS;
  const days = (cls === 'L' || cls === 'XL' || (cls === 'T' && !tank)) && ran && (
    <StateDays
      segments={segments}
      tone={(s) => (!isKnownState(s) ? 'gap' : works(s) ? 'active' : failed(s) ? 'warn' : 'rest')}
      days={7}
    />
  );
  // Over seven days of a phone half pane there is room for one of the two.
  if (days && narrow) figures.splice(0, figures.length - 1);
  const lead = narrow && !fault ? 0 : lampLead;

  return (
    <>
      <BaseTile
        entityId={entityId}
        label={friendly}
        status={status}
        icon={lead > 0 ? undefined : icon}
        // The window beside the word is the indicator, except when what is wrong
        // is the fuel and not the machine.
        indicator={fault ? 'body' : 'header'}
        meta={cls === 'S' ? (working ? held : age && `Ran ${age}`) : undefined}
        onClick={() => setOpen(true)}
        graphic={
          tank ? (
            <Vessel
              level={fuel}
              tone={fuelStatus === 'warn' ? 'warn' : 'normal'}
              limits={limitsOf(FUEL)}
              height={vesselH}
              detail={h === 'tall' ? 'fine' : 'plain'}
            />
          ) : undefined
        }
        primary={
          <>
            {lead > 0 && <Annunciator status={fault ? 'warn' : working ? 'active' : 'rest'} icon={icon} />}
            <StateWord
              text={text}
              words={WORDS}
              // Twice as long as the others, and only for twenty minutes a week.
              short={state === 'exercising' ? { text: 'Testing', words: WORDS } : undefined}
              active={working || fault}
              lead={lead}
            />
          </>
        }
        context={cls === 'S' && meter ? meter : line ? <ContextLine>{line}</ContextLine> : undefined}
        flex={
          cls === 'W' && meter ? (
            <div className="gen-strip">
              {meter}
              <Stats items={figures} as="cells" />
            </div>
          ) : (
            days || undefined
          )
        }
        attrs={
          cls === 'W' && meter ? undefined : tank ? (
            // Beside a tall tank there is room to print them large.
            <div className={cls === 'T' ? 'gen-column' : undefined}>
              <Stats
                items={[{ label: 'Fuel', value: percent, unit: '%' }, ...figures]}
                as={cls === 'T' || cls === 'XL' ? 'cells' : 'rows'}
              />
            </div>
          ) : meter || figures.length > 0 ? (
            <div>
              {meter}
              <Stats
                items={meter ? figures.slice(0, rowsBelow) : figures}
                as={cls === 'XL' && !meter ? 'cells' : 'rows'}
              />
            </div>
          ) : undefined
        }
      />
      {open && (
        <EntityDetailModal entityId={entityId} title={friendly} pill={text} onClose={() => setOpen(false)} />
      )}
    </>
  );
};
