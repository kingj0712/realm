import { useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { DAY_MS, useEntityDisplay, useHassEnv, useHistoryPhase, useHistoryPoints } from '../../hass';
import { notAvailable } from '../../format/missing';
import { formatDate } from '../../format/time';
import { formatNumber, joinUnitText, resolveDecimals } from '../../format/value';
import { EntityDetailModal } from '../EntityDetailModal';
import {
  ContextLine,
  Hero,
  NumberContext,
  Stats,
  TrendSlot,
  Vessel,
  daysLeftText,
  evaluateThresholds,
  hasTrend,
  limitsOf,
  LOW_MARKS,
  projectDepletion,
  readingOf,
  useMicroFits,
  useMinute,
  usePaneSize,
  usePaneValue,
  amountStat,
  type Reading,
  type Stat,
  type Thresholds,
} from '../pane';
import { parseCapacity, percentFactor } from './capacity';

interface TankTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // What the tank holds when full, as text ("275 gal"). With a number in it
  // the pane works out how much is left. A sensor that reports gallons and not
  // percent needs it.
  capacity?: string;
  // Level thresholds (in %). Left out, the marks of a tank that has to be filled. Null is
  // none at all: nobody orders rain. Where the sensor has gallons and nobody has said how
  // much a full one holds there is no percent, and they are gallons.
  warnBelow?: number | null;
  alarmBelow?: number | null;
}

// A month, four samples a day: long enough to see a delivery.
const WINDOW_MS = 30 * DAY_MS;
const BUCKETS = 120;
// The insets, the vessel and its gap, the well and the lane of its numbers, and 120px of
// plot (spec 7.3).
const PLOT_FROM = 24 + 112 + 40 + 120;

