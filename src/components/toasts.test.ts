import { afterEach, expect, it, vi } from 'vitest';
import { pushToast, subscribeToasts, type ToastRequest } from './toasts';

afterEach(() => void vi.useRealTimers());

const say = (title: string): ToastRequest => ({ kind: 'info', title });

it('shows what was said while the page was being made, once and not an hour later', () => {
  vi.useFakeTimers();
  const shown: string[] = [];
  const listen = () => subscribeToasts((toast) => shown.push(toast.title));
  pushToast(say('early'));
  const takeBack = pushToast(say('taken back'));
  takeBack();
  const stop = listen();
  expect(shown).toEqual(['early']);
  pushToast(say('now'));
  stop();
  // The panel is closed, and opened again much later.
  pushToast(say('to nobody'));
  vi.advanceTimersByTime(60_000);
  listen()();
  expect(shown).toEqual(['early', 'now']);
});
