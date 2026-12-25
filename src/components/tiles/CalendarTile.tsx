import { useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import {
  MINUTE_MS,
  ownEntries,
  toAgenda,
  useAgenda,
  useEntityDisplay,
  useHassEnv,
  type AgendaEvent,
} from '../../hass';
import { describeMissing, notAvailable } from '../../format/missing';
import { formatClock, formatDate, formatDuration } from '../../format/time';
import { EntityDetailModal } from '../EntityDetailModal';
import {
  ContextLine,
  Headline,
  ListSlot,
  Stats,
  useListsFigures,
  usePaneSize,
  usePaneValue,
  useRoomFor,
  useMinute,
  type Stat,
} from '../pane';
import { GROUP_GAP, ROW_PX, heroRoom, lineWidth } from '../pane/fit';
import {
  dayOf,
  daysOn,
  inPaneOrder,
  isLong,
  isOn,
  isSoon,
  isUnsure,
  moreToday,
  nightsOf,
  overText,
  timeOf,
  whenLine,
} from './agenda';
import { SpanText } from './SpanHero';
import { useSlotSize } from './useSlotSize';
import { WeekGrid } from './WeekGrid';
import { weeksUnder } from './weekRoom';
import { firstWeekday, weeksAround } from './weeks';
import { calendarDate, dayStart } from '../../format/zone';

// What stands under the three facts of a tall wide pane: the days the events are on.
const SHEET_WEEKS = 4;
// The narrowest column of lines in a strip of 12 columns. Two events and "+8 more" stood in
// one of them, beside 600px of nothing.
const AGENDA_COLUMN = 280;

interface CalendarTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // At most this many events. Left out, as many as the pane has room for.
  max?: number;
}

// The rest of the calendar, a line per event. The day is printed once for all of
// its events, so the days stand out as groups without a heading of their own and
// "+N more" still counts events. Under 280px the day and the time go over the
// title instead.
const Agenda: FC<{ events: readonly AgendaEvent[]; now: number }> = ({ events, now }) => {
  const { locale } = useHassEnv();
  const { cls } = usePaneSize();
  const [ref, size] = useSlotSize();
  const stacked = size != null && size.w < 280;
  const rows = events.map((e, i) => {
    const day = dayOf(e, now, locale);
    return {
      e,
      day,
      time: timeOf(e, now, locale),
      first: i === 0 || dayOf(events[i - 1], now, locale) !== day,
    };
  });
  return (
    <div ref={ref} className="agenda">
      <ListSlot
        rows={rows}
        rowPx={stacked ? 40 : cls === 'W' || cls === 'M' ? 20 : 24}
        columnPx={cls === 'W' ? AGENDA_COLUMN : undefined}
        render={({ e, day, time, first }, _, opens) =>
          stacked ? (
            <div key={e.key} className="agenda__pair">
              <span className="agenda__when">{overText(e, now, locale)}</span>
              <span className="agenda__what">{e.title}</span>
            </div>
          ) : (
            <div key={e.key} className={`agenda__row${first ? ' is-first' : ''}`}>
              <span className="agenda__day">
                {first || opens ? day : <span className="sr-only">{day}</span>}
              </span>
              <span className={`agenda__time${/^\d/.test(time) ? '' : ' is-text'}`}>{time}</span>
              <span className="agenda__what" title={e.title}>
                {e.title}
              </span>
            </div>
          )
        }
      />
    </div>
  );
};

