import type { FC, ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { BaseTile } from './BaseTile';
import { useHassEnv } from '../../hass';
import { formatClock, formatDate } from '../../format/time';

interface ClockTileProps {
  label?: string;
  icon?: ReactNode;
  showSeconds?: boolean;
  // true forces 12-hour, false forces 24-hour. Unset follows the dashboard's
  // clock format: the Time format in the HA profile, or the browser's when
  // there is no HA.
  // Notes to self: the registry still writes hour12: false into every new
  // clock, so panes made from the palette stay 24-hour until that default is
  // dropped. Do that together with the clock's size rework, not here.
  hour12?: boolean;
}

export const ClockTile: FC<ClockTileProps> = ({ label = 'Time', icon, showSeconds = false, hour12 }) => {
  const [now, setNow] = useState(() => new Date());
  const { locale } = useHassEnv();

  useEffect(() => {
    // Tick every second if showing seconds, otherwise align to the next minute.
    if (showSeconds) {
      const t = setInterval(() => setNow(new Date()), 1000);
      return () => clearInterval(t);
    }
    const toNextMinute = 60_000 - (Date.now() % 60_000);
    const initial = setTimeout(() => {
      setNow(new Date());
      const t = setInterval(() => setNow(new Date()), 60_000);
      // Replace cleanup with the new interval id.
      cleanupRef = () => clearInterval(t);
    }, toNextMinute);
    let cleanupRef: (() => void) | null = () => clearTimeout(initial);
    return () => {
      cleanupRef?.();
    };
  }, [showSeconds]);

  // Language and clock format come from the HA profile through format/time.ts
  // (they used to be hardcoded to en-US here).
  const timeStr = formatClock(now, { locale, hour12, seconds: showSeconds });
  const dateStr = formatDate(now, { locale, weekday: true, year: false });

  return (
    <BaseTile label={label} icon={icon}>
      <div className="clock-tile">
        <div className="clock-tile__time">{timeStr}</div>
        <div className="clock-tile__date">{dateStr}</div>
      </div>
    </BaseTile>
  );
};
