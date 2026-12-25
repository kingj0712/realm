import type { FC, ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { useEntity } from '../../hass';
import { parseHaDate } from '../../format/time';

interface TrashScheduleTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
}

function fmtDate(iso: string | undefined): string {
  if (!iso) return '---';
  try {
    // next_date is usually date-only ('2026-05-16'). parseHaDate keeps it on
    // that calendar day; new Date() would read it as UTC and show the day
    // before in any zone west of UTC.
    return parseHaDate(iso)
      .toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })
      .toUpperCase();
  } catch {
    return '---';
  }
}

export const TrashScheduleTile: FC<TrashScheduleTileProps> = ({ entityId, label, icon }) => {
  const entity = useEntity(entityId);
  const friendly = label ?? (entity?.attributes.friendly_name as string | undefined) ?? entityId;
  if (!entity)
    return (
      <BaseTile label={friendly} status="stale" icon={icon} pill="unavail">
        <div>n/a</div>
      </BaseTile>
    );

  const daysUntil = (entity.attributes.days_until as number | undefined) ?? parseInt(entity.state, 10);
  const nextDate = entity.attributes.next_date as string | undefined;
  const nextType = ((entity.attributes.next_type as string | undefined) ?? 'TRASH').toUpperCase();
  // Worth a mark the evening before and on the day, and never more than that:
  // nothing in the house is wrong because the truck is coming.
  const soon = daysUntil === 0 || daysUntil === 1;

  return (
    <BaseTile label={friendly} advisory={soon} icon={icon} pill={nextType}>
      <div className="trash-tile">
        <div className="trash-tile__count">
          <span className="trash-tile__num">{daysUntil}</span>
          <span className="trash-tile__num-label">{daysUntil === 1 ? 'DAY' : 'DAYS'}</span>
        </div>
        <div className="trash-tile__date">{fmtDate(nextDate)}</div>
      </div>
    </BaseTile>
  );
};
