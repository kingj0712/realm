import type { CSSProperties, FC } from 'react';
import type { FormatLocale } from '../../format/locale';
import { formatClock } from '../../format/time';
import { dayShare, type SunDay } from './sunArc';

interface DayBarProps {
  day: SunDay;
  // Epoch ms.
  now: number;
  locale: FormatLocale | undefined;
  // With the names over the times, and the solar noon. Without: a bar and the two
  // times under it, one line taller than the bar.
  full?: boolean;
}

const pct = (share: number) => `${share * 100}%`;

// Today from midnight to midnight: the sun's arc laid flat. The daylight behind us
// is lit, the rest of it is a tint, and the dot is now, the sun by day and a plain
// one by night. Shared by the clock and the wide sun pane, so the two never
// disagree.
export const DayBar: FC<DayBarProps> = ({ day, now, locale, full = false }) => {
  const { rise, set, dawn, dusk, noon } = day;
  if (rise == null || set == null) return null;
  const share = (t: number) => dayShare(t, locale);
  const at = share(now);
  const from = share(rise);
  const to = share(set);
  // Near the poles sunset can be after midnight. Then there is no one stretch of
  // light to draw.
  if (!(from < to)) return null;
  const marks = [
    { name: 'Sunrise', at: rise },
    ...(full && noon != null ? [{ name: 'Noon', at: noon }] : []),
    { name: 'Sunset', at: set },
  ];
  const first = dawn != null && share(dawn) < from ? share(dawn) : from;
  const last = dusk != null && share(dusk) > to ? share(dusk) : to;
  return (
    <div className={`day-bar${full ? ' day-bar--full' : ''}`}>
      {full && (
        <div className="day-bar__names">
          {marks.map((m) => (
            <span key={m.name} style={{ left: pct(share(m.at)) }}>
              {m.name}
            </span>
          ))}
        </div>
      )}
      <div className="day-bar__lane">
        <span className="day-bar__night" />
        <span className="day-bar__dusk" style={{ left: pct(first), right: pct(1 - last) }} />
        <span className="day-bar__light" style={{ left: pct(from), right: pct(1 - to) }} />
        {at > from && (
          <span className="day-bar__done" style={{ left: pct(from), right: pct(1 - Math.min(at, to)) }} />
        )}
        <span
          className={`day-bar__now${at >= from && at <= to ? ' is-up' : ''}`}
          style={{ '--at': pct(at) } as CSSProperties}
        />
      </div>
      <div className="day-bar__times">
        {marks.map((m) => (
          <span key={m.name} style={{ left: pct(share(m.at)) }}>
            {!full && <span className="sr-only">{m.name} </span>}
            {formatClock(m.at, { locale })}
          </span>
        ))}
      </div>
    </div>
  );
};
