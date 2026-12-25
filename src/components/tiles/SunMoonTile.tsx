import { useEffect, useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { useEntity } from '../../hass';
import { SUN_ARC, sunArcPath, sunArcPoint, sunDayFraction } from './sunArc';

interface SunMoonTileProps {
  label?: string;
  icon?: ReactNode;
  sunEntityId: string;
  moonEntityId?: string;
}

const MOON_GLYPH: Record<string, string> = {
  new_moon: '🌑',
  waxing_crescent: '🌒',
  first_quarter: '🌓',
  waxing_gibbous: '🌔',
  full_moon: '🌕',
  waning_gibbous: '🌖',
  last_quarter: '🌗',
  waning_crescent: '🌘',
};

function fmtTime(iso: string | undefined): string {
  if (!iso) return '--:--';
  try {
    return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  } catch {
    return '--:--';
  }
}

export const SunMoonTile: FC<SunMoonTileProps> = ({
  label = 'Sun & moon',
  icon,
  sunEntityId,
  moonEntityId,
}) => {
  const sun = useEntity(sunEntityId);
  const moon = useEntity(moonEntityId ?? '');
  const nextRising = sun?.attributes.next_rising as string | undefined;
  const nextSetting = sun?.attributes.next_setting as string | undefined;
  const sunrise = fmtTime(nextRising);
  const sunset = fmtTime(nextSetting);
  const above = sun?.state === 'above_horizon';

  // The dot moves with the clock, not with entity updates, so keep our own
  // "now". One tick a minute is under a tenth of a pixel of travel.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  // Sun position is the fraction of daylight passed, placed on the same curve
  // the path draws (see sunArc.ts). No fraction (missing or broken times)
  // means no dot, never a guess.
  const fraction =
    nextRising && nextSetting
      ? sunDayFraction(now, new Date(nextRising).getTime(), new Date(nextSetting).getTime())
      : null;
  const sunPoint = above && fraction != null ? sunArcPoint(fraction) : null;

  const moonState = moon?.state ?? 'full_moon';
  const moonGlyph = MOON_GLYPH[moonState] ?? '🌕';

  return (
    <BaseTile label={label} icon={icon} pill={above ? 'DAY' : 'NIGHT'}>
      <div className="sunmoon-tile">
        <svg className="sunmoon-tile__svg" viewBox="0 0 100 70" aria-hidden>
          {/* Day arc, sunrise at the left foot and sunset at the right */}
          <path d={sunArcPath()} className="sunmoon-tile__arc" />
          <line
            x1="0"
            y1={SUN_ARC.horizonY}
            x2="100"
            y2={SUN_ARC.horizonY}
            className="sunmoon-tile__horizon"
          />
          {/* Sun, only while it is up */}
          {sunPoint && <circle cx={sunPoint.x} cy={sunPoint.y} r="4" className="sunmoon-tile__sun" />}
        </svg>
        <div className="sunmoon-tile__times">
          <div className="sunmoon-tile__time">
            <span className="sunmoon-tile__time-label">RISE</span>
            <span className="sunmoon-tile__time-value">{sunrise}</span>
          </div>
          <div className="sunmoon-tile__time">
            <span className="sunmoon-tile__time-label">SET</span>
            <span className="sunmoon-tile__time-value">{sunset}</span>
          </div>
          <div className="sunmoon-tile__time">
            <span className="sunmoon-tile__time-label">MOON</span>
            <span className="sunmoon-tile__moon">{moonGlyph}</span>
          </div>
        </div>
      </div>
    </BaseTile>
  );
};
