import { useState, type FC, type ReactNode } from 'react';
import { mdiEmailOutline, mdiPackageVariantClosed } from '@mdi/js';
import { BaseTile, type TileStatus } from './BaseTile';
import { MissingTile } from './MissingTile';
import { MINUTE_MS, useEntityDisplay, useHassEnv, useStateHistory, DAY_MS } from '../../hass';
import { EntityDetailModal } from '../EntityDetailModal';
import { formatClock, formatDate, formatSince, formatWhen } from '../../format/time';
import { parseNumber } from '../../format/value';
import {
  ContextLine,
  Hero,
  HeroParts,
  ListSlot,
  StateWord,
  attrText,
  useMinute,
  usePaneSize,
  useRoomFor,
} from '../pane';
import { deliveries, type Delivery } from './deliveries';

interface MailboxTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
}

const WEEK_MS = 7 * DAY_MS;
const noun = (n: number, one: string, many: string) => (n === 1 ? one : many);

const localDay = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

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
            <span className="agenda__day">{formatWhen(localDay(d.at), { locale, now })}</span>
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
  const listed = cls !== 'S';
  const [open, setOpen] = useState(false);
  const segments = useStateHistory(display.missing || !(listed || open) ? '' : entityId, WEEK_MS);

  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;
  if (display.missing) return <MissingTile label={friendly} icon={icon} state={display.missing} />;
  const entity = display.entity;

  const packages = parseNumber(entity.attributes.packages) ?? 0;
  const letters = parseNumber(entity.attributes.mail) ?? 0;
  const total = packages + letters;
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
    total === 0 ? (
      <StateWord text="Empty" />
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
          both
            ? 'items'
            : packages > 0
              ? noun(packages, 'package', 'packages')
              : noun(letters, 'letter', 'letters')
        }
      />
    );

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
        context={line ? <ContextLine>{line}</ContextLine> : undefined}
        flex={
          listed && roomForLog && earlier.length > 0 ? <DeliveryLog rows={earlier} now={now} /> : undefined
        }
      />
      {open && (
        <EntityDetailModal
          entityId={entityId}
          title={friendly}
          pill={total === 0 ? 'Empty' : `${total} ${noun(total, 'item', 'items')}`}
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
