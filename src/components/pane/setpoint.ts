import { useCallback, useEffect, useRef, useState } from 'react';
import { clampToStep } from './sliderMath';

interface SetpointInput {
  // What the device reports.
  value: number;
  // What was asked for and not reported yet (command.value).
  requested?: number;
  min: number;
  max: number;
  step: number;
  onCommit: (value: number) => void;
}

export interface Setpoint {
  // The number to print, on the pane's hero or between the buttons.
  value: number;
  // It is what the operator asked for, not what the device says. Print it in the
  // accent (Hero requested).
  asked: boolean;
  nudge: (steps: 1 | -1) => void;
  canRaise: boolean;
  canLower: boolean;
}

// Presses closer together than this are one command. Four taps from 68 to 72
// must not send the thermostat 69, 70 and 71 on the way.
export const SETTLE_MS = 700;

// A number that goes up and down in steps. For a <Stepper>, and for a hero that
// shows the same number: both read this one object.
export function useSetpoint({ value, requested, min, max, step, onCommit }: SetpointInput): Setpoint {
  const [draft, setDraft] = useState<number | null>(null);
  const waiting = useRef<{ timer: ReturnType<typeof setTimeout>; value: number } | null>(null);
  const commit = useRef(onCommit);
  useEffect(() => {
    commit.current = onCommit;
  });

  const flush = useCallback(() => {
    const w = waiting.current;
    if (!w) return;
    clearTimeout(w.timer);
    waiting.current = null;
    commit.current(w.value);
    setDraft(null);
  }, []);
  // Leaving the page in the half second after a press must not lose it.
  useEffect(() => flush, [flush]);

  const shown = draft ?? requested ?? value;
  const nudge = (steps: 1 | -1) => {
    // From the last press, not from the last render: two presses can come in one.
    const from = waiting.current?.value ?? shown;
    const next = clampToStep(from + steps * step, min, max, step);
    if (next === from) return;
    if (waiting.current) clearTimeout(waiting.current.timer);
    waiting.current = { timer: setTimeout(flush, SETTLE_MS), value: next };
    setDraft(next);
  };
  return {
    value: shown,
    asked: shown !== value,
    nudge,
    canRaise: shown < max,
    canLower: shown > min,
  };
}
