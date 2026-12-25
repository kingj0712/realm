// Following one pointer from the press to the release: the part every gesture on the
// canvas has in common. DOM, but no React and nothing about panes.
//
// Notes to self:
// - Pointer events and not HTML5 drag and drop: that has a picture we cannot draw, no
//   touch, and no way to say what is under it.
// - Everything is heard on window, so it goes on when the pointer leaves what it started
//   on. `touchmove` is the one exception. It belongs to the element the finger came down
//   on, for as long as the finger is down and even when that element is gone, and only a
//   touchmove that is stopped keeps the browser from taking the finger for scrolling.
// - A finger has to rest for a moment before it holds something. Until then the page
//   scrolls as it always does.
// - Escape is caught before anybody else hears it: it ends the gesture and not, say, the
//   window under it.

import type { Point } from './geometry';

export interface Gesture {
  // 'now': a grip, which is there for nothing else. 'press': after a few px with a mouse,
  // after a rest with a finger. A press that is neither is a click, and stays one.
  begin: 'now' | 'press';
  // An element of the page that scrolls along when the pointer gets near its edge.
  scrolls?: Element | null;
  // Where the page is covered at its top and bottom, in px.
  covered?: { top: number; bottom: number };
  onBegin: (at: Point) => void;
  onMove: (at: Point, free: boolean) => void;
  onDrop: (at: Point) => void;
  onCancel: () => void;
}

const MOUSE_PX = 4;
const REST_MS = 300;
// A finger that moves further than this before it has rested is scrolling.
const REST_PX = 8;

// ---- scrolling at the edges ----

const EDGE_PX = 64;
const FASTEST = 1100; // px per second, at the very edge

// What scrolls the page the element is on. Home Assistant decides that, so it is looked
// for, up through the shadow roots.
export function scrollerOf(from: Element): Element {
  let el: Element | null = from;
  while (el) {
    if (el.scrollHeight > el.clientHeight + 1) {
      const { overflowY } = getComputedStyle(el);
      if (overflowY === 'auto' || overflowY === 'scroll') return el;
    }
    const root: Node = el.getRootNode();
    el = el.parentElement ?? (root instanceof ShadowRoot ? root.host : null);
  }
  return document.scrollingElement ?? document.documentElement;
}

// px per second at `y`, on a page that shows from top to bottom. Pure.
export function edgeSpeed(y: number, top: number, bottom: number): number {
  const up = top + EDGE_PX - y;
  const down = y - (bottom - EDGE_PX);
  const into = Math.min(EDGE_PX, Math.max(up, down, 0)) / EDGE_PX;
  // Slow at first, so that a pane can be put down near the edge.
  return (up > down ? -1 : 1) * into * into * FASTEST;
}

// The click that comes after a drag belongs to nobody.
function swallowClick(): void {
  const stop = (e: Event) => {
    e.stopPropagation();
    e.preventDefault();
  };
  window.addEventListener('click', stop, { capture: true, once: true });
  // There is none when the release was over something else.
  setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 0);
}

// Ends the gesture that is going on. There is one at a time.
let endCurrent: (() => void) | null = null;
// The page under it is another one: it was about panes that are not there any more.
export const letGo = (): void => endCurrent?.();