export const CalendarTile: FC<CalendarTileProps> = ({ entityId, label, icon, max }) => {
  const display = useEntityDisplay(entityId);
  const { locale } = useHassEnv();
  const { cls } = usePaneSize();
  const [open, setOpen] = useState(false);
  const now = useMinute() - MINUTE_MS;
  const agenda = useAgenda(entityId, now);
  // The entity itself knows the event that is on or comes next. Until the list is there
  // the pane has that one, and also when it is further off than the four weeks of the
  // list. A holiday that has been on for days gives way to whatever else is today, and
  // who that is nobody knows yet: then nothing is said for a moment.
  const own = toAgenda(ownEntries(display.entity?.attributes ?? {}), now, locale);
  const known = agenda.phase === 'waiting' ? own.filter((e) => !isUnsure(e, now, locale)) : own;
  const all = agenda.data?.length ? agenda.data : known;
  const ordered = inPaneOrder(all, now, locale);
  const events = max && max > 0 ? ordered.slice(0, max) : ordered;
  const [next, ...rest] = events;
  // The list has its place before it is there, or the first event changes its size when
  // the others come.
  const coming = agenda.phase === 'waiting' || agenda.phase === 'error';
  const split = rest.length > 0 || (coming && max !== 1);
  // Alone in its pane, the event has room for all there is to know about it.
  // All three facts or none: the place is one of them, and in a pane without the height
  // it goes in the line. Not in a strip of 12 columns either, where a fact and its value
  // stood 450px apart.
  const listsFacts = useListsFigures();
  const roomForFacts = useRoomFor(3 * ROW_PX);
  const listed = cls === 'M' || cls === 'T' ? !split && roomForFacts : cls !== 'W' && listsFacts;
  // An address that does not fit is left out whole, here and in the line. The sheet
  // has it.
  const where = next?.where ?? '';
  const whereFits = usePaneValue(
    (box) => (lineWidth(where) * 14) / 12 + 56 <= heroRoom(box, { graphic: false, micro: false, split }),
  );
  // Under up to three facts and their gap.
  const sheet = usePaneValue((box) => weeksUnder(box, 3 * ROW_PX + GROUP_GAP, SHEET_WEEKS, true));
  const when = next ? whenLine(next, now, locale) : '';
  // Alone in the pane it goes among the facts, and that is not known at first.
  const wants = where !== '' && !(listed && whereFits) && agenda.phase !== 'waiting';
  const inLine = usePaneValue(
    (box) =>
      wants && lineWidth(`${when}, ${where}`) <= heroRoom(box, { graphic: false, micro: false, split }),
  );
  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;
  // A calendar with nothing in it says 'off', and one that was never on 'unknown':
  // both are an empty calendar and not a missing one.
  if (display.missing && display.missing.kind !== 'no-data') {
    return <MissingTile label={friendly} icon={icon} state={display.missing} ghost="rows" />;
  }

  if (!next) {
    // Nothing is said until somebody has said it: "No upcoming events" that turns into
    // three of them a moment later was never true.
    if (agenda.phase === 'waiting' || agenda.phase === 'none') {
      return <BaseTile entityId={entityId} label={friendly} icon={icon} primary={null} />;
    }
    const state = describeMissing('empty-collection', {
      line: agenda.phase === 'error' ? notAvailable('Events') : 'No upcoming events',
    });
    return <MissingTile label={friendly} icon={icon} state={state} ghost="none" />;
  }

  const more = moreToday(rest, now, locale);
  const today = calendarDate(now, locale);
  // Within four weeks a day needs no year.
  const date = (ms: number) => formatDate(ms, { locale, weekday: true, year: false });
  const span = (label: string, ms: number): Stat => ({
    label,
    value: <SpanText>{formatDuration(ms, { locale })}</SpanText>,
  });
  const [start, end] = [next.start.getTime(), next.end?.getTime() ?? 0];
  // Of one that is on, somebody wants to know when it is over and not how long it was.
  const facts: Stat[] = [
    !isOn(next, now) && !next.allDay ? span('Starts in', start - now) : null,
    next.allDay || end <= start
      ? null
      : isOn(next, now)
        ? span('Ends in', end - now)
        : span('Lasts', end - start),
    where && whereFits ? { label: 'Where', value: where, isWord: true } : null,
  ].filter((s) => s != null);

  const figures = facts.length > 0 ? <Stats items={facts} as="rows" /> : null;
  const side =
    cls === 'XL' && split && sheet > 0 ? (
      <div className="agenda-side">
        {figures}
        <WeekGrid
          low
          weeks={weeksAround(today, today, sheet, firstWeekday(locale))}
          now={now}
          // Where something begins. The two weeks of a holiday were one blue band, with the
          // birthday somewhere in it.
          mark={events.filter((e) => !isLong(e, locale) || !isOn(e, now)).map((e) => new Date(e.start))}
          span={events.filter((e) => isLong(e, locale)).flatMap((e) => daysOn(e, now, locale))}
          locale={locale}
        />
      </div>
    ) : (
      (listed && figures) || undefined
    );

  return (
    <>
      <BaseTile
        entityId={entityId}
        label={friendly}
        icon={icon}
        // Whether that was it for today. How many there are in four weeks is a number about
        // nothing, and beside the list of another pane it looked wrong.
        meta={cls === 'S' && more > 0 ? `${more} more today` : undefined}
        onClick={() => setOpen(true)}
        primary={<Headline split={split}>{next.title}</Headline>}
        context={<ContextLine words={inLine ? where : undefined}>{when}</ContextLine>}
        flex={
          !split ? undefined : rest.length > 0 ? (
            <Agenda events={rest} now={now} />
          ) : (
            <div className="agenda">
              {agenda.phase === 'error' && <span className="slot-note">{notAvailable('Later events')}</span>}
            </div>
          )
        }
        attrs={side}
      />
      {open && (
        <EntityDetailModal
          entityId={entityId}
          title={friendly}
          // Not a count of what has not come yet.
          pill={agenda.data ? `${all.length} ${all.length === 1 ? 'event' : 'events'}` : undefined}
          onClose={() => setOpen(false)}
        >
          <div className="agenda-detail">
            {ordered.map((e) => (
              <div key={e.key} className="agenda-detail__row">
                <span className="agenda-detail__day">
                  {!isLong(e, locale) && isSoon(e, now, locale)
                    ? dayOf(e, now, locale)
                    : date(e.start.getTime())}{' '}
                  {nightsOf(e, locale) > 0 && (
                    <span className="agenda-detail__until">
                      to {date(dayStart(e.start.getTime(), nightsOf(e, locale), locale))}
                    </span>
                  )}
                </span>
                <span className={`agenda-detail__time${e.allDay ? ' is-text' : ''}`}>
                  {e.allDay ? 'All day' : formatClock(e.start, { locale })}
                </span>
                <span className="agenda-detail__what">
                  {e.title}
                  {e.where && <span className="agenda-detail__where">{e.where}</span>}
                </span>
              </div>
            ))}
            {agenda.phase === 'error' && <span className="slot-note">{notAvailable('Later events')}</span>}
          </div>
        </EntityDetailModal>
      )}
    </>
  );
};
