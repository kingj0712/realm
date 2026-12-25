// The arithmetic and the gesture rules of the slider. Pure.

export function clampToStep(value: number, min: number, max: number, step: number): number {
  const steps = step > 0 ? Math.round((value - min) / step) : 0;
  const snapped = step > 0 ? min + steps * step : value;
  // 0.1 + 0.2: keep the decimals the step has, no more.
  const decimals = (String(step).split('.')[1] ?? '').length;
  return Number(Math.min(max, Math.max(min, snapped)).toFixed(Math.max(decimals, 0)));
}

export const shareOf = (value: number, min: number, max: number): number =>
  max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;

// The value under a pointer `x` px from the left end of the row. The handle's
// middle travels from half its width to half its width from the other end.
export function valueAt(
  x: number,
  width: number,
  thumb: number,
  scale: { min: number; max: number; step: number },
): number {
  const share = width > thumb ? (x - thumb / 2) / (width - thumb) : 0;
  const { min, max, step } = scale;
  return clampToStep(min + Math.min(1, Math.max(0, share)) * (max - min), min, max, step);
}

// Px a finger has to travel before a touch means anything.
const SLOP = 6;

// Px above or below where it started at which a drag is off the slider.
const AWAY = 48;
export const isLetGo = (dy: number): boolean => Math.abs(dy) > AWAY;

// Is this finger moving the handle, or scrolling the page? A slider that changed
// because somebody scrolled past it is the best known complaint about touch
// dashboards, so the handle moves only for a gesture that is mostly sideways.
export function readGesture(dx: number, dy: number): 'wait' | 'slide' | 'scroll' {
  if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return 'wait';
  return Math.abs(dx) > Math.abs(dy) ? 'slide' : 'scroll';
}
