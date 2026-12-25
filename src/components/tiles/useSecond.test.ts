import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useSecond } from './useSecond';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('counts while something runs, on one timer, and has none while it is paused', () => {
  const hook = renderHook(({ running }) => useSecond(running), { initialProps: { running: false } });
  expect(vi.getTimerCount()).toBe(0);
  act(() => void vi.advanceTimersByTime(5000));
  expect(hook.result.current).toBe(1_000_000);

  hook.rerender({ running: true });
  const second = renderHook(() => useSecond(true));
  expect(vi.getTimerCount()).toBe(1);
  act(() => void vi.advanceTimersByTime(3000));
  expect(hook.result.current).toBe(1_008_000);

  hook.rerender({ running: false });
  second.unmount();
  expect(vi.getTimerCount()).toBe(0);
});
