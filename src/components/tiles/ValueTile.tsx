import { useState, type FC, type ReactNode } from 'react';
import { BaseTile, type TileStatus } from './BaseTile';
import { MissingTile } from './MissingTile';
import { DAY_MS, useEntityDisplay, useHassEnv, useHistoryPoints, useHistorySummary } from '../../hass';
import { EntityDetailModal } from '../EntityDetailModal';
import { stateText } from '../../format/stateText';
import { joinUnitText } from '../../format/value';
import {
  ContextLine,
  Hero,
  NumberContext,
  StateHistory,
  StateWord,
  Stats,
  TrendSlot,
  bandOf,
  dayRangeLine,
  dayStats,
  evaluateThresholds,
  hasStateHistory,
  hasTrend,
  minSpanFor,
  readingOf,
  useHeld,
  useListsFigures,
  useMicroFits,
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
  const text = display.missing
    ? ''
    : (reading?.text ??
      stateText(display.entity, { formatEntityState: env.formatEntityState, language: locale?.language })
        .text);
  const unit = reading?.unit ?? '';
  // Hooks run before the missing check, so they always run. An empty id reads
  // no history.
  const historyId = reading ? entityId : '';
  const points = useHistoryPoints(historyId, BUCKETS, DAY_MS);
  const day = useHistorySummary(historyId);
  const segments = useStateWindow(display.missing || reading ? '' : entityId);
  const strip = bandOf(thresholds) != null;
  const roomBeside = useMicroFits(text, unit, reading && !strip ? dayRangeLine(day, reading.format) : '');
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

  if (!reading) {
    const word = isWord(entity.state);
    return (
      <>
        <BaseTile
          {...frame}
          status="idle"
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
        // pane says them: at M, when the line under the hero is a strip.
        flex={
          hasTrend(points) ? (
            <TrendSlot {...trend} range={cls === 'M' && strip && stats.length > 0 ? day : undefined} />
          ) : undefined
        }
        attrs={stats.length > 0 ? <Stats items={stats} /> : undefined}
      />
      {modal}
    </>
  );
};
