import { act, cleanup, render, screen } from '@testing-library/react';
import type { FC } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HassEntity } from '../types';
import { HassProvider } from './HassProvider';
import { HassStore, type HassEnv } from './HassStore';
import { useHassEnv } from './useHassEnv';

afterEach(cleanup);

const Probe: FC<{ onRender?: () => void }> = ({ onRender }) => {
  const env = useHassEnv();
  onRender?.();
  return (
    <div data-testid="env">
      {env.locale?.language ?? 'none'}|{env.locale?.time_format ?? 'none'}|
      {env.entities ? Object.keys(env.entities).length : 'none'}|{env.formatEntityState ? 'fmt' : 'none'}
    </div>
  );
};

const text = () => screen.getByTestId('env').textContent;

describe('HassStore environment', () => {
  it('starts empty, which is what the demo store and an old HA look like', () => {
    const store = new HassStore();
    expect(store.getEnv()).toEqual({});
    expect(store.getEnv().locale).toBeUndefined();
  });

  it('keeps the same snapshot until one of the three really changes', () => {
    const store = new HassStore();
    const locale = { language: 'en', time_format: '24' };
    const entities = {};
    const listener = vi.fn();
    store.subscribeEnv(listener);

    store.setEnv({ locale, entities });
    const first = store.getEnv();
    expect(first.locale).toBe(locale);
    expect(listener).toHaveBeenCalledTimes(1);

    // HA hands over the same objects on every state change. Nothing to do.
    store.setEnv({ locale, entities });
    store.setEnv({ locale, entities, formatEntityState: undefined });
    expect(store.getEnv()).toBe(first);
    expect(listener).toHaveBeenCalledTimes(1);

    // A locale object rebuilt with the same settings is not a change either.
    store.setEnv({ locale: { ...locale }, entities });
    expect(store.getEnv()).toBe(first);
    expect(listener).toHaveBeenCalledTimes(1);

    // A setting that really changed is.
    store.setEnv({ locale: { language: 'en', time_format: '12' }, entities });
    expect(store.getEnv()).not.toBe(first);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('notices each locale setting on its own', () => {
    const store = new HassStore();
    const listener = vi.fn();
    store.subscribeEnv(listener);
    const base = { language: 'en', number_format: 'language', time_format: '24', time_zone: 'local' };
    store.setEnv({ locale: base });
    store.setEnv({ locale: { ...base, number_format: 'decimal_comma' } });
    store.setEnv({ locale: { ...base, number_format: 'decimal_comma', language: 'de' } });
    store.setEnv({ locale: undefined });
    expect(listener).toHaveBeenCalledTimes(4);
    expect(store.getEnv().locale).toBeUndefined();
  });

  it('notices a replaced registry and a replaced formatter', () => {
    const store = new HassStore();
    const listener = vi.fn();
    store.subscribeEnv(listener);
    const format = (e: HassEntity) => e.state;
    store.setEnv({ entities: {} });
    store.setEnv({ entities: {} }); // a new object: the registry was edited
    store.setEnv({ entities: store.getEnv().entities, formatEntityState: format });
    expect(listener).toHaveBeenCalledTimes(3);
    expect(store.getEnv().formatEntityState).toBe(format);
  });

  it('stops telling a listener that unsubscribed', () => {
    const store = new HassStore();
    const listener = vi.fn();
    const off = store.subscribeEnv(listener);
    off();
    store.setEnv({ locale: { language: 'de' } });
    expect(listener).not.toHaveBeenCalled();
  });

  it('copies the fields, so a caller cannot change the env by mutating its own object', () => {
    const store = new HassStore();
    const mine: HassEnv = { locale: { language: 'en' } };
    store.setEnv(mine);
    mine.locale = { language: 'fr' };
    expect(store.getEnv().locale?.language).toBe('en');
  });
});

describe('useHassEnv', () => {
  it('reads the environment and follows changes to it', () => {
    const store = new HassStore();
    render(
      <HassProvider store={store}>
        <Probe />
      </HassProvider>,
    );
    expect(text()).toBe('none|none|none|none');

    act(() =>
      store.setEnv({
        locale: { language: 'en', time_format: '12' },
        entities: { 'sensor.a': { entity_id: 'sensor.a', display_precision: 1 } },
        formatEntityState: (e) => e.state,
      }),
    );
    expect(text()).toBe('en|12|1|fmt');
  });

  it('does not re-render on entity state changes or on an unchanged env', () => {
    const store = new HassStore();
    const locale = { language: 'en', time_format: '24' };
    store.setEnv({ locale });
    const onRender = vi.fn();
    render(
      <HassProvider store={store}>
        <Probe onRender={onRender} />
      </HassProvider>,
    );
    const before = onRender.mock.calls.length;

    act(() => {
      store.setEntity('sensor.a', { state: '1' });
      store.setEntity('sensor.a', { state: '2' });
      store.setEnv({ locale });
    });
    expect(onRender.mock.calls.length).toBe(before);

    act(() => store.setEnv({ locale: { language: 'en', time_format: '12' } }));
    expect(onRender.mock.calls.length).toBe(before + 1);
    expect(text()).toContain('en|12');
  });
});
