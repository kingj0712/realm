import { act, cleanup, render } from '@testing-library/react';
import type { FC } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TileErrorBoundary } from './TileErrorBoundary';

let broken = true;
const Tile: FC = () => {
  if (broken) throw new Error('null is not an event');
  return <p>Fine</p>;
};
const settings = { entityId: 'calendar.home' };
const tile = (now: object = settings) => (
  <TileErrorBoundary tileType="CalendarTile" isEditing={false} settings={now}>
    <Tile />
  </TileErrorBoundary>
);

beforeEach(() => {
  broken = true;
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

it('comes back by itself when the data is good again', async () => {
  const { container } = render(tile());
  expect(container.textContent).toContain('null is not an event');
  await wait(30_000);
  expect(container.textContent).toContain('null is not an event');
  broken = false;
  await wait(30_000);
  expect(container.textContent).toBe('Fine');
  expect(vi.getTimerCount()).toBe(0);
});

it('tries at once when the pane is set up differently', () => {
  const { container, rerender } = render(tile());
  broken = false;
  rerender(tile());
  expect(container.textContent).toContain('null is not an event');
  rerender(tile({ entityId: 'calendar.work' }));
  expect(container.textContent).toBe('Fine');
});

it('complains once about one error, and stops with the pane', async () => {
  const { unmount } = render(tile());
  await wait(120_000);
  expect(console.warn).toHaveBeenCalledTimes(1);
  unmount();
  expect(vi.getTimerCount()).toBe(0);
});
