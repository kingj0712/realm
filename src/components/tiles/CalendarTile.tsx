import { useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { MINUTE_MS, useEntityDisplay, useHassEnv } from '../../hass';
import { describeMissing } from '../../format/missing';
import { formatDate, formatDuration } from '../../format/time';
import { EntityDetailModal } from '../EntityDetailModal';
import {
  ContextLine,
  Headline,
  ListSlot,
  Stats,
  usePaneSize,
  usePaneValue,
  useMinute,
  type Stat,
} from '../pane';
import { GROUP_GAP, ROW_PX, heroRoom, lineWidth } from '../pane/fit';
import { dayOf, isOn, readAgenda, timeOf, whenLine, type AgendaEvent } from './agenda';
import { fitLine } from '../pane/fitLine';
import { SpanText } from './SpanHero';
import { useSlotSize } from './useSlotSize';
import { WeekGrid } from './WeekGrid';
import { weeksUnder } from './weekRoom';
import { firstWeekday, weeksAround } from './weeks';
import { calendarDate } from '../../format/zone';

// What stands under the three facts of a tall wide pane: the days the events are on.
const SHEET_WEEKS = 4;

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
    return { e, day, first: i === 0 || dayOf(events[i - 1], now, locale) !== day };
  });
  return (
    <div ref={ref} className="agenda">
      <ListSlot
        rows={rows}
        rowPx={stacked ? 40 : cls === 'W' || cls === 'M' ? 20 : 24}
        render={({ e, day, first }) =>
          stacked ? (
            <div key={e.key} className="agenda__pair">
              <span className="agenda__when">
                {day} {timeOf(e, locale)}
              </span>
              <span className="agenda__what">{e.title}</span>
            </div>
          ) : (
            <div key={e.key} className={`agenda__row${first ? ' is-first' : ''}`}>
              <span className="agenda__day">{first ? day : <span className="sr-only">{day}</span>}</span>
              <span className={`agenda__time${e.allDay ? ' is-text' : ''}`}>{timeOf(e, locale)}</span>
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
  const attributes = display.entity?.attributes ?? {};
  const all = readAgenda(attributes, now, locale);
  const events = max && max > 0 ? all.slice(0, max) : all;
  const [next, ...rest] = events;
  const split = rest.length > 0;
  // Alone in its pane, the event has room for all there is to know about it.
  const listed = cls === 'L' || cls === 'XL' || (!split && (cls === 'M' || cls === 'T'));
  // An address that does not fit is left out whole, here and in the line. The sheet
  // has it.
  const where = next?.where ?? '';
  const whereFits = usePaneValue(
    (box) => (lineWidth(where) * 14) / 12 + 56 <= heroRoom(box, { graphic: false, micro: false, split }),
  );
  // Under up to three facts and their gap.
  const sheet = usePaneValue((box) => weeksUnder(box, 3 * ROW_PX + GROUP_GAP, SHEET_WEEKS, true));
  const when = next ? whenLine(next, now, locale) : '';
  const line = usePaneValue((box) =>
    fitLine(
      where && !(listed && whereFits) ? [when, where] : [when],
      heroRoom(box, { graphic: false, micro: false, split }),
    ),
  );
  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;
  // A calendar with nothing in it says 'off', and one that was never on 'unknown':
  // both are an empty calendar and not a missing one.
  if (display.missing && display.missing.kind !== 'no-data') {
    return <MissingTile label={friendly} icon={icon} state={display.missing} ghost="rows" />;
  }

  if (!next) {
    const state = describeMissing('empty-collection', { line: 'No upcoming events' });
    return <MissingTile label={friendly} icon={icon} state={state} ghost="none" />;
  }

  const today = calendarDate(now, locale);
  const lasts = next.end && !next.allDay ? next.end.getTime() - next.start.getTime() : 0;
  const facts: Stat[] = [
    !isOn(next, now) && !next.allDay
      ? {
          label: 'Starts in',
          value: <SpanText>{formatDuration(next.start.getTime() - now, { locale })}</SpanText>,
        }
      : null,
    lasts > 0 ? { label: 'Lasts', value: <SpanText>{formatDuration(lasts, { locale })}</SpanText> } : null,
    where && whereFits ? { label: 'Where', value: where } : null,
  ].filter((s) => s != null);

  return (
    <>
      <BaseTile
        entityId={entityId}
        label={friendly}
        icon={icon}
        // The other sizes count what is left at the end of their list.
        meta={cls === 'S' && rest.length > 0 ? `${rest.length} more` : undefined}
        onClick={() => setOpen(true)}
        primary={<Headline split={split}>{next.title}</Headline>}
        context={<ContextLine>{line}</ContextLine>}
        flex={split ? <Agenda events={rest} now={now} /> : undefined}
        attrs={
          listed && facts.length > 0 ? (
            cls === 'XL' && split ? (
              <div className="agenda-side">
                <Stats items={facts} as="rows" />
                {sheet > 0 && (
                  <WeekGrid
                    low
                    weeks={weeksAround(today, today, sheet, firstWeekday(locale))}
                    now={now}
                    mark={events.map((e) => e.start)}
                    locale={locale}
                  />
                )}
              </div>
            ) : (
              <Stats items={facts} as="rows" />
            )
          ) : undefined
        }
      />
      {open && (
        <EntityDetailModal
          entityId={entityId}
          title={friendly}
          pill={`${all.length} ${all.length === 1 ? 'event' : 'events'}`}
          onClose={() => setOpen(false)}
        >
          <div className="agenda-detail">
            {all.map((e) => (
              <div key={e.key} className="agenda-detail__row">
                <span className="agenda-detail__day">{formatDate(e.start, { locale, weekday: true })}</span>
                <span className={`agenda-detail__time${e.allDay ? ' is-text' : ''}`}>
                  {timeOf(e, locale)}
                </span>
                <span className="agenda-detail__what">
                  {e.title}
                  {e.where && <span className="agenda-detail__where">{e.where}</span>}
                </span>
              </div>
            ))}
          </div>
        </EntityDetailModal>
      )}
    </>
  );
};
