import { useState, type FC, type ReactNode } from 'react';
import { mdiBatteryHigh, mdiHome, mdiTransmissionTower, mdiWeatherSunny } from '@mdi/js';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { MixBar } from './PowerMix';
import { flowFits, flowGeometry, flowSeconds, pipeWidth } from './flowGeometry';
import { knowsMix, mixOf, mixText, powerFormat, type PowerFormat } from './powerRoles';
import { readSankey, wattsPer, type SankeyNodeSpec } from './sankeyInput';
import {
  DAY_MS,
  useClassifier,
  useEntities,
  useEntityDisplay,
  useHassEnv,
  useHistoryPoints,
  useHistorySummary,
} from '../../hass';
import { parseNumber } from '../../format/value';
import { EntityDetailModal } from '../EntityDetailModal';
import { Icon } from '../Icon';
import { paneSizeFor } from '../../layout/paneSize';
import {
  ContextLine,
  Hero,
  StatusGlyph,
  Stats,
  TrendSlot,
  dayStats,
  hasTrend,
  minSpanFor,
  readingOf,
  usePaneSize,
  usePaneValue,
} from '../pane';
import { lineWidth, numeralWidth, roomUnderLead } from '../pane/fit';

interface EnergyFlowTileProps {
  label?: string;
  icon?: ReactNode;
  // Positive is power coming in from the grid, negative is export.
  gridEntityId: string;
  solarEntityId?: string;
  // Positive is the battery feeding the house, negative is charging.
  batteryEntityId?: string;
  homeEntityId: string;
}

type SourceRole = 'solar' | 'grid' | 'battery';

const ICONS: Record<SourceRole, string> = {
  solar: mdiWeatherSunny,
  grid: mdiTransmissionTower,
  battery: mdiBatteryHigh,
};
const NAMES: Record<SourceRole, string> = { solar: 'Solar', grid: 'Grid', battery: 'Battery' };
// What it is doing, in words: into the house, and out of it.
const WORDS: Record<SourceRole, [into: string, out: string]> = {
  solar: ['Producing', 'Drawing'],
  grid: ['Importing', 'Exporting'],
  battery: ['Discharging', 'Charging'],
};

interface Flow {
  role: SourceRole;
  entityId: string;
  value: number;
  // Into the house, or out of it.
  into: boolean;
  // Under 50 W is a meter that never reads quite zero, not a flow.
  idle: boolean;
  // It gives no reading, and this is why: Offline, Not found.
  silent?: string;
}

const BUCKETS = 96;

