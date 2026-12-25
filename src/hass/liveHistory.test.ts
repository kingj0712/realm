import { describe, expect, it, vi } from 'vitest';
import { fakeEntity } from './live/fakeHass';
import { createLiveHistoryProvider, historyPeriodPath, parseHistoryRows } from './liveHistory';

const START = Date.UTC(2026, 11, 23, 12, 0, 0);
const END = Date.UTC(2026, 11, 24, 12, 0, 0);

describe('historyPeriodPath', () => {
  it('puts the start in the path and everything else in the query string', () => {
    const path = historyPeriodPath(['sensor.pond_temp'], START, END);
    expect(path).toBe(
      'history/period/2026-12-23T12:00:00.000Z' +
        '?filter_entity_id=sensor.pond_temp' +
        '&end_time=2026-12-24T12%3A00%3A00.000Z' +
        '&minimal_response&no_attributes',
    );
  });

  it('is a query HA can read back', () => {
    const path = historyPeriodPath(['sensor.pond_temp'], START, END);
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
    const path = historyPeriodPath(['sensor.x'], END - 3_600_000, END);
    expect(path).toContain('history/period/2026-12-24T11:00:00.000Z?');
    expect(path).toContain('end_time=2026-12-24T12%3A00%3A00.000Z');
  });
});

describe('parseHistoryRows', () => {
  it('reads a minimal_response answer', () => {
    // First row is a full state object, the rest are state + last_changed.
    const rows = [
      {
        entity_id: 'sensor.pond_temp',
        state: '10.5',
        attributes: {},
        last_changed: '2026-12-23T12:00:00+00:00',
        last_updated: '2026-12-23T12:00:00+00:00',
      },
      { state: '11', last_changed: '2026-12-23T13:30:00.250000+00:00' },
      { state: 'unavailable', last_changed: '2026-12-23T14:00:00+00:00' },
    ];
    expect(parseHistoryRows(rows)).toEqual([
      { t: START, s: '10.5' },
      { t: START + 5_400_250, s: '11' },
      { t: START + 7_200_000, s: 'unavailable' },
    ]);
  });

  it('keeps non-numeric states', () => {
    const rows = [{ state: 'on', last_changed: '2026-12-23T12:00:00+00:00' }];
    expect(parseHistoryRows(rows)).toEqual([{ t: START, s: 'on' }]);
  });

  it('falls back to last_updated', () => {
    const rows = [{ state: '1', last_updated: '2026-12-23T12:00:00+00:00' }];
    expect(parseHistoryRows(rows)).toEqual([{ t: START, s: '1' }]);
  });

  it('skips rows it cannot use', () => {
    const rows = [
      null,
      'nope',
      { state: '1' },
      { state: '2', last_changed: 'not a date' },
      { state: 3, last_changed: '2026-12-23T12:00:00+00:00' },
      { state: '4', last_changed: '2026-12-23T12:00:00+00:00' },
    ];
    expect(parseHistoryRows(rows)).toEqual([{ t: START, s: '4' }]);
  });

  it('treats an entity with no history as empty', () => {
    for (const nothing of [[], undefined, null, { message: 'nope' }]) {
      expect(parseHistoryRows(nothing)).toEqual([]);
    }
  });
});