export const TankTile: FC<TankTileProps> = ({
  entityId,
  label,
  icon,
  capacity,
  warnBelow: ownWarn,
  alarmBelow: ownAlarm,
}) => {
  const warnBelow = ownWarn === undefined ? LOW_MARKS.warn : ownWarn;
  const alarmBelow = ownAlarm === undefined ? LOW_MARKS.alarm : ownAlarm;
  const display = useEntityDisplay(entityId);
  const env = useHassEnv();
  const { cls, h, w } = usePaneSize();
  const [open, setOpen] = useState(false);
  const now = useMinute();
  const recorded = useHistoryPoints(display.missing ? '' : entityId, BUCKETS, WINDOW_MS);
  const phase = useHistoryPhase(display.missing ? '' : entityId, WINDOW_MS);
  // The body of the pane, which the vessel fills: the frame takes 48px.
  const vesselH = usePaneValue((box) => Math.max(80, Math.floor(box.h) - 48));
  const roomForPlot = usePaneValue((box) => box.w >= PLOT_FROM);
  const raw = display.missing ? null : readingOf(display.entity, env);
  const full = parseCapacity(capacity, display.entity?.attributes.capacity_gal);
  const factor = raw && percentFactor(raw.unit, full);
  // The level and its history in percent, whatever the sensor reports.
  const points =
    factor == null || factor === 1 ? recorded : recorded.map((p) => ({ t: p.t, v: p.v * factor }));
  const level = raw && factor != null ? Math.min(100, Math.max(0, raw.value * factor)) : null;
  const roomBeside = useMicroFits(level == null ? '' : String(Math.round(level)), '%');

  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;
  if (display.missing) return <MissingTile label={friendly} icon={icon} state={display.missing} />;
  const entity = display.entity;
  const modal = (figures: readonly Stat[] = []) =>
    open && (
      <EntityDetailModal
        entityId={entityId}
        title={friendly}
        pill={raw ? joinUnitText(raw.text, raw.unit || '%') : undefined}
        windowMs={WINDOW_MS}
        figures={figures}
        onClose={() => setOpen(false)}
      />
    );
  const frame = { entityId, label: friendly, icon, onClick: () => setOpen(true) };
  if (!raw) {
    // A level that is not a number is a setup mistake. Say what came instead of
    // drawing an empty tank.
    return (
      <>
        <BaseTile
          {...frame}
          primary={<Hero value="--" muted />}
          context={<ContextLine>{entity.state}</ContextLine>}
        />
        {modal()}
      </>
    );
  }

  if (level == null) {
    // 129 gallons in a tank nobody told us the size of. True, but not a level.
    // Notes to self: the limits somebody gave are about that number, and it was an alarm
    // that went quiet when they were not checked. The usual marks are percent, so they say
    // nothing about it.
    const limits: Thresholds = {
      warn: { lt: ownWarn ?? undefined },
      alarm: { lt: ownAlarm ?? undefined },
      inclusive: true,
    };
    return (
      <>
        <BaseTile
          {...frame}
          status={evaluateThresholds(raw.value, limits)}
          primary={<Hero value={raw.text} shorter={raw.shorter} unit={raw.unit} />}
          context={<NumberContext entity={entity} reading={raw} thresholds={limits} />}
        />
        {modal()}
      </>
    );
  }

  const percent = factor === 1 ? raw.format : (v: number) => formatNumber(v, 0, env.locale);
  const reading: Reading = {
    ...raw,
    value: level,
    text: percent(level),
    shorter: [],
    unit: '%',
    format: percent,
    formatLimit: (v) => formatNumber(v, Number.isInteger(v) ? 0 : 1, env.locale),
  };
  // At or under, not under: a tank that reads exactly 25 is low.
  const thresholds: Thresholds = {
    warn: { lt: warnBelow ?? undefined },
    alarm: { lt: alarmBelow ?? undefined },
    inclusive: true,
  };
  const verdict = evaluateThresholds(level, thresholds);

  // Whole units for a tank of a hundred or more, a decimal for a small one and
  // for a day's use. Decided by the size of the tank, so the figure does not
  // grow a decimal as it runs down past 100.
  const amount = (pct: number, reference: number, id: string) =>
    formatNumber(
      ((full?.amount ?? 0) * pct) / 100,
      resolveDecimals({ key: `${entityId}|${id}`, unit: full?.unit, reference }),
      env.locale,
    );
  const inTank = full && amount(level, full.amount, 'left');
  const volume = full && `${inTank} of ${formatNumber(full.amount, 0, env.locale)} ${full.unit}`;

  const left = projectDepletion(points, level);
  // One line, and the same one from the beginning: a strip with the limits stood here until
  // the month was in, and then the days that are left. From regular height up the glass
  // beside the number has both marks, so there the strip never says anything new.
  const glass = h !== 'short';
  const context =
    phase === 'waiting' ? (
      <ContextLine>{'\u00a0'}</ContextLine>
    ) : left ? (
      <ContextLine>{`${daysLeftText(left.days)} left`}</ContextLine>
    ) : volume && w === 'narrow' ? (
      <ContextLine>{volume}</ContextLine>
    ) : phase === 'error' ? (
      <ContextLine>{notAvailable('History')}</ContextLine>
    ) : !glass ? (
      <NumberContext entity={entity} reading={reading} thresholds={thresholds} />
    ) : (
      // What it lost since yesterday. In percent, so only for a sensor that has them.
      factor === 1 && <NumberContext entity={entity} reading={reading} figures />
    );

  // What the arithmetic is good for: how fast it goes and how long until the
  // mark on the glass. No history, no figures.
  const use: Stat[] = [];
  if (left && full) {
    const aDay = (full.amount * left.perDay) / 100;
    use.push({ label: 'Use', value: amount(left.perDay, aDay, 'use'), unit: `${full.unit}/day` });
  }
  if (left && !full)
    use.push({ label: 'Use', value: formatNumber(left.perDay, 1, env.locale), unit: '%/day' });
  // The line under the number, for the window, which has none.
  const lasts = left ? [amountStat('Lasts', daysLeftText(left.days))] : [];
  const lowIn =
    left && warnBelow != null && level > warnBelow
      ? amountStat('Low in', daysLeftText((level - warnBelow) / left.perDay))
      : null;
  const empty: Stat | null =
    left && left.days < 365
      ? {
          label: 'Empty',
          value: `~${formatDate(now + left.days * DAY_MS, { locale: env.locale, year: false })}`,
        }
      : null;
  // On a phone the header has no room for the volume, so it is a figure. Without
  // an estimate it is the line under the hero already.
  const volumeLeft: Stat | null =
    left && full && inTank ? { label: 'Left', value: inTank, unit: full.unit } : null;
  // The order counts: a regular phone pane has room for the first two. Once the
  // tank IS low, "low in" is gone and what is left of it moves up.
  const more = w === 'narrow' ? [lowIn, volumeLeft, lowIn ? null : empty] : [lowIn, empty];
  const stats = [...use, ...more.filter((s) => s != null)];

  const trend = {
    points,
    buckets: BUCKETS,
    windowMs: WINDOW_MS,
    format: reading.format,
    thresholds,
    // The scale of the glass beside it, so the 25 is the same 25.
    scale: { min: 0, max: 100 },
  };
  // Beside the vessel of a small laptop pane 70px are left, and a month of slow burning
  // is a cliff in there. How much a day and how long until it is low says more.
  const roomForTrend = roomForPlot || stats.length === 0;
  return (
    <>
      <BaseTile
        {...frame}
        status={verdict}
        meta={volume}
        graphic={
          <Vessel
            level={level}
            tone={verdict === 'warn' || verdict === 'alarm' ? verdict : 'normal'}
            limits={limitsOf(thresholds)}
            height={vesselH}
            detail={w === 'narrow' ? 'slim' : h === 'tall' ? 'fine' : 'plain'}
          />
        }
        primary={<Hero value={reading.text} unit="%" />}
        context={context}
        micro={roomBeside && hasTrend(points) ? <TrendSlot {...trend} micro /> : undefined}
        // Beside the vessel a phone half pane has 87px left. That is no chart,
        // but it is two or three figures.
        flex={
          w === 'narrow' || !roomForTrend ? undefined : hasTrend(points) ? (
            <TrendSlot {...trend} />
          ) : phase === 'waiting' ? (
            <div className="chart-first" />
          ) : undefined
        }
        attrs={
          stats.length > 0 ? (
            // Rows only where the column is one cell wide. Across a 12 column strip
            // a row puts its value 600px from its label.
            <Stats items={stats} as={cls === 'XL' || cls === 'W' || w === 'narrow' ? 'cells' : 'rows'} />
          ) : undefined
        }
      />
      {modal([...lasts, ...use, ...[lowIn, empty].filter((s) => s != null)])}
    </>
  );
};