// What the house uses now and where it comes from. The number is home use; the
// diagram beside or under it is the sources, a pipe each, running the way the
// power runs.
export const EnergyFlowTile: FC<EnergyFlowTileProps> = ({
  label = 'Energy',
  icon,
  gridEntityId,
  solarEntityId,
  batteryEntityId,
  homeEntityId,
}) => {
  const home = useEntityDisplay(homeEntityId);
  const env = useHassEnv();
  const { locale } = env;
  const { cls, w } = usePaneSize();
  const classify = useClassifier();
  const [open, setOpen] = useState(false);
  const specs = [
    { role: 'solar' as const, entityId: solarEntityId },
    { role: 'grid' as const, entityId: gridEntityId },
    { role: 'battery' as const, entityId: batteryEntityId },
  ].filter((s): s is { role: SourceRole; entityId: string } => !!s.entityId);
  const entities = useEntities([...specs.map((s) => s.entityId), homeEntityId]);
  const points = useHistoryPoints(home.missing ? '' : homeEntityId, BUCKETS, DAY_MS);
  const day = useHistorySummary(home.missing ? '' : homeEntityId);
  const roomForPipes = usePaneValue((box) => flowFits(Number(diagramBox(box).split('|')[1]), specs.length));

  if (home.missing) return <MissingTile label={label} icon={icon} state={home.missing} />;
  const own = readingOf(home.entity, env);

  // A source with no reading has its box and no pipe, and it is not a zero: a house
  // whose grid meter has gone does not run on the sun alone.
  const placed = specs.map((s, i) => ({ ...s, entity: entities[i] }));
  const known = placed.filter((s) => parseNumber(s.entity?.state) != null);
  const node = (role: string, entityId: string): SankeyNodeSpec => ({ entityId, label: role });
  // The same reader as the Sankey pane: one unit for all of them, and a negative
  // reading is power going the other way.
  const input = readSankey(
    [node('home', homeEntityId)],
    known.map((s) => node(s.role, s.entityId)),
    [home.entity, ...known.map((s) => s.entity)],
  );
  const { unit } = input;
  const all = [...input.sources, ...input.consumers];
  const used = all.find((n) => n.label === 'home')?.value ?? 0;
  const watts = wattsPer(unit);
  const flows: Flow[] = placed.map(({ role, entityId, entity }) => {
    const value = all.find((n) => n.label === role)?.value ?? 0;
    const reads = parseNumber(entity?.state) != null;
    return {
      role,
      entityId,
      value,
      into: (parseNumber(entity?.state) ?? 0) >= 0,
      idle: !reads || (watts != null ? value * watts < 50 : value === 0),
      silent: reads ? undefined : (classify(entityId, entity).missing?.pill ?? 'No data'),
    };
  });
  const parts = mixOf(
    flows
      .filter((f) => f.into && !f.idle)
      .map((f) => ({ entityId: f.role, label: f.role, role: f.role, value: f.value, unit })),
  );
  const format = powerFormat(homeEntityId, unit, used, locale);

  const mixed = knowsMix(
    parts,
    used,
    flows.some((f) => f.silent),
  );
  const mix = mixed ? mixText(parts, w === 'narrow' ? 1 : 3) : '';
  const line = mix ? `Home use, ${mix}` : 'Home use';

  // Home's own day, printed in the unit the pane uses.
  const factor = own && own.unit !== unit && watts != null ? (wattsPer(own.unit) ?? 0) / watts : own ? 1 : 0;
  const scaled = factor === 1 ? points : points.map((p) => ({ t: p.t, v: p.v * factor }));
  const printed = own && { ...own, value: used, unit, format: format.num, formatLimit: format.num };
  const scaledDay = day && {
    ...day,
    hi: day.hi * factor,
    lo: day.lo * factor,
    mean: day.mean * factor,
    first: day.first * factor,
  };
  const stats = printed && factor > 0 ? dayStats(scaledDay, printed, locale, false) : [];
  const figures = stats.length > 0 ? <Stats items={stats} /> : undefined;

  return (
    <>
      <BaseTile
        entityId={homeEntityId}
        label={label}
        icon={icon}
        onClick={() => setOpen(true)}
        primary={<Hero value={format.num(used)} unit={unit} />}
        context={
          <>
            <ContextLine>{line}</ContextLine>
            {cls === 'S' && mixed && parts.length > 0 && <MixBar parts={parts} />}
          </>
        }
        flex={
          known.length === 0 ? undefined : roomForPipes ? (
            <FlowDiagram flows={flows} format={format} />
          ) : mixed && parts.length > 0 ? (
            <MixBar parts={parts} />
          ) : undefined
        }
        attrs={
          cls === 'XL' && printed && factor > 0 && hasTrend(points) ? (
            // The height beside a tall diagram is the house's own day.
            <div className="flow-home-day">
              <TrendSlot
                points={scaled}
                buckets={BUCKETS}
                windowMs={DAY_MS}
                format={format.num}
                minSpan={minSpanFor(unit, used)}
                zero
              />
              {stats.length > 0 && <Stats items={stats} as="rows" />}
            </div>
          ) : (
            figures
          )
        }
      />
      {open && (
        <EntityDetailModal
          entityId={homeEntityId}
          title="Home use"
          pill={format.text(used)}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
};

// The box the diagram gets, as "w|h": the same arithmetic as the slots of pane.css.
function diagramBox(box: { w: number; h: number }): string {
  const { cls } = paneSizeFor(box.w, box.h);
  const body = box.w - 24;
  if (cls === 'W') return `${Math.min(448, body - 216)}|${box.h - 40}`;
  if (cls === 'L' || cls === 'XL') return `${body - 216}|${box.h - 48}`;
  // T keeps a row of figures under it, or three lines of them on a phone.
  const under = cls === 'T' ? (box.w < 200 ? 76 : 56) : 0;
  return `${body}|${Math.max(28, roomUnderLead(box) - under)}`;
}

const wordOf = (f: Flow) => f.silent ?? (f.idle ? 'Idle' : WORDS[f.role][f.into ? 0 : 1]);

// Icon, name and word on one line of a box? "Battery" and "Discharging" are 150px.
const fits = (f: Flow, boxW: number) =>
  lineWidth(NAMES[f.role].toUpperCase()) * 1.15 + lineWidth(wordOf(f)) + 48 <= boxW;

// The width of .flow__day in charts.css.
const DAY_PX = 92;

const NodeDay: FC<{ entityId: string; format: PowerFormat }> = ({ entityId, format }) => {
  const points = useHistoryPoints(entityId, 48, DAY_MS);
  return hasTrend(points) ? (
    <span className="flow__day">
      <TrendSlot points={points} buckets={48} windowMs={DAY_MS} format={format.num} minSpan={0.5} micro />
    </span>
  ) : null;
};

const FlowDiagram: FC<{ flows: readonly Flow[]; format: PowerFormat }> = ({ flows, format }) => {
  const [w, h] = usePaneValue(diagramBox).split('|').map(Number);
  const g = flowGeometry({ w, h }, flows.length);
  // Name and number, and nothing else, in a box of a small pane. The hero says the
  // unit.
  const compact = g.boxW < 130;
  // Its day, where every box is high enough for one and has the width beside its value.
  const valueW = (f: Flow) => numeralWidth(format.num(f.value).length, format.unit, 'min', 'short');
  const withDay = !compact && g.boxH >= 72 && flows.every((f) => valueW(f) + DAY_PX + 24 <= g.boxW);
  // All of them say what they do, or none: one box with a word among three reads as the
  // only one that does something.
  const worded = g.twoLine && flows.every((f) => fits(f, g.boxW));
  const moving = flows.reduce((sum, f) => sum + f.value, 0);
  const share = (f: Flow) => (moving > 0 ? f.value / moving : 0);
  return (
    <div className="flow" style={{ width: w, height: h }}>
      <svg className="flow__pipes" width={w} height={h} aria-hidden>
        {flows.map((f, i) => {
          const { path, mid } = g.places[i];
          if (f.idle) return <path key={f.role} className="flow__idle" d={path} />;
          const wide = pipeWidth(share(f), g.boxH);
          return (
            <g key={f.role} className={`flow__pipe power--${f.role}`}>
              <path className="flow__bed" d={path} strokeWidth={wide} />
              <path
                className={`flow__dash${f.into ? '' : ' flow__dash--out'}`}
                d={path}
                style={{ animationDuration: `${flowSeconds(share(f))}s` }}
              />
              {/* Which way, also when nothing moves on this screen. */}
              <path
                className="flow__arrow"
                d="M-5,-6L6,0L-5,6Z"
                transform={`translate(${mid.x} ${mid.y}) rotate(${f.into ? mid.angle : mid.angle + 180})`}
              />
            </g>
          );
        })}
      </svg>
      <div className="flow__home" style={{ width: g.homeW }}>
        <span className="sr-only">Home</span>
        <Icon path={mdiHome} size={g.homeW < 32 ? 16 : 20} />
      </div>
      {flows.map((f, i) => (
        <div
          key={f.role}
          className={`flow__node${g.twoLine ? ' flow__node--two' : ''} power--${f.role}`}
          style={{ left: g.boxX, top: g.places[i].y, width: g.boxW, height: g.boxH }}
        >
          {!compact && (
            <span className="flow__icon">
              <Icon path={ICONS[f.role]} size={16} />
            </span>
          )}
          <span className="flow__name">{NAMES[f.role]}</span>
          <span className="flow__value">
            {f.silent ? (
              <StatusGlyph kind="offline" size={14} />
            ) : (
              <>
                {format.num(f.value)}
                {!compact && <span className="unit">{format.unit}</span>}
              </>
            )}
          </span>
          {withDay && <NodeDay entityId={f.entityId} format={format} />}
          <span className={worded ? 'flow__word' : 'sr-only'}>{wordOf(f)}</span>
        </div>
      ))}
    </div>
  );
};
