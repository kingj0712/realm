import { useEffect, useRef, useState } from 'react';
import { isSampled, useHouse, type House } from '../../house';

const CALM_MS = 2000;

// The house for a window that draws whole pages out of it, which takes a tenth of a second.
// In a large house some device is always coming or going, and each of them would begin all
// of it again. So a change waits a moment, and those after it come along.
export function useCalmHouse(): House {
  const house = useHouse();
  const [calm, setCalm] = useState(house);
  const latest = useRef(house);
  const timer = useRef<number | undefined>(undefined);
  // Home Assistant has just come: that is not one device more or less.
  const isOther = isSampled(house) !== isSampled(calm);
  useEffect(() => {
    latest.current = house;
    if (house === calm || (timer.current !== undefined && !isOther)) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(
      () => {
        timer.current = undefined;
        setCalm(latest.current);
      },
      isOther ? 0 : CALM_MS,
    );
  }, [house, calm, isOther]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return calm;
}
