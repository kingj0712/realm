import { useState, type FC, type ReactNode } from 'react';
import { BaseTile, type TileStatus } from './BaseTile';
import { MissingTile } from './MissingTile';
import {
  DAY_MS,
  MINUTE_MS,
  useEntityDisplay,
  useHassEnv,
  useHistoryPoints,
  useHistorySummary,
} from '../../hass';
import { EntityDetailModal } from '../EntityDetailModal';
import { dateStateOf } from '../../format/entityDate';
import { stateText } from '../../format/stateText';
import {
  formatClock,
  formatDate,
  formatDuration,
  formatWhen,
  isDateOnly,
  parseHaDate,
} from '../../format/time';
import { joinUnitText } from '../../format/value';
import {
  ContextLine,
  Hero,
  NumberContext,
  StateHistory,
  StateWord,
  Stats,
  TrendSlot,
  amountStat,
  bandOf,
  dayRangeLine,
  dayStats,
  evaluateThresholds,
  hasStateHistory,
  hasTrend,
  minSpanFor,
  rangeOf,
  readingOf,
  useHeld,
  useListsFigures,
  useMicroFits,
  useMinute,
  usePaneSize,
  useStateWindow,
  type Thresholds,
} from '../pane';

interface ValueTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // Decimals set on this pane. Wins over everything. Leave it unset and the
  // shared resolver decides (HA's display precision, then the unit, then the
  // size of the reading), see format/value.ts.
  precision?: number;
  thresholds?: Thresholds;
}

const BUCKETS = 96; // one per 15 minutes

// A state that starts with a digit is a machine string (a date, 3:45, a tag
// id) and reads as a value. Anything else is a word.
const isWord = (state: string) => !/^[-+]?\d/.test(state);

// The reference for a single-number pane (see CLAUDE.md, "Pane primitives").
export const ValueTile: FC<ValueTileProps> = ({ entityId, label, icon, precision, thresholds }) => {
  const display = useEntityDisplay(entityId);
  const env = useHassEnv();
  const { cls } = usePaneSize();
  const [open, setOpen] = useState(false);
  const { locale } = env;

  const reading = display.missing ? null : readingOf(display.entity, env, precision);
  // Only a date is written against the time of now, but the hook runs for all.
  const now = useMinute() - MINUTE_MS;
  const date = display.missing || reading ? null : dateStateOf(display.entity);
  const said =
    display.missing || reading || date
      ? null
      : stateText(display.entity, { formatEntityState: env.formatEntityState, language: locale?.language });
  const text = reading?.text ?? said?.text ?? formatWhen(date, { locale, now });
  const unit = reading?.unit ?? '';
  // Hooks run before the missing check, so they always run. An empty id reads
  // no history.
  const historyId = reading ? entityId : '';
  const points = useHistoryPoints(historyId, BUCKETS, DAY_MS);
  const day = useHistorySummary(historyId);
  const segments = useStateWindow(display.missing || reading ? '' : entityId);
  const strip = bandOf(thresholds) != null;
  const roomBeside = useMicroFits(text, unit, reading && !strip ? dayRangeLine(day, reading) : '');
  const listed = useListsFigures();
  const { held } = useHeld(display.entity, segments, locale);

  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;
  if (display.missing) return <MissingTile label={friendly} icon={icon} state={display.missing} />;
  const entity = display.entity;

  const modal = open && (
    <EntityDetailModal
      entityId={entityId}
      title={friendly}
      pill={joinUnitText(text, unit)}
      onClose={() => setOpen(false)}
    />
  );
  const frame = { entityId, label: friendly, icon, onClick: () => setOpen(true) };

  // The next alarm of a phone, a pickup day: how far off it is, and the date under it.
  if (date) {
    const day = formatDate(date, { locale, weekday: true, now });
    const clock = isDateOnly(date) ? '' : formatClock(date, { locale });
    const line = [day, text.includes(clock) ? '' : clock].filter(Boolean).join(', ');
    const short = clock || formatDate(date, { locale, now });
    const away = parseHaDate(date, locale).getTime() - now;
    const span = formatDuration(Math.abs(away), { locale });
    return (
      <>
        <BaseTile
          {...frame}
          primary={<StateWord text={text} short={{ text: short }} active />}
          context={<ContextLine>{line}</ContextLine>}
          attrs={
            isDateOnly(date) ? undefined : (
              <Stats items={[amountStat(away > 0 ? 'Time left' : 'Time since', span)]} />
            )
          }
        />
        {modal}
      </>
    );
  }

  if (!reading) {
    const word = isWord(entity.state);
    // An alarm panel that has been triggered is one here too. Only what somebody has to
    // see: the rest of a pane that shows a word is calm.
    const serious = said?.status === 'alarm' || said?.status === 'warn' ? said.status : 'idle';
    return (
      <>
        <BaseTile
          {...frame}
          status={serious}
          since={entity.last_changed}
          primary={word ? <StateWord text={text} active /> : <Hero value={text} />}
          context={held && <ContextLine>{`For ${held}`}</ContextLine>}
          flex={
            // One state from end to end is a solid bar, and the line above says it.
            word && segments.length > 1 && hasStateHistory(segments) ? (
              <StateHistory
                segments={segments}
                tone={(s) => (s === entity.state ? 'active' : 'rest')}
                word={(s) => stateText({ ...entity, state: s }).text}
                stats={[]}
              />
            ) : undefined
          }
        />
        {modal}
      </>
    );
  }

  const status: TileStatus = evaluateThresholds(reading.value, thresholds);
  const trend = {
    points,
    buckets: BUCKETS,
    windowMs: DAY_MS,
    format: reading.format,
    formatLimit: reading.formatLimit,
    thresholds,
    minSpan: minSpanFor(unit, reading.value),
  };
  // A pane that lists the day's figures says the change in the line under the
  // hero. Under a range strip that line is taken, so there the change is a fourth
  // figure, in the two sizes with room for one.
  const stats = dayStats(day, reading, locale, strip && (cls === 'XL' || cls === 'W'));

  return (
    <>
      <BaseTile
        {...frame}
        status={status}
        primary={<Hero value={text} shorter={reading.shorter} unit={unit} />}
        context={
          <NumberContext
            entity={entity}
            reading={reading}
            thresholds={thresholds}
            figures={listed && stats.length > 0}
          />
        }
        micro={roomBeside && hasTrend(points) ? <TrendSlot {...trend} micro /> : undefined}
        // The low and the high go under the plot only where nothing else in the
        // pane says them: when the line under the hero is a strip and no figures are listed.
        flex={
          hasTrend(points) ? (
            <TrendSlot {...trend} range={strip && !listed ? rangeOf(day, reading) : undefined} />
          ) : undefined
        }
        attrs={stats.length > 0 ? <Stats items={stats} /> : undefined}
      />
      {modal}
    </>
  );
};
