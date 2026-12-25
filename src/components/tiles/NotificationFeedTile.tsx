import { useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { TileModal } from './TileModal';
import {
  byDay,
  clockText,
  isDay,
  lastDay,
  leadOf,
  planFeed,
  readFeed,
  readFeedPlan,
  whenText,
  type FeedEvent,
  type FeedLine,
  type FeedPlan,
} from './feed';
import { DAY_MS, MINUTE_MS, useEntityDisplay, useHassEnv } from '../../hass';
import { describeMissing } from '../../format/missing';
import { uses12HourClock } from '../../format/time';
import { pickRows } from '../pane/rows';
import { ContextLine, Headline, ListSlot, StatusGlyph, useMinute, usePaneSize, usePaneValue } from '../pane';

interface NotificationFeedTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // At most this many. Left out, as many as the pane has room for.
  max?: number;
}

const isSerious = (event: FeedEvent) => event.level !== 'info';

// When, how serious, what. Nothing serious is a small dim dot: the eye runs down
// the column and stops at the marks.
const Line: FC<{ line: FeedLine; time: FeedPlan['time'] }> = ({ line, time: place }) => {
  const { locale } = useHassEnv();
  if (isDay(line)) return <div className="feed__day">{line.day}</div>;
  const { event } = line;
  const mark = (
    <span className="feed__mark">
      {event.level === 'info' ? <span className="feed__dot" /> : <StatusGlyph kind={event.level} size={14} />}
    </span>
  );
  const time = <span className="feed__time">{clockText(event, locale)}</span>;
  const text = (
    <span className="feed__text" title={event.text}>
      {event.text}
    </span>
  );
  return place === 'over' ? (
    <div className="feed__pair">
      {mark}
      <span className="feed__both">
        {time}
        {text}
      </span>
    </div>
  ) : (
    <div className={place === 'none' ? 'feed__row feed__row--slim' : 'feed__row'}>
      {place === 'beside' && time}
      {mark}
      {text}
    </div>
  );
};

// A tick for everything that happened in the last day, where it happened.
const DayTicks: FC<{ events: readonly FeedEvent[]; now: number }> = ({ events, now }) => (
  <div className="feed-day" aria-hidden>
    <div className="feed-day__track">
      {[...events]
        // The serious ones last, on top of what happened in the same minutes.
        .sort((a, b) => Number(a.level !== 'info') - Number(b.level !== 'info'))
        .map((e) => (
          <span
            key={e.key}
            className={`feed-day__tick feed-day__tick--${e.level}`}
            style={{ left: `${Math.min(100, Math.max(0, 100 - ((now - e.at!) / DAY_MS) * 100))}%` }}
          />
        ))}
    </div>
    <div className="state-strip__foot">
      <span>24 h</span>
      <span>Now</span>
    </div>
  </div>
);

// What happened in the house, newest first, and the most serious of the last day as the
// hero.
// Notes to self: the pane itself never goes amber or red. A log knows that there
// was a leak at 15:31, not whether there still is one, and the leak has a pane of
// its own for that. Here severity is the mark on the line.
export const NotificationFeedTile: FC<NotificationFeedTileProps> = ({ entityId, label, icon, max }) => {
  const display = useEntityDisplay(entityId);
  const { locale } = useHassEnv();
  const { cls, w } = usePaneSize();
  const now = useMinute() - MINUTE_MS;
  const [open, setOpen] = useState(false);
  const all = readFeed(display.entity);
  const lead = leadOf(all, now);
  const others = all.filter((e) => e !== lead);
  // What is serious is not what is cut first, by the setting or by the pane.
  const rest = max && max > 0 ? pickRows(others, max - 1, isSerious) : others;
  const lines = byDay(rest, now, locale, lead);
  const summary = lastDay(all, now, lead);
  const { rowPx, time, columns, strip } = readFeedPlan(
    usePaneValue((box) => planFeed(box, lines.length, summary.events.length)),
  );
  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;
  if (display.missing && display.missing.kind !== 'no-data') {
    return <MissingTile label={friendly} icon={icon} state={display.missing} ghost="rows" />;
  }
  if (!lead) {
    return (
      <MissingTile
        label={friendly}
        icon={icon}
        state={describeMissing('empty-collection', { line: 'Nothing has happened' })}
        ghost="none"
      />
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
        columnPx={columns > 1 ? 260 : undefined}
        heading={isDay}
        first={(line) => !isDay(line) && isSerious(line.event)}
        render={(line) => <Line key={line.key} line={line} time={time} />}
      />
    </div>
  );

  return (
    <>
      <BaseTile
        entityId={entityId}
        label={friendly}
        icon={icon}
        // Half a phone has no room for the count beside the name of the pane.
        word={(w !== 'narrow' && summary.serious) || undefined}
        meta={!summary.serious && summary.events.length > 1 ? `${summary.events.length} in 24 h` : undefined}
        onClick={() => setOpen(true)}
        primary={
          <Headline split={lines.length > 0} glyph={lead.level === 'info' ? null : lead.level}>
            {lead.text}
          </Headline>
        }
        context={
          <ContextLine>
            {[whenText(lead, now, locale), w === 'narrow' && summary.serious].filter(Boolean).join(', ')}
          </ContextLine>
        }
        flex={lines.length > 0 && cls !== 'S' ? list : undefined}
        attrs={cls === 'L' ? ticks : undefined}
      />
      {open && (
        <TileModal title={friendly} onClose={() => setOpen(false)}>
          <div className={`list-window feed-window ${clock}`}>
            {byDay(all, now, locale).map((line) => (
              <Line key={line.key} line={line} time="beside" />
            ))}
          </div>
        </TileModal>
      )}
    </>
  );
};
