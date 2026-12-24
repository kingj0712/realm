import { describe, expect, it, vi } from 'vitest';
import { createLiveHistoryProvider, historyPeriodPath, parseHistoryRows } from './liveHistory';

const START = Date.UTC(2026, 11, 23, 12, 0, 0);
const END = Date.UTC(2026, 11, 24, 12, 0, 0);

describe('historyPeriodPath', () => {
  it('puts the start in the path and everything else in the query string', () => {
    const path = historyPeriodPath('sensor.pond_temp', START, END);
    expect(path).toBe(
      'history/period/2026-12-23T12:00:00.000Z' +
        '?filter_entity_id=sensor.pond_temp' +
        '&end_time=2026-12-24T12%3A00%3A00.000Z' +
        '&minimal_response&no_attributes',
    );
  });

  it('is a query HA can read back', () => {
    const path = historyPeriodPath('sensor.pond_temp', START, END);
    const url = new URL(`http://ha.test/api/${path}`);
    expect(url.pathname).toBe('/api/history/period/2026-12-23T12:00:00.000Z');
    expect(url.searchParams.get('filter_entity_id')).toBe('sensor.pond_temp');
    expect(Date.parse(url.searchParams.get('end_time') ?? '')).toBe(END);
    // HA tests these two by presence.
    expect(url.searchParams.has('minimal_response')).toBe(true);
    expect(url.searchParams.has('no_attributes')).toBe(true);
    // Left at HA's default. "false" would NOT turn it off (only "0" does).
    expect(url.searchParams.has('significant_changes_only')).toBe(false);
  });

  it('always sends an end time, so windows other than 24h work', () => {
    const path = historyPeriodPath('sensor.x', END - 3_600_000, END);
    expect(path).toContain('history/period/2026-12-24T11:00:00.000Z?');
    expect(path).toContain('end_time=2026-12-24T12%3A00%3A00.000Z');
  });
});

describe('parseHistoryRows', () => {
  it('reads a minimal_response answer', () => {
    // First row is a full state object, the rest are state + last_changed.
    const result = [
      [
        {
          entity_id: 'sensor.pond_temp',
          state: '10.5',
          attributes: {},
          last_changed: '2026-12-23T12:00:00+00:00',
          last_updated: '2026-12-23T12:00:00+00:00',
        },
        { state: '11', last_changed: '2026-12-23T13:30:00.250000+00:00' },
        { state: 'unavailable', last_changed: '2026-12-23T14:00:00+00:00' },
      ],
    ];
    expect(parseHistoryRows(result)).toEqual([
      { t: START, s: '10.5' },
      { t: START + 5_400_250, s: '11' },
      { t: START + 7_200_000, s: 'unavailable' },
    ]);
  });

  it('keeps non-numeric states', () => {
    const result = [[{ state: 'on', last_changed: '2026-12-23T12:00:00+00:00' }]];
    expect(parseHistoryRows(result)).toEqual([{ t: START, s: 'on' }]);
  });

  it('falls back to last_updated', () => {
    const result = [[{ state: '1', last_updated: '2026-12-23T12:00:00+00:00' }]];
    expect(parseHistoryRows(result)).toEqual([{ t: START, s: '1' }]);
  });

  it('skips rows it cannot use', () => {
    const result = [
      [
        null,
        'nope',
        { state: '1' },
        { state: '2', last_changed: 'not a date' },
        { state: 3, last_changed: '2026-12-23T12:00:00+00:00' },
        { state: '4', last_changed: '2026-12-23T12:00:00+00:00' },
      ],
    ];
    expect(parseHistoryRows(result)).toEqual([{ t: START, s: '4' }]);
  });

  it('treats an entity with no history as empty', () => {
    expect(parseHistoryRows([])).toEqual([]);
    expect(parseHistoryRows([[]])).toEqual([]);
    expect(parseHistoryRows(null)).toEqual([]);
    expect(parseHistoryRows({ message: 'nope' })).toEqual([]);
  });
});

describe('createLiveHistoryProvider', () => {
  it('sends a GET with no body', async () => {
    const callApi = vi.fn(async () => [[{ state: '7', last_changed: '2026-12-23T12:00:00+00:00' }]]);
    const provider = createLiveHistoryProvider(() => ({ callApi }) as never);
    const rows = await provider('sensor.pond_temp', START, END);
    expect(rows).toEqual([{ t: START, s: '7' }]);
    // Exactly two arguments. A third one becomes a JSON body, and fetch()
    // throws on a GET with a body: that was the bug that kept live history
    // empty.
    expect(callApi).toHaveBeenCalledTimes(1);
    expect(callApi.mock.calls[0]).toEqual(['GET', historyPeriodPath('sensor.pond_temp', START, END)]);
  });

  it('reads hass at call time', async () => {
    const first = vi.fn(async () => []);
    const second = vi.fn(async () => []);
    let hass = { callApi: first };
    const provider = createLiveHistoryProvider(() => hass as never);
    hass = { callApi: second };
    await provider('sensor.x', START, END);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('throws instead of pretending there is no history', async () => {
    await expect(createLiveHistoryProvider(() => null)('sensor.x', START, END)).rejects.toThrow();
    await expect(createLiveHistoryProvider(() => ({}))('sensor.x', START, END)).rejects.toThrow();
    const failing = createLiveHistoryProvider(() => ({
      callApi: async () => {
        throw new Error('401');
      },
    }));
    await expect(failing('sensor.x', START, END)).rejects.toThrow('401');
  });
});
