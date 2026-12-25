import type { FC, ReactNode } from 'react';
import { BaseTile, type TileStatus } from './BaseTile';
import { MissingTile } from './MissingTile';
import { DAY_MS, HOUR_MS, useEntity, useEntityDisplay, useHassEnv } from '../../hass';
import { describeMissing } from '../../format/missing';
import { formatClock, formatDate, formatDuration } from '../../format/time';
import { dateStateOf } from '../../format/entityDate';
import { calendarDate } from '../../format/zone';
import { ContextLine, Hero, StateWord, attrText, usePaneValue } from '../pane';
import { heroRoom } from '../pane/fit';
import { clockText, nextTarget, timeLeft, type Repeat, type TimeLeft } from './countdown';
import { fitLine } from '../pane/fitLine';
import { SpanHero } from './SpanHero';
import { useTime } from './useTime';
import { WeekGrid } from './WeekGrid';
import { weeksThatFit } from './weekRoom';
import { firstWeekday, weeksAround } from './weeks';

interface CountdownTileProps {
  // Either an entity (a date, a timestamp, or one with target_iso and repeat
  // attributes) or direct props.
  entityId?: string;
  label?: string;
  icon?: ReactNode;
  targetIso?: string;
  repeat?: Repeat;
}

const EVERY: Record<Repeat, string> = {
  none: '',
  daily: 'every day',
  weekly: 'every week',
  monthly: 'every month',
  yearly: 'every year',
};

const LeftHero: FC<{ left: TimeLeft; text: string }> = ({ left, text }) => {
  switch (left.kind) {
    case 'days':
      return <Hero value={String(left.days)} unit="days" />;
    case 'word':
      return <StateWord text={left.word} words={['Today', 'Tomorrow']} active />;
    case 'span':
      return <SpanHero text={text} />;
    case 'clock':
      return <Hero value={text} />;
    default:
      return left.days > 0 ? (
        <Hero value={String(left.days)} unit={left.days === 1 ? 'day ago' : 'days ago'} muted />
      ) : (
        <StateWord text="Passed" />
      );
  }
};

const Line: FC<{ pieces: readonly string[] }> = ({ pieces }) => {
  const line = usePaneValue((box) =>
    fitLine(pieces, heroRoom(box, { graphic: false, micro: false, split: true })),
  );
  return <ContextLine>{line}</ContextLine>;
};

export const CountdownTile: FC<CountdownTileProps> = ({
  entityId,
  label,
  icon,
  targetIso,
  repeat = 'none',
}) => {
  const display = useEntityDisplay(entityId);
  const entity = useEntity(entityId ?? '');
  const { locale } = useHassEnv();
  const weeks = usePaneValue(weeksThatFit);
  const friendly = label ?? (entity?.attributes.friendly_name as string | undefined) ?? 'Countdown';
  // Its own attribute, or the entity is a date itself: the next alarm of a phone, an
  // input_datetime.
  const iso =
    targetIso ?? (entity ? (attrText(entity, 'target_iso') ?? dateStateOf(entity) ?? undefined) : undefined);
  const attr = entity?.attributes.repeat;
  const mode = typeof attr === 'string' && attr in EVERY ? (attr as Repeat) : repeat;

  // It only counts seconds while it shows them.
  const minute = useTime(false).getTime();
  const near = iso ? nextTarget(iso, mode, minute, locale) : null;
  const soon = near != null && !near.allDay && near.at.getTime() - minute < HOUR_MS + 60_000;
  const now = Math.max(minute, useTime(soon && near.at.getTime() > minute).getTime());

  if (!iso) {
    // A pane pointed at an entity that is gone says so. One that never got a date
    // asks for it.
    const missing =
      entityId && display.missing
        ? display.missing
        : describeMissing('needs-setup', { line: 'No date set', action: 'Set a date' });
    return <MissingTile label={friendly} icon={icon} state={missing} />;
  }
  const target = nextTarget(iso, mode, now, locale);
  if (!target) {
    const state = describeMissing('needs-setup', { line: `${iso} is not a date`, action: 'Set a date' });
    return <MissingTile label={friendly} icon={icon} state={state} />;
  }

  const left = timeLeft(target, now, locale);
  const text =
    left.kind === 'span'
      ? formatDuration(left.ms, { locale })
      : left.kind === 'clock'
        ? clockText(left.ms)
        : '';
  // The year is news only when it is not the next one round.
  const far = Math.abs(target.at.getTime() - now) > 330 * DAY_MS;
  const pieces = [
    formatDate(target.at, { locale, weekday: true, year: far ? 'auto' : false }),
    target.allDay ? '' : formatClock(target.at, { locale }),
    EVERY[mode],
  ].filter(Boolean);
  // The last week, and a date that has gone by, are worth a glance. Nothing is
  // wrong, so it is brightness and never a color.
  const status: TileStatus = left.kind === 'days' && left.days >= 7 ? 'idle' : 'info';

  return (
    <BaseTile
      label={friendly}
      status={status}
      icon={icon}
      primary={<LeftHero left={left} text={text} />}
      context={<Line pieces={pieces} />}
      flex={
        // A date that has gone by has no place in the weeks ahead.
        weeks > 0 && left.kind !== 'past' ? (
          <WeekGrid
            weeks={weeksAround(
              calendarDate(now, locale),
              calendarDate(target.at.getTime(), locale),
              weeks,
              firstWeekday(locale),
            )}
            now={now}
            mark={target.at}
            locale={locale}
          />
        ) : undefined
      }
    />
  );
};