describe('createLiveHistoryProvider', () => {
  const row = (entity_id: string, state: string, unit?: string, at = '2026-12-23T12:00:00+00:00') => ({
    entity_id,
    state,
    attributes: unit === undefined ? {} : { unit_of_measurement: unit },
    last_changed: at,
  });
  // A Home Assistant with these entities and their unit.
  const house = (units: Record<string, string | undefined>, answer: (path: string) => unknown) => {
    const states = Object.fromEntries(
      Object.entries(units).map(([id, unit]) => [id, fakeEntity(id, '1', { unit_of_measurement: unit })]),
    );
    const callApi = vi.fn(async (_method: string, path: string) => answer(path));
    const paths = () => callApi.mock.calls.map(([, path]) => path);
    return { callApi, paths, provider: createLiveHistoryProvider(() => ({ states, callApi }) as never) };
  };

  it('sends a GET with no body', async () => {
    const { callApi, provider } = house({}, () => [[row('sensor.pond_temp', '7')]]);
    const rows = await provider('sensor.pond_temp', START, END);
    expect(rows).toEqual([{ t: START, s: '7' }]);
    // Exactly two arguments. A third one becomes a JSON body, and fetch()
    // throws on a GET with a body: that was the bug that kept live history
    // empty.
    expect(callApi).toHaveBeenCalledTimes(1);
    expect(callApi.mock.calls[0]).toEqual(['GET', historyPeriodPath(['sensor.pond_temp'], START, END)]);
  });

  it('asks once for what is asked in one go, and knows whose rows are whose', async () => {
    // HA leaves out the ones it has nothing of.
    const { paths, provider } = house({}, () => [[row('light.a', 'on')], [row('light.c', 'off')]]);
    const answers = await Promise.all([
      provider('light.a', START, END),
      provider('light.b', START + 2, END + 2),
      provider('light.c', START + 3, END + 3),
    ]);
    expect(answers.map((rows) => rows.map((r) => r.s))).toEqual([['on'], [], ['off']]);
    expect(paths()).toEqual([historyPeriodPath(['light.a', 'light.b', 'light.c'], START, END + 3)]);
    // And again for what is asked later.
    await provider('light.a', START, END);
    expect(paths()).toHaveLength(2);
  });

  it('asks for a day and a week separately, and never for more than fit in an address', async () => {
    const { paths, provider } = house({}, () => []);
    const many = Array.from({ length: 70 }, (_, i) => provider(`light.n${i}`, START, END));
    await Promise.all([...many, provider('light.a', START - 6 * 86_400_000, END)]);
    expect(paths().map((path) => path.split(',').length)).toEqual([60, 10, 1]);
  });

  it('leaves out what was recorded in another unit', async () => {
    const id = 'sensor.shed';
    const later = '2026-12-23T18:00:00+00:00';
    const { paths, provider } = house({ [id]: '\u00b0F', 'sensor.b': 'm³' }, (path) =>
      path.includes('minimal_response')
        ? [
            [row(id, '15', '\u00b0C'), { state: '60', last_changed: later }],
            [row('sensor.b', '3', 'm3'), { state: '4', last_changed: later }],
          ]
        : [[row(id, '15', '\u00b0C'), row(id, '60', '\u00b0F', later)]],
    );
    const [shed, meter] = await Promise.all([provider(id, START, END), provider('sensor.b', START, END)]);
    expect(shed).toEqual([{ t: Date.parse(later), s: '60' }]);
    // Another way to write the same one.
    expect(meter.map((r) => r.s)).toEqual(['3', '4']);
    expect(paths()).toEqual([
      historyPeriodPath([id, 'sensor.b'], START, END, 'first row'),
      historyPeriodPath([id], START, END, 'every row'),
    ]);
  });

  it('does not let the rest wait for that second question, or fall with it', async () => {
    let answer!: () => void;
    const { provider } = house({ 'sensor.a': '%', 'sensor.b': '\u00b0F', 'sensor.c': '\u00b0F' }, (path) => {
      if (path.includes('minimal_response')) {
        return [
          [row('sensor.a', '1', '%')],
          [row('sensor.b', '2', '\u00b0C')],
          [row('sensor.c', '3', '\u00b0C')],
        ];
      }
      if (path.includes('sensor.b')) throw new Error('504');
      return new Promise((resolve) => (answer = () => resolve([[row('sensor.c', '60', '\u00b0F')]])));
    });
    const [a, b, c] = ['sensor.a', 'sensor.b', 'sensor.c'].map((id) => provider(id, START, END));
    expect((await a).map((r) => r.s)).toEqual(['1']);
    await expect(b).rejects.toThrow('504');
    answer();
    expect((await c).map((r) => r.s)).toEqual(['60']);
  });

  it('asks for the attributes only where there is a unit in them', async () => {
    const { paths, provider } = house({ 'sensor.a': '%', 'climate.b': undefined }, () => []);
    await Promise.all([provider('sensor.a', START, END), provider('climate.b', START, END)]);
    expect(paths()).toEqual([
      historyPeriodPath(['sensor.a'], START, END, 'first row'),
      historyPeriodPath(['climate.b'], START, END, 'none'),
    ]);
    expect(paths()[0]).not.toContain('no_attributes');
    expect(paths()[1]).toContain('no_attributes');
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
