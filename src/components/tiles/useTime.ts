import { useEffect, useState } from 'react';

// The time, ticking on the second or on the minute. The timer is aimed at the
// next boundary each time, so the seconds never lag behind the wall clock, and a
// tablet that slept through an hour is right again at the first tick.
// For text that ages in minutes use useMinute(): one timer for the whole page.
export function useTime(seconds: boolean): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const step = seconds ? 1000 : 60_000;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      timer = setTimeout(
        () => {
          setNow(new Date());
          next();
        },
        step - (Date.now() % step),
      );
    };
    next();
    return () => clearTimeout(timer);
  }, [seconds]);
  return now;
}
