import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';

// The 60 second limit on the alarm blink (spec 8.3).
//
// Blinking means one thing: this Priority 1 is new and nobody has seen it. It
// stops by itself after a minute, because a wall tablet flashing at an empty
// kitchen helps nobody, and it starts again when the screen wakes up, because
// that is someone arriving. (Occupancy and acknowledge join in with the alarm
// step of the spec; both would work on the same map.)
//
// Notes to self:
// - The deadline belongs to the ALARM, not to the pane. A pane unmounts on
//   every tab switch, and a leak from two hours ago must not start blinking
//   again each time someone comes back to the tab.
// - An alarm lasts from the first abnormal reading to the first normal one. It
//   used to be told apart by the entity's last_changed, but a number changes all
//   the time WHILE it is in alarm, so a warm freezer that reported once a minute
//   never stopped blinking. An on/off entity changes only when its alarm does,
//   so there the time may be part of the id (BaseTile's `since`), and a leak that
//   came and went on another tab is still seen as a new one.
// - A number hovering on its limit goes in and out of alarm by itself. Back
//   within CHATTER_MS is the same alarm. (Home Assistant's deadband is the real
//   cure; this only keeps the pane from flashing all day.)
// - Only the blink stops. The red tint, edge and tab stay until the condition
//   clears.
export const BLINK_MS = 60_000;
export const CHATTER_MS = 10 * 60_000;

interface Alarm {
  blinkUntil: number;
  // When it was last seen to clear. Null while it is on.
  clearedAt: number | null;
}
const alarms = new Map<string, Alarm>();
// Panes showing each alarm right now. Two panes on one freezer share an id, and
// the one with looser limits must not call the other's alarm over.
const showing = new Map<string, number>();

const isOver = (alarm: Alarm, now: number) => alarm.clearedAt != null && now - alarm.clearedAt >= CHATTER_MS;

export function isBlinking(id: string, now: number = Date.now()): boolean {
  const alarm = alarms.get(id);
  // Not known yet: this is the render that is about to start it.
  return !alarm || isOver(alarm, now) || now < alarm.blinkUntil;
}

function startAlarm(id: string): Alarm {
  const now = Date.now();
  for (const [old, alarm] of alarms) if (isOver(alarm, now)) alarms.delete(old);
  let alarm = alarms.get(id);
  if (!alarm) {
    alarm = { blinkUntil: now + BLINK_MS, clearedAt: null };
    alarms.set(id, alarm);
  }
  alarm.clearedAt = null;
  return alarm;
}

function clearAlarm(id: string): void {
  const alarm = alarms.get(id);
  if (alarm && !showing.has(id)) alarm.clearedAt ??= Date.now();
}

function watchAlarm(id: string, onChange: () => void): () => void {
  const alarm = startAlarm(id);
  showing.set(id, (showing.get(id) ?? 0) + 1);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const arm = () => {
    clearTimeout(timer);
    const left = alarm.blinkUntil - Date.now();
    if (left > 0) timer = setTimeout(onChange, left);
  };
  arm();
  const onWake = () => {
    if (document.visibilityState !== 'visible') return;
    alarm.blinkUntil = Date.now() + BLINK_MS;
    arm();
    onChange();
  };
  document.addEventListener('visibilitychange', onWake);
  return () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', onWake);
    const left = (showing.get(id) ?? 1) - 1;
    if (left > 0) showing.set(id, left);
    else showing.delete(id);
  };
}

// For tests.
export function forgetBlinks(): void {
  alarms.clear();
  showing.clear();
}

const nothing = () => {};

// True while this pane should blink. `id` names the alarm this pane could have,
// `active` says it has it.
export function useAlarmBlink(id: string, active: boolean): boolean {
  // The alarm this pane showed last. Its id may be gone from the props by the
  // time it clears (an on/off entity gets a new last_changed).
  const shown = useRef<string | null>(null);
  useEffect(() => {
    if (shown.current != null && (!active || shown.current !== id)) clearAlarm(shown.current);
    if (!active) clearAlarm(id);
    shown.current = active ? id : null;
  }, [id, active]);
  return useSyncExternalStore(
    useCallback((onChange) => (active ? watchAlarm(id, onChange) : nothing), [id, active]),
    () => active && isBlinking(id),
  );
}
