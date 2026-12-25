import { act, cleanup, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HassProvider, createMockStore } from '../../hass';
import { isSampled } from '../../house';
import type { HassEntity } from '../../types';
import { useCalmHouse } from './useCalmHouse';

const live = (id: string, state = 'on'): HassEntity => ({
  entity_id: id,
  state,
  attributes: {},
  last_changed: '2026-12-25T00:00:00Z',
  last_updated: '2026-12-25T00:00:00Z',
  context: { id: '1', user_id: null, parent_id: null },
});

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('takes a real house at once, and what comes and goes in it together', () => {
  const store = createMockStore();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <HassProvider store={store}>{children}</HassProvider>
  );
  const { result } = renderHook(useCalmHouse, { wrapper });
  expect(isSampled(result.current)).toBe(true);
  act(() => store.syncFromLive({ 'light.a': live('light.a') }));
  act(() => void vi.advanceTimersByTime(1));
  expect([...result.current.things.keys()]).toEqual(['light.a']);

  const before = result.current;
  for (let i = 0; i < 20; i++) {
    act(() => store.syncFromLive({ 'light.a': live('light.a', i % 2 ? 'on' : 'unavailable') }));
    act(() => void vi.advanceTimersByTime(50));
    expect(result.current).toBe(before);
  }
  act(() => void vi.advanceTimersByTime(1000));
  expect(result.current).not.toBe(before);
});
