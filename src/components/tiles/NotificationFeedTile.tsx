import { useEffect, useRef, useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { TileModal } from './TileModal';
import {
  FEED_COLUMN_PX,
  byDay,
  clockText,
  glyphOf,
  isDay,
  isOver,
  lastDay,
  leadOf,
  planFeed,
  readFeedPlan,
  stillText,
  weightOf,
  whenText,
  type FeedLine,
  type FeedPlan,
} from './feed';
import {
  DAY_MS,
  MINUTE_MS,
  readItems,
  useEntityDisplay,
  useHassEnv,
  useHouseEvents,
  useNotificationSource,
  type FeedEvent,
} from '../../hass';
import { describeMissing, notAvailable } from '../../format/missing';
import { capital } from '../../format/text';
import { formatClock, uses12HourClock } from '../../format/time';
import { pickRows } from '../pane/rows';
import {
  Button,
  ContextLine,
  Headline,
  ListSlot,
  RequestLine,
  StatusGlyph,
  isAsked,
  isPending,
  useCommand,
  useMinute,
  usePaneSize,
  usePaneValue,
  type Command,
} from '../pane';

interface NotificationFeedTileProps {
  // A sensor with a log of its own in `items`, and then nothing else is shown. Left out,
  // the pane has the notifications of Home Assistant and what happened to `entityIds`.
  entityId?: string;
  // Left out: the doors, locks and detectors of the house.
  entityIds?: string[];
  label?: string;
  icon?: ReactNode;
  // At most this many. Left out, as many as the pane has room for.
  max?: number;
}

// Nothing serious is a small dim dot: the eye runs down the column and stops at the marks.
const Mark: FC<{ event: FeedEvent }> = ({ event }) => {
  const glyph = glyphOf(event);
  return (
    <span className="feed__mark">
      {glyph ? <StatusGlyph kind={glyph} size={14} /> : <span className="feed__dot" />}
    </span>
  );
};

// When, how serious, what.
const Line: FC<{ line: FeedLine; time: FeedPlan['time'] }> = ({ line, time: place }) => {
  const { locale } = useHassEnv();
  if (isDay(line)) return <div className="feed__day">{line.day}</div>;
  const { event } = line;
  const mark = <Mark event={event} />;
  const over = isOver(event) ? ' is-over' : '';
  const time = <span className="feed__time">{clockText(event, locale)}</span>;
  const text = (
    <span className="feed__text" title={event.text}>
      {event.text}
    </span>
  );
  return place === 'over' ? (
    <div className={`feed__pair${over}`}>
      {mark}
      <span className="feed__both">
        {time}
        {text}
      </span>
    </div>
  ) : (
    <div className={`feed__row${place === 'none' ? ' feed__row--slim' : ''}${over}`}>
      {place === 'beside' && time}
      {mark}
      {text}
    </div>
  );
};

interface EntryProps {
  event: FeedEvent;
  now: number;
  command: Command;
  onDismiss?: (event: FeedEvent) => void;
}

// The same in the window, where there is room for all of it.
const Entry: FC<EntryProps> = ({ event, now, command, onDismiss }) => {
  const { locale } = useHassEnv();
  const { notification, from, text } = event;
  const first = notification?.title || notification?.message || text;
  const clock = clockText(event, locale);
  const began = from == null ? '' : formatClock(from, { locale });
  const facts = [...stillText(event, now, locale), began && began !== clock ? `first at ${began}` : ''];
  const more = notification?.title ? notification.message : capital(facts.filter(Boolean).join(', '));
  return (
    <div className={`feed__row${isOver(event) ? ' is-over' : ''}`}>
      <span className="feed__time">{clock}</span>
      <Mark event={event} />
      <span className="feed__text">
        {first}
        {more && <span className="feed__more">{more}</span>}
      </span>
      {notification && onDismiss && (
        <Button
          label="Dismiss"
          name={`Dismiss, ${first}`}
          asked={isAsked(command, notification.id)}
          pending={isPending(command, notification.id)}
          onPress={() => onDismiss(event)}
        />
      )}
    </div>
  );
};

// A tick for everything that happened in the last day, where it happened. Something that
// happened again and again is a stretch, and so is an alarm: until it was over, or up to now.
const DayTicks: FC<{ events: readonly FeedEvent[]; now: number }> = ({ events, now }) => {
  const share = (at: number) => Math.min(100, Math.max(0, 100 - ((now - at) / DAY_MS) * 100));
  return (
    <div className="feed-day" aria-hidden>
      <div className="feed-day__track">
        {[...events]
          // The serious ones last, on top of what happened in the same minutes.
          .sort((a, b) => Number(a.level !== 'info') - Number(b.level !== 'info'))
          .map((e) => {
            const [from, to] = [e.from ?? e.at!, e.until === null ? now : (e.until ?? e.at!)];
            const width = share(to) - share(from);
            return (
              <span
                key={e.key}
                className={`feed-day__tick feed-day__tick--${e.level}`}
                style={{ left: `${share(from)}%`, minWidth: width > 0 ? `${width}%` : undefined }}
              />
            );
          })}
      </div>
      <div className="state-strip__foot">
        <span>24 h</span>
        <span>Now</span>
      </div>
    </div>
  );
};

const NO_EVENTS: FeedEvent[] = [];

// Dismisses a notification of Home Assistant. It is done when it is gone from the list.
function useDismiss(): { command: Command; dismiss: (event: FeedEvent) => void } {
  const source = useNotificationSource();
  const command = useCommand(source.entityId);
  const dismiss = ({ notification, text }: FeedEvent) => {
    if (!notification) return;
    const { id, title } = notification;
    command.send({
      domain: 'persistent_notification',
      service: 'dismiss',
      data: { notification_id: id },
      what: `Dismissing, ${title || text}`,
      topic: id,
      follows: {
        watch: source.watch,
        done: () => source.read().data?.every((n) => n.id !== id) ?? false,
      },
    });
  };
  return { command, dismiss };
}

interface FeedWindowProps {
  title: string;
  events: readonly FeedEvent[];
  now: number;
  // What to say when there is nothing in it, or when a part is missing.
  note: string;
  command: Command;
  onDismiss?: (event: FeedEvent) => void;
  onClose: () => void;
}

// All of it, with what the notifications say in full.
const FeedWindow: FC<FeedWindowProps> = ({ title, events, now, note, command, onDismiss, onClose }) => {
  const { locale } = useHassEnv();
  const list = useRef<HTMLDivElement | null>(null);
  // The button that was pressed goes with its line, and a keyboard would be back at the
  // top of the page.
  useEffect(() => {
    const root = list.current?.getRootNode() as Document | ShadowRoot | undefined;
    if (root && (root.activeElement == null || root.activeElement === document.body)) list.current?.focus();
  }, [events.length]);
  return (
    <TileModal
      title={title}
      subtitle={command.reason == null ? undefined : <RequestLine command={command} full />}
      onClose={onClose}
    >
      <div
        ref={list}
        tabIndex={-1}
        className={`list-window feed-window ${uses12HourClock(locale) ? 'feed--12h' : 'feed--24h'}`}
      >
        {byDay(events, now, locale).map((line) =>
          isDay(line) ? (
            <Line key={line.key} line={line} time="beside" />
          ) : (
            <Entry key={line.key} event={line.event} {...{ now, command, onDismiss }} />
          ),
        )}
        {note && <div className="slot-note">{note}</div>}
      </div>
    </TileModal>
  );
};

// What happened in the house, newest first, and the most serious of the last day as the
// hero.
// Notes to self: the pane itself never goes amber or red. It is a log, and the leak has a
// pane of its own for that. Here severity is the mark on the line, hollow when it is over.
export const NotificationFeedTile: FC<NotificationFeedTileProps> = ({
  entityId = '',
  entityIds,
  label,
  icon,
  max,
}) => {
  const sensor = useEntityDisplay(entityId);
  const { locale } = useHassEnv();
  const { cls, w } = usePaneSize();
  const now = useMinute() - MINUTE_MS;
  const [open, setOpen] = useState(false);
  const { command, dismiss } = useDismiss();
  // Older dashboards have the sensor of the demo here. On a real install nobody chose it,
  // and the house has events of its own.
  const isHouse = !entityId || sensor.missing?.kind === 'demo';
  const house = useHouseEvents(entityIds, now, isHouse);
  // Whether the ones that were chosen are there at all.
  const chosen = useEntityDisplay(entityIds?.find(Boolean));
  const all = isHouse ? (house.data ?? NO_EVENTS) : readItems(sensor.entity);
  const lead = leadOf(all, now);
  const others = all.filter((e) => e !== lead);
  // What is serious is not what is cut first, by the setting or by the pane.
  const rest = max && max > 0 ? pickRows(others, max - 1, weightOf) : others;
  const lines = byDay(rest, now, locale, lead);
  const summary = lastDay(all, now, lead);
  const { rowPx, time, columns, strip } = readFeedPlan(
    usePaneValue((box) => planFeed(box, lines.length, summary.events.length)),
  );
  const friendly =
    label ??
    (isHouse
      ? 'Notifications'
      : ((sensor.entity?.attributes.friendly_name as string | undefined) ?? entityId));
  if (!isHouse && sensor.missing && sensor.missing.kind !== 'no-data') {
    return <MissingTile label={friendly} icon={icon} state={sensor.missing} ghost="rows" />;
  }
  const refused = isHouse && house.refused ? notAvailable(house.refused) : '';
  const quiet = isHouse && !house.watches ? 'No notifications' : 'Nothing has happened';
  // A door that was chosen and is not there any more.
  const lost = isHouse && !house.watches && chosen.missing?.kind !== 'no-entity' ? chosen.missing : null;
  const window = open && (
    <FeedWindow
      title={friendly}
      events={all}
      now={now}
      note={refused || lost?.line || (lead ? '' : quiet)}
      command={command}
      onDismiss={isHouse ? dismiss : undefined}
      onClose={() => setOpen(false)}
    />
  );
  if (!lead) {
    // Nothing is known yet, and that is not the same as nothing.
    const waits = isHouse && house.phase === 'waiting';
    return (
      <>
        {waits ? (
          <BaseTile label={friendly} icon={icon} primary={null} />
        ) : (
          <MissingTile
            label={friendly}
            icon={icon}
            state={(!refused && lost) || describeMissing('empty-collection', { line: refused || quiet })}
            ghost="none"
          />
        )}
        {window}
      </>
    );
  }

  const clock = uses12HourClock(locale) ? 'feed--12h' : 'feed--24h';
  const ticks = strip ? <DayTicks events={summary.events} now={now} /> : undefined;
  const list = (
    <div className={`feed ${clock}`}>
      {/* L has it in the column of the hero. */}
      {cls !== 'L' && ticks}
      <ListSlot
        rows={lines}
        rowPx={rowPx}
        columnPx={columns > 1 ? FEED_COLUMN_PX : undefined}
        heading={isDay}
        first={(line) => !isDay(line) && weightOf(line.event)}
        render={(line) => <Line key={line.key} line={line} time={time} />}
      />
    </div>
  );
  const count = summary.cleared || (summary.events.length > 1 ? `${summary.events.length} in 24 h` : '');
  // Half a phone has no room for the count beside the name of the pane, so it is in here.
  const still = stillText(lead, now, locale, w === 'narrow');
  const line = [
    ...(still.length > 0 ? still : [whenText(lead, now, locale)]),
    w === 'narrow' && summary.serious,
  ];

  return (
    <>
      <BaseTile
        entityId={entityId || undefined}
        label={friendly}
        icon={icon}
        word={(w !== 'narrow' && summary.serious) || undefined}
        // A count of a part would not be one.
        meta={refused || (!summary.serious && count) || undefined}
        onClick={() => setOpen(true)}
        primary={
          <Headline split={lines.length > 0} glyph={glyphOf(lead)}>
            {lead.text}
          </Headline>
        }
        context={<ContextLine>{capital(line.filter(Boolean).join(', '))}</ContextLine>}
        flex={lines.length > 0 && cls !== 'S' ? list : undefined}
        attrs={cls === 'L' ? ticks : undefined}
      />
      {window}
    </>
  );
};
