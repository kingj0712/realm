import { useRef, useState, type FC, type KeyboardEvent, type PointerEvent } from 'react';
import { mdiMinus, mdiPlus } from '@mdi/js';
import { Icon } from '../Icon';
import { clampToStep, readGesture, shareOf, valueAt } from './sliderMath';

interface SliderProps {
  // What it sets: Brightness, Position.
  label: string;
  // What the device reports. The fill of the track.
  value: number;
  // What was asked for and not reported yet: askedNumber(command, topic). The
  // handle. Has to be passed: without it the handle jumps back to the old value
  // the moment it is let go, and it looks as if nothing was sent.
  requested: number | undefined;
  min?: number;
  max?: number;
  step?: number;
  // One press of an arrow key or of the buttons at the ends. A twentieth of the
  // range, unless the step is bigger.
  nudge?: number;
  // The value in words, for a screen reader: "50%".
  format: (value: number) => string;
  // Called on release, never while it moves.
  onCommit: (value: number) => void;
  // The value under the finger, and null when it is let go. For a hero that
  // follows along.
  onDraft?: (value: number | null) => void;
  // A track that shows what is being chosen (a hue, a color temperature), as a
  // CSS background. There is no fill then.
  track?: string;
  pending?: boolean;
  disabled?: boolean;
}

const KEY_STEPS: Record<string, number> = {
  ArrowRight: 1,
  ArrowUp: 1,
  ArrowLeft: -1,
  ArrowDown: -1,
  PageUp: 4,
  PageDown: -4,
};

// How much of something (spec 7.6). The fill is what the device reports, the
// handle is what you ask for. Between the two is what it still has to do.
//
// Notes to self:
// - Not an <input type="range">: that one jumps to a finger that lands anywhere
//   on it, and there is no way to tell it that the page was being scrolled.
// - A mouse may press anywhere on the row. A finger has to take the handle, and
//   move it sideways first (readGesture). touch-action: pan-y in pane.css leaves
//   the other direction to the page.
// - On a touch screen there is a button at each end for single steps, where the
//   slider is wide enough. They are in the DOM always and CSS shows them.
export const Slider: FC<SliderProps> = ({
  label,
  value,
  requested,
  min = 0,
  max = 100,
  step = 1,
  nudge = Math.max(step, clampToStep((max - min) / 20, 0, max - min, step)),
  format,
  onCommit,
  onDraft,
  track,
  pending = false,
  disabled = false,
}) => {
  const [draft, setDraft] = useState<number | null>(null);
  // The same, for the release: it can come before the last move is rendered.
  const latest = useRef<number | null>(null);
  const drag = useRef<{ id: number; x: number; y: number; grip: number; sliding: boolean } | null>(null);
  const row = useRef<HTMLDivElement | null>(null);
  const thumb = useRef<HTMLDivElement | null>(null);

  const shown = draft ?? requested ?? value;
  const asked = shown !== value;

  const follow = (next: number | null) => {
    latest.current = next;
    setDraft(next);
    onDraft?.(next);
  };
  const commit = (next: number | null) => {
    follow(null);
    if (next != null && next !== (requested ?? value)) onCommit(next);
  };
  const at = (clientX: number) => {
    const box = row.current!.getBoundingClientRect();
    return valueAt(clientX - box.left, box.width, thumb.current!.offsetWidth, { min, max, step });
  };

  const down = (e: PointerEvent) => {
    if (disabled || e.button !== 0) return;
    const box = thumb.current!.getBoundingClientRect();
    const onThumb = thumb.current!.contains(e.target as Node);
    if (e.pointerType === 'touch' && !onThumb) return;
    // Taken off center, the handle stays where it is under the pointer.
    const grip = onThumb ? e.clientX - (box.left + box.width / 2) : 0;
    const sliding = e.pointerType !== 'touch';
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, grip, sliding };
    row.current!.setPointerCapture?.(e.pointerId);
    // So the arrow keys carry on from where the mouse left it.
    thumb.current!.focus({ preventScroll: true });
    if (sliding && !onThumb) follow(at(e.clientX));
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    if (!d.sliding) {
      const gesture = readGesture(e.clientX - d.x, e.clientY - d.y);
      if (gesture === 'scroll') drag.current = null;
      if (gesture !== 'slide') return;
      d.sliding = true;
    }
    follow(at(e.clientX - d.grip));
  };
  const up = (e: PointerEvent) => {
    if (drag.current?.id !== e.pointerId) return;
    drag.current = null;
    commit(latest.current);
  };
  // The page took over (a scroll), or the window lost the pointer.
  const cancel = () => {
    if (!drag.current) return;
    drag.current = null;
    follow(null);
  };

  const by = (steps: number) => clampToStep(shown + steps * nudge, min, max, step);
  const key = (e: KeyboardEvent) => {
    if (disabled) return;
    const next =
      e.key === 'Home' ? min : e.key === 'End' ? max : KEY_STEPS[e.key] ? by(KEY_STEPS[e.key]) : null;
    if (next == null) return;
    e.preventDefault();
    e.stopPropagation();
    follow(next);
  };
  // Held down, an arrow key walks the handle. The command goes when it is let go.
  const keyDone = () => {
    if (latest.current != null && !drag.current) commit(latest.current);
  };

  const end = (steps: 1 | -1) => (
    <button
      type="button"
      className="btn btn--square slider__end"
      // The handle does the same with the arrow keys.
      tabIndex={-1}
      aria-label={`${steps > 0 ? 'Raise' : 'Lower'} ${label}`}
      disabled={disabled || by(steps) === shown}
      onClick={(e) => {
        e.stopPropagation();
        commit(by(steps));
      }}
    >
      <Icon path={steps > 0 ? mdiPlus : mdiMinus} size={20} />
    </button>
  );

  const classes = ['slider'];
  if (asked) classes.push('is-asked');
  if (draft != null) classes.push('is-moving');
  if (pending) classes.push('is-pending');
  if (disabled) classes.push('is-disabled');
  return (
    <div
      className={classes.join(' ')}
      style={
        {
          '--at': shareOf(shown, min, max),
          '--reported': shareOf(value, min, max),
        } as React.CSSProperties
      }
      onClick={(e) => e.stopPropagation()}
    >
      {end(-1)}
      <div
        ref={row}
        className="slider__row"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
      >
        <div className="slider__track" style={track ? { background: track } : undefined}>
          {!track && value > min && <div className="slider__fill" />}
        </div>
        <div
          ref={thumb}
          className="slider__thumb"
          role="slider"
          tabIndex={disabled ? -1 : 0}
          aria-label={label}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={shown}
          aria-valuetext={format(shown)}
          aria-disabled={disabled || undefined}
          onKeyDown={key}
          onKeyUp={keyDone}
          onBlur={keyDone}
        />
      </div>
      {end(1)}
    </div>
  );
};
