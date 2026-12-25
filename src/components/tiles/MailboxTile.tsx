import { useState, type FC, type ReactNode } from 'react';
import { mdiEmailOutline, mdiPackageVariantClosed } from '@mdi/js';
import { BaseTile, type TileStatus } from './BaseTile';
import { MissingTile } from './MissingTile';
import { MINUTE_MS, useEntityDisplay, useHassEnv, useStateHistory, DAY_MS } from '../../hass';
import { EntityDetailModal } from '../EntityDetailModal';
import { formatClock, formatDate, formatSince, formatWhen } from '../../format/time';
import { stateText } from '../../format/stateText';
import { parseNumber } from '../../format/value';
import { calendarDate, isoDay } from '../../format/zone';
import {
  ContextLine,
  Hero,
  HeroParts,
  ListSlot,
  StateWord,
  attrText,
  isRestState,
  useHeld,
  useMinute,
  usePaneSize,
  usePaneValue,
  useRoomFor,
} from '../pane';
import { deliveries, type Delivery } from './deliveries';
import { WeekGrid } from './WeekGrid';
import { weeksUnder } from './weekRoom';
import { firstWeekday, weeksAround } from './weeks';

interface MailboxTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
}

const WEEK_MS = 7 * DAY_MS;
const noun = (n: number, one: string, many: string) => (n === 1 ? one : many);

// The week's post, a line per delivery: which day, when, how much.
const DeliveryLog: FC<{ rows: readonly Delivery[]; now: number }> = ({ rows, now }) => {
  const { locale } = useHassEnv();
  const { cls } = usePaneSize();
  return (
    <div className="agenda">
      <ListSlot
        rows={rows}
        rowPx={cls === 'M' || cls === 'W' ? 20 : 24}
        render={(d) => (
          <div key={d.at} className="agenda__row agenda__row--post">
            <span className="agenda__day">{formatWhen(isoDay(d.at, locale), { locale, now })}</span>
            <span className="agenda__time">{formatClock(d.at, { locale })}</span>
            <span className="agenda__what">
              {d.count} {noun(d.count, 'item', 'items')}
            </span>
          </div>
        )}
      />
    </div>
  );
};

export const MailboxTile: FC<MailboxTileProps> = ({ entityId, label, icon }) => {
  const display = useEntityDisplay(entityId);
  const { locale } = useHassEnv();
  const { cls, w } = usePaneSize();
  const now = useMinute() - MINUTE_MS;
  const roomForLog = useRoomFor(40);
  const sheet = usePaneValue((box) => weeksUnder(box, 0, 3));
  const listed = cls !== 'S';
  const [open, setOpen] = useState(false);
  const segments = useStateHistory(display.missing || !(listed || open) ? '' : entityId, WEEK_MS);
  // For a sensor that does not say when the last delivery was.
  const { line: since } = useHeld(display.entity, segments, locale);

  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;
  if (display.missing) return <MissingTile label={friendly} icon={icon} state={display.missing} />;
  const entity = display.entity;

  // Packages and letters apart, when it knows them apart. Any other counter says how
  // many with its state, and a sensor on the flap only that there is something.
  const known = [parseNumber(entity.attributes.packages), parseNumber(entity.attributes.mail)];
  const [packages, letters] = known.map((n) => n ?? 0);
  const apart = known.some((n) => n != null);
  const count = apart ? packages + letters : parseNumber(entity.state);
  const total = count ?? (isRestState(entity.state) ? 0 : 1);
  const word = count == null ? stateText(entity).text : 'Empty';
  const unit = attrText(entity, 'unit_of_measurement') ?? noun(total, 'item', 'items');
  const narrow = w === 'narrow';
  // Waiting mail is something to go and get. Nothing is wrong.
  const status: TileStatus = total > 0 ? 'info' : 'idle';

  const last = attrText(entity, 'last_delivery');
  const came = last ? Date.parse(last) : NaN;
  const when = Number.isFinite(came) ? formatSince(came, { locale, now }) : '';
  const both = packages > 0 && letters > 0;
  const line = [
    // Beside each other in a phone pane the two numbers have no room for their
    // nouns, so one number stands for both and the line says what they are.
    both && narrow
      ? `${packages} ${noun(packages, 'package', 'packages')}, ${letters} ${noun(letters, 'letter', 'letters')}`
      : null,
    when && !(both && narrow) ? (total > 0 ? `Delivered ${when}` : `Last delivery ${when}`) : null,
  ]
    .filter(Boolean)
    .join(', ');

  const primary =
    total === 0 || count == null ? (
      <StateWord text={word} active={total > 0} />
    ) : both && !narrow ? (
      <HeroParts
        parts={[
          {
            icon: mdiPackageVariantClosed,
            name: 'Packages',
            value: String(packages),
            unit: noun(packages, 'package', 'packages'),
          },
          {
            icon: mdiEmailOutline,
            name: 'Letters',
            value: String(letters),
            unit: noun(letters, 'letter', 'letters'),
          },
        ]}
      />
    ) : (
      <Hero
        value={String(total)}
        unit={
          !apart
            ? unit
            : both
              ? 'items'
              : packages > 0
                ? noun(packages, 'package', 'packages')
                : noun(letters, 'letter', 'letters')
        }
      />
    );

  const weekAgo = calendarDate(now - WEEK_MS, locale);
  // The line under the hero is the latest one already.
  const all = deliveries(segments);
  const earlier = all.filter((d) => !when || (both && narrow) || Math.abs(d.at - came) > 30 * MINUTE_MS);

  return (
    <>
      <BaseTile
        label={friendly}
        entityId={entityId}
        status={status}
        icon={icon}
        onClick={() => setOpen(true)}
        primary={primary}
        context={<ContextLine>{line || since}</ContextLine>}
        flex={
          listed && roomForLog && earlier.length > 0 ? <DeliveryLog rows={earlier} now={now} /> : undefined
        }
        attrs={
          cls === 'XL' && sheet > 0 && earlier.length > 0 ? (
            <div className="agenda-side">
              <WeekGrid
                weeks={weeksAround(weekAgo, weekAgo, sheet, firstWeekday(locale))}
                now={now}
                mark={all.map((d) => new Date(d.at))}
                locale={locale}
              />
            </div>
          ) : undefined
        }
      />
      {open && (
        <EntityDetailModal
          entityId={entityId}
          title={friendly}
          pill={
            total === 0 || count == null ? word : `${total} ${apart ? noun(total, 'item', 'items') : unit}`
          }
          onClose={() => setOpen(false)}
        >
          {/* No post all week, or nothing recorded: the attributes then. */}
          {all.length > 0 ? (
            <div className="agenda-detail">
              {all.map((d) => (
                <div key={d.at} className="agenda-detail__row">
                  <span className="agenda-detail__day">{formatDate(d.at, { locale, weekday: true })}</span>
                  <span className="agenda-detail__time">{formatClock(d.at, { locale })}</span>
                  <span className="agenda-detail__what">
                    {d.count} {noun(d.count, 'item', 'items')}
                  </span>
                </div>
              ))}
            </div>
          ) : undefined}
        </EntityDetailModal>
      )}
    </>
  );
};
