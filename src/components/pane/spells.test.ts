import { describe, expect, it } from 'vitest';
import { DAY_MS, HOUR_MS, MINUTE_MS, type StateSegment } from '../../hass/historySeries';
import { heldSince, heldText, lastStretch, quietText, stateStats, tallyStates, uptimeStats } from './spells';

const NOW = Date.UTC(2026, 11, 24, 12, 0, 0);
// Runs of a state, each lasting `hours`, the last one ending now.
function timeline(...runs: Array<[state: string, hours: number]>): StateSegment[] {
  let end = NOW;
  return [...runs]
    .reverse()
    .map(([state, hours]) => {
      const start = end - hours * HOUR_MS;
      const segment = { state, start, end };
      end = start;
      return segment;
    })
    .reverse();
}
const isOn = (s: string) => s === 'on';
const isOffline = (s: string) => s === 'offline';
const values = (stats: Array<{ value: unknown }>) => stats.map((s) => s.value);

describe('tallyStates', () => {
  it('counts spells and adds up their time', () => {
    const tally = tallyStates(timeline(['on', 1], ['off', 4], ['on', 2]), isOn);
    expect(tally).toEqual({
      events: 2,
      began: 1,
      activeMs: 3 * HOUR_MS,
      knownMs: 7 * HOUR_MS,
      ongoing: true,
    });
    expect(tallyStates(timeline(['off', 7]), isOn)).toMatchObject({ events: 0, activeMs: 0 });
  });

  it('keeps time nobody watched apart, and does not end a spell with it', () => {
    const t = tallyStates(
      timeline(['on', 1], ['unavailable', 0.1], ['on', 1], ['unknown', 0.1], ['on', 1]),
      isOn,
    );
    expect(t.events).toBe(1);
    expect(t.activeMs).toBe(3 * HOUR_MS);
    expect(t.knownMs).toBe(3 * HOUR_MS);
    expect(tallyStates(timeline(['on', 1], ['unavailable', 1], ['off', 1], ['on', 1]), isOn).events).toBe(2);
  });
});

describe('stateStats', () => {
  it('counts the last day of a longer history', () => {
    const week = timeline(['on', 30], ['off', 100], ['on', 2], ['off', 10]);
    expect(values(stateStats(week, isOn, 'Open'))).toEqual(['1', '2']);
    expect(lastStretch(week, DAY_MS)[0].start).toBe(NOW - DAY_MS);
  });

  it('does not count a door that has been open for days as opened once today', () => {
    expect(stateStats(timeline(['off', 50], ['on', 72]), isOn, 'Open')).toEqual([]);
    // Closed two hours ago: for how long is news, how often is not.
    const closed = stateStats(timeline(['on', 72], ['off', 2]), isOn, 'Open', { language: 'en' });
    expect(closed.map((s) => s.label)).toEqual(['Open time']);
    const again = timeline(['on', 72], ['off', 2], ['on', 1]);
    expect(values(stateStats(again, isOn, 'Open'))[0]).toBe('1');
  });

  it('says nothing for a sensor that was offline most of the day', () => {
    expect(stateStats(timeline(['off', 50], ['unavailable', 23], ['off', 1]), isOn, 'Alarm')).toEqual([]);
  });

  it('says nothing when nothing happened, and does not repeat how long this one is', () => {
    expect(stateStats(timeline(['off', 30]), isOn, 'Alarm')).toEqual([]);
    expect(values(stateStats(timeline(['off', 30], ['on', 2]), isOn, 'Alarm'))).toEqual(['1']);
  });
});

describe('uptimeStats', () => {
  const isKnown = (s: string) => s === 'online' || s === 'offline';
  const uptime = (...runs: Array<[string, number]>) =>
    values(uptimeStats(timeline(...runs), isOffline, isKnown, { language: 'en' }));

  it('is a share of the time that is known', () => {
    expect(uptime(['online', 18], ['offline', 6])).toEqual(['75.0', '1']);
    expect(uptime(['online', 30])).toEqual(['100', 'None']);
  });

  it('never rounds an outage away', () => {
    expect(uptime(['online', 20], ['offline', 25 / 3600], ['online', 5])).toEqual(['99.9', '1']);
  });

  it('claims nothing from 13 hours, or from 18 hours of unavailable', () => {
    expect(uptime(['online', 13])).toEqual([]);
    expect(uptime(['online', 30], ['unavailable', 18], ['online', 2])).toEqual([]);
  });
});

describe('quietText', () => {
  it('says so in one line when nothing happened', () => {
    expect(quietText(timeline(['off', 7 * 24]), isOn, 'No alarms')).toBe('No alarms in 7 days');
    expect(quietText(timeline(['off', 24]), isOn, 'No change')).toBe('No change in 24 h');
  });

  it('does not say it when something did, or when nobody was watching', () => {
    expect(quietText(timeline(['off', 20], ['on', 1], ['off', 3]), isOn, 'No alarms')).toBeNull();
    expect(quietText(timeline(['off', 1], ['unavailable', 22], ['off', 1]), isOn, 'No alarms')).toBeNull();
    expect(quietText(timeline(['off', 3]), isOn, 'No alarms')).toBeNull();
    expect(quietText([], isOn, 'No alarms')).toBeNull();
  });
});

describe('heldSince', () => {
  const tenMin = NOW - 10 * MINUTE_MS;

  it('sees through a restart: closed, offline for a minute, closed', () => {
    const door = timeline(['on', 1], ['off', 5], ['unavailable', 1 / 60], ['off', 10 / 60]);
    const held = heldSince('off', tenMin, door);
    expect(held).toEqual({ since: door[1].start, atLeast: false });
    expect(heldText(held, NOW)).toBe('5 h');
  });

  it('says "over" when the history starts in the middle of it', () => {
    const held = heldSince(
      'off',
      tenMin,
      timeline(['off', 24 - 11 / 60], ['unavailable', 1 / 60], ['off', 10 / 60]),
    );
    expect(held.atLeast).toBe(true);
    expect(heldText(held, NOW)).toBe('over 24 h');
  });

  it("believes the entity's own stamp when it is older than the history", () => {
    const month = NOW - 30 * DAY_MS;
    expect(heldSince('off', month, timeline(['off', 24]))).toEqual({ since: month, atLeast: false });
    expect(heldSince('off', month, [])).toEqual({ since: month, atLeast: false });
  });

  it('does not reach past a different state', () => {
    expect(heldSince('off', tenMin, timeline(['off', 5], ['on', 1], ['off', 10 / 60])).since).toBe(tenMin);
  });
});
