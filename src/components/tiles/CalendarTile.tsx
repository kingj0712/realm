import { useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { MINUTE_MS, useEntityDisplay, useHassEnv } from '../../hass';
import { describeMissing } from '../../format/missing';
import { formatDate, formatDuration } from '../../format/time';
import { EntityDetailModal } from '../EntityDetailModal';
import { ContextLine, ListSlot, Stats, usePaneSize, usePaneValue, useMinute, type Stat } from '../pane';
import { heroRoom, lineWidth } from '../pane/fit';
import { dayOf, isOn, readAgenda, timeOf, whenLine, type AgendaEvent } from './agenda';
import { fitLine } from './fitLine';
import { SpanText } from './SpanHero';
import { useSlotSize } from './useSlotSize';

interface CalendarTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // At most this many events. Left out, as many as the pane has room for.
  max?: number;
}

// The title of the next event: the big thing on the pane, but a sentence and not
// a state, so natural case in whole steps. A step under
// the numerals of its class, like a state word.
const TITLE_STEPS = { short: [24, 20], regular: [32, 24, 20], tall: [44, 32, 24, 20] } as const;

const EventTitle: FC<{ children: string; split: boolean }> = ({ children, split }) => {
  const { h } = usePaneSize();
  // 0 = too long at any step. A regular row is as high as two lines of the smallest,
  // so there it wraps; in a short pane it ends in dots.
  const px = usePaneValue((box) => {
    const room = heroRoom(box, { graphic: false, micro: false, split });
    return TITLE_STEPS[h].find((s) => (lineWidth(children) * 1.04 * s) / 12 <= room) ?? 0;
  });
  return (
    <span
      className={`agenda__title${px === 0 && h !== 'short' ? ' is-long' : ''}${px === 44 ? ' is-tall' : ''}`}
      style={{ fontSize: `calc(${px || 20}px * var(--canvas-scale))` }}
      title={children}
    >
      {children}
    </span>
  );
};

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
  const all = readAgenda(attributes, now);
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
        primary={<EventTitle split={split}>{next.title}</EventTitle>}
        context={<ContextLine>{line}</ContextLine>}
        flex={split ? <Agenda events={rest} now={now} /> : undefined}
        attrs={listed && facts.length > 0 ? <Stats items={facts} as="rows" /> : undefined}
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