// Follows the pointer of `down`. Gives back a way to end it from outside.
export function follow(down: PointerEvent, gesture: Gesture): () => void {
  // A second finger does nothing. A new first one means that the end of the last gesture
  // got lost on the way.
  if (endCurrent && !down.isPrimary) return () => undefined;
  endCurrent?.();
  const { pointerId, pointerType } = down;
  const isFinger = pointerType === 'touch';
  const from: Point = { x: down.clientX, y: down.clientY };
  const target = down.composedPath()[0] as Element | undefined;
  let at = from;
  let free = down.altKey;
  let begun = false;
  let over = false;
  let rest: number | undefined;
  let frame = 0;
  let last = 0;
  // Not from the first moment: a pane that is picked up near the edge would run away.
  let awake = false;

  const scroller = gesture.scrolls ? scrollerOf(gesture.scrolls) : null;
  const covered = gesture.covered ?? { top: 0, bottom: 0 };

  const scroll = (now: number) => {
    frame = requestAnimationFrame(scroll);
    const ms = last ? Math.min(50, now - last) : 0;
    last = now;
    if (!scroller) return;
    const isPage = scroller === document.scrollingElement;
    const box = scroller.getBoundingClientRect();
    const top = (isPage ? 0 : Math.max(0, box.top)) + covered.top;
    const bottom = (isPage ? window.innerHeight : Math.min(window.innerHeight, box.bottom)) - covered.bottom;
    const speed = edgeSpeed(at.y, top, bottom);
    if (!awake) {
      awake = speed === 0 || Math.sign(at.y - from.y) * Math.sign(speed) > 0;
      if (Math.abs(at.y - from.y) < 12) awake = speed === 0;
    }
    if (!awake || speed === 0) return;
    const before = scroller.scrollTop;
    scroller.scrollBy({ top: (speed * ms) / 1000, behavior: 'instant' });
    if (scroller.scrollTop !== before) gesture.onMove(at, free);
  };

  const begin = () => {
    window.clearTimeout(rest);
    begun = true;
    getSelection()?.removeAllRanges();
    gesture.onBegin(from);
    gesture.onMove(at, free);
    frame = requestAnimationFrame(scroll);
  };

  const end = () => {
    if (over) return;
    over = true;
    if (endCurrent === cancel) endCurrent = null;
    window.clearTimeout(rest);
    cancelAnimationFrame(frame);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onLost);
    window.removeEventListener('keydown', onKey, { capture: true });
    window.removeEventListener('keyup', onKey, { capture: true });
    window.removeEventListener('blur', cancel);
    window.removeEventListener('contextmenu', onMenu, { capture: true });
    target?.removeEventListener('touchmove', onTouch as EventListener);
  };
  const cancel = () => {
    if (over) return;
    end();
    if (begun) {
      swallowClick();
      gesture.onCancel();
    }
  };

  const onMove = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return;
    at = { x: e.clientX, y: e.clientY };
    free = e.altKey;
    if (begun) {
      gesture.onMove(at, free);
      return;
    }
    const far = Math.hypot(at.x - from.x, at.y - from.y);
    if (isFinger ? far > REST_PX : far >= MOUSE_PX) {
      if (isFinger) end();
      else begin();
    }
  };
  const onUp = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return;
    at = { x: e.clientX, y: e.clientY };
    end();
    if (!begun) return;
    swallowClick();
    gesture.onDrop(at);
  };
  // The browser took the pointer for something else, a scroll or a system gesture.
  const onLost = (e: PointerEvent) => {
    if (e.pointerId === pointerId) cancel();
  };
  const onKey = (e: KeyboardEvent) => {
    if (!begun) return;
    // Nothing else is done with the keyboard while something is held.
    e.stopPropagation();
    e.preventDefault();
    if (e.type === 'keydown' && e.key === 'Escape') {
      cancel();
      // The button is still down. Letting go of it is part of this, and not a press.
      window.addEventListener('pointerup', swallowClick, { capture: true, once: true });
    }
    if (e.key === 'Alt') {
      free = e.type === 'keydown';
      gesture.onMove(at, free);
    }
  };
  // A finger that rests asks for the menu of the browser.
  const onMenu = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
  };
  const onTouch = (e: TouchEvent) => {
    if (begun && e.cancelable) e.preventDefault();
  };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onLost);
  window.addEventListener('keydown', onKey, { capture: true });
  window.addEventListener('keyup', onKey, { capture: true });
  window.addEventListener('blur', cancel);
  if (isFinger) window.addEventListener('contextmenu', onMenu, { capture: true });
  target?.addEventListener('touchmove', onTouch as EventListener, { passive: false });

  endCurrent = cancel;
  if (gesture.begin === 'now') begin();
  else if (isFinger) rest = window.setTimeout(begin, REST_MS);
  return cancel;
}
