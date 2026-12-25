import { describe, expect, it } from 'vitest';
import type { HassEntity } from '../../types';
import { gradeOf, PM25_LIMITS } from './airQuality';
import { climateLine, marksOf, rangeCommand, readClimate, setpointCommand } from './climate';
import {
  fanSpeedCommand,
  fanSpeedOf,
  hasSpeeds,
  percentOfSpeed,
  speedOfPercent,
  speedsOf,
  turnSeconds,
} from './fan';
import {
  chartFor,
  closestTo,
  colorCommand,
  colorName,
  readColor,
  readKelvin,
  skillsOf,
  whiteName,
} from './lightColor';
import { clockTime, nowPlaying, playCommand, playVerb, positionAt, volumeOf } from './media';
import { durationSeconds, readTimer } from './timer';
import { vacuumActions } from './vacuum';
import { climateCommand, readVehicle } from './vehicleStart';
import { evaluateThresholds } from '../pane';

// What the device panes read out of an entity, and what they send. What they show is
// in deviceTiles.test.tsx.
function entity(state: string, attributes: Record<string, unknown> = {}, id = 'x.y'): HassEntity {
  const stamp = '2026-12-24T20:00:00Z';
  return {
    entity_id: id,
    state,
    attributes,
    last_changed: stamp,
    last_updated: stamp,
    context: { id: 'c', user_id: null, parent_id: null },
  };
}

describe('climate', () => {
  const read = (state: string, attributes: Record<string, unknown>) => readClimate(entity(state, attributes));
  const whole = (v: number) => String(v);

  it('says how far the room still has to go, and only while it is going there', () => {
    const line = (state: string, a: Record<string, unknown>) => climateLine(read(state, a), whole);
    expect(line('heat', { hvac_action: 'heating', current_temperature: 68, temperature: 70 })).toBe(
      'Heating, 2\u00b0 to go',
    );
    expect(line('cool', { hvac_action: 'cooling', current_temperature: 73, temperature: 68 })).toBe(
      'Cooling, 5\u00b0 to go',
    );
    // Past its target and still blowing: no "-1 to go".
    expect(line('heat', { hvac_action: 'heating', current_temperature: 71, temperature: 70 })).toBe(
      'Heating',
    );
    expect(line('heat', { hvac_action: 'idle', current_temperature: 68, temperature: 70 })).toBe('Idle');
    expect(line('off', { hvac_action: 'off', current_temperature: 68 })).toBe('Off');
  });

  it('does not take the mode for what it is doing', () => {
    expect(climateLine(read('heat', { current_temperature: 68, temperature: 70 }), whole)).toBe(
      'Set to heat',
    );
  });

  it('has one setpoint or two, never both', () => {
    const range = { target_temp_low: 66, target_temp_high: 74 };
    expect(read('heat_cool', { ...range, temperature: null })).toMatchObject({
      target: null,
      range: { low: 66, high: 74 },
    });
    // Some integrations send all three in every mode.
    expect(read('heat', { ...range, temperature: 70 })).toMatchObject({ target: 70, range: null });
    expect(read('heat', { temperature: 70 })).toMatchObject({ target: 70, range: null });
  });

  it('takes the unit a thermostat sends, and a bare degree sign from one that has none', () => {
    expect(read('heat', { temperature_unit: '\u00b0C' }).unit).toBe('\u00b0C');
    expect(read('heat', {}).unit).toBe('\u00b0');
  });

  it('knows when the device has taken the setpoint', () => {
    const { done, data } = setpointCommand(71);
    expect(data).toEqual({ temperature: 71 });
    expect(done?.(entity('heat', { temperature: 70 }))).toBe(false);
    expect(done?.(entity('heat', { temperature: 71 }))).toBe(true);
  });

  it('takes a setpoint the device rounded, but not the one it had before', () => {
    // 69 in half degrees Celsius is 68.9.
    const { done } = setpointCommand(69, 1);
    const before = entity('heat', { temperature: 68.6 });
    expect(done?.(before, before)).toBe(false);
    expect(done?.(entity('heat', { temperature: 68.9 }), before)).toBe(true);
    expect(done?.(entity('heat', { temperature: 70 }), before)).toBe(false);
    const range = rangeCommand(69, 76, 1);
    const at = (low: number, high: number) =>
      entity('heat_cool', { target_temp_low: low, target_temp_high: high });
    const was = at(68, 76.1);
    expect(range.done?.(was, was)).toBe(false);
    expect(range.done?.(at(68.9, 76), was)).toBe(true);
    expect(range.done?.(at(68.9, 74), was)).toBe(false);
  });

  it('marks its scale in fives, or in ones for a narrow range', () => {
    expect(marksOf(50, 70)).toEqual([50, 55, 60, 65, 70]);
    expect(marksOf(16, 20)).toEqual([16, 17, 18, 19, 20]);
  });
});

describe('light color', () => {
  it('keeps the saturation the bulb reports, and invents no color', () => {
    expect(readColor({ hs_color: [340, 20] })?.hs).toEqual([340, 20]);
    expect(readColor({ rgb_color: [255, 128, 64] })?.hs[1]).toBeCloseTo(75, 0);
    expect(readColor({})).toBeNull();
    expect(readColor({ rgb_color: [255, 'x', 0] })).toBeNull();
  });

  it('calls a color what a person would', () => {
    expect(colorName([20, 75])).toBe('Orange');
    expect(colorName([355, 90])).toBe('Red');
    expect(colorName([225, 30])).toBe('Pale blue');
    expect(colorName([0, 0])).toBe('White');
    expect(whiteName(2700)).toBe('Warm white');
    expect(whiteName(6000)).toBe('Cool white');
  });

  it('reads the temperature of a white, old unit or new, and none of a color', () => {
    expect(readKelvin({ color_mode: 'color_temp', color_temp_kelvin: 2700 })).toBe(2700);
    expect(readKelvin({ color_mode: 'color_temp', color_temp: 250 })).toBe(4000);
    expect(readKelvin({ color_mode: 'hs', color_temp_kelvin: 2700 })).toBeNull();
  });

  it('gives a light the chart it can use', () => {
    const color = skillsOf({ supported_color_modes: ['hs'] });
    const both = skillsOf({ supported_color_modes: ['hs', 'color_temp'], max_color_temp_kelvin: 6000 });
    const white = skillsOf({ supported_color_modes: ['color_temp'] });
    expect(chartFor(color, 8, 4)).toHaveLength(32);
    expect(chartFor(color, 8, 1).map((s) => s.kelvin)).toEqual(Array(8).fill(undefined));
    expect(
      chartFor(both, 4, 2)
        .slice(0, 4)
        .every((s) => s.kelvin != null),
    ).toBe(true);
    // Nothing but whites, in one row, whatever the pane has room for.
    expect(chartFor(white, 5, 4)).toHaveLength(5);
    expect(chartFor(white, 5, 4).every((s) => s.kelvin != null)).toBe(true);
  });

  it('gives every swatch a name of its own', () => {
    const lights = [['hs'], ['hs', 'color_temp'], ['color_temp']].map((modes) =>
      skillsOf({ supported_color_modes: modes, min_color_temp_kelvin: 2000, max_color_temp_kelvin: 6500 }),
    );
    for (const skills of lights) {
      for (const [columns, rows] of [
        [4, 1],
        [8, 1],
        [5, 2],
        [8, 3],
        [8, 4],
        [8, 5],
      ]) {
        const names = chartFor(skills, columns, rows).map((s) => s.name);
        expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
      }
    }
  });

  it('marks the swatch the light shows, and none when no swatch is it', () => {
    const chart = chartFor(skillsOf({ supported_color_modes: ['hs'] }), 8, 1);
    expect(chart[closestTo(chart, [20, 75], null)].name).toBe('Orange');
    expect(closestTo(chart, null, null)).toBe(-1);
    // Four swatches: warm white, white, red, blue. Orange is not one of them.
    const few = chartFor(skillsOf({ supported_color_modes: ['hs'] }), 4, 1);
    expect(closestTo(few, [20, 75], null)).toBe(-1);
  });

  it('sends the hue and the strength together', () => {
    expect(colorCommand([120.4, 60.2]).data).toEqual({ hs_color: [120, 60] });
    const { done } = colorCommand([358, 100]);
    // Around the end of the wheel: 1 is three degrees from 358.
    expect(done?.(entity('on', { hs_color: [1, 99] }))).toBe(true);
    expect(done?.(entity('off', { hs_color: [358, 100] }))).toBe(false);
  });
});

describe('fan', () => {
  it('is at zero when it is off, whatever percentage it kept', () => {
    expect(fanSpeedOf(entity('off', { percentage: 50 }))).toBe(0);
    expect(fanSpeedOf(entity('on', { percentage: 33.33 }))).toBe(33);
    expect(fanSpeedOf(entity('on'))).toBe(100);
  });

  it('turns off at zero', () => {
    expect(fanSpeedCommand(0)).toMatchObject({ service: 'turn_off', data: undefined });
    expect(fanSpeedCommand(50)).toMatchObject({ service: 'set_percentage', data: { percentage: 50 } });
  });

  it('chooses every speed it has, by the numbers Home Assistant reports for them', () => {
    // What an integration makes of a percentage (util/percentage.py): rounded up.
    const speedFor = (percent: number, n: number) => Math.ceil((percent * n) / 100);
    for (const n of [3, 4, 6, 8, 100]) {
      const speeds = Array.from({ length: n }, (_, i) => i + 1);
      expect(speeds.map((k) => speedFor(percentOfSpeed(k, n), n))).toEqual(speeds);
      expect(speeds.map((k) => speedOfPercent(percentOfSpeed(k, n), n))).toEqual(speeds);
    }
    expect([1, 2, 3, 4, 5, 6].map((k) => percentOfSpeed(k, 6))).toEqual([16, 33, 50, 66, 83, 100]);
    expect(speedsOf(entity('on', { percentage_step: 16.666666666666668 }))).toBe(6);
  });

  it('still has its speeds while a preset runs it and nobody knows how fast', () => {
    const fan = entity('on', { supported_features: 1 + 8, percentage: null, preset_mode: 'auto' });
    expect(hasSpeeds(fan)).toBe(true);
    expect(fanSpeedOf(fan)).toBeNull();
    expect(hasSpeeds(entity('on', { supported_features: 8, percentage: 100 }))).toBe(false);
  });

  it('never turns faster than once in two seconds', () => {
    expect(turnSeconds(100)).toBe(2);
    expect(turnSeconds(400)).toBe(2);
    expect(turnSeconds(0)).toBe(6);
  });
});

describe('air quality', () => {
  it('names a reading by the US breakpoints', () => {
    expect([9, 9.1, 35.4, 36, 60, 200, 300].map(gradeOf)).toEqual([
      'Good',
      'Moderate',
      'Moderate',
      'Poor',
      'Unhealthy',
      'Very unhealthy',
      'Hazardous',
    ]);
  });

  it('is worth a look from Poor up, and never an alarm', () => {
    expect(evaluateThresholds(12, PM25_LIMITS)).toBe('ok');
    expect(evaluateThresholds(36, PM25_LIMITS)).toBe('warn');
    expect(evaluateThresholds(400, PM25_LIMITS)).toBe('warn');
  });
});

describe('media', () => {
  const song = { media_title: 'Time', media_artist: 'Pink Floyd', media_duration: 412, media_position: 100 };
  const stamp = Date.parse('2026-12-24T20:00:00Z');

  it('counts on from the last position while it plays, and stands still when it does not', () => {
    const at = { ...song, media_position_updated_at: '2026-12-24T20:00:00Z' };
    expect(positionAt(entity('playing', at), stamp + 30_000)).toBe(130);
    expect(positionAt(entity('paused', at), stamp + 30_000)).toBe(100);
    // Never past the end, however long ago the last word was.
    expect(positionAt(entity('playing', at), stamp + 3_600_000)).toBe(412);
    expect(positionAt(entity('playing', { media_title: 'Live' }), stamp)).toBeNull();
  });

  it('is not playing what it played before it went idle', () => {
    expect(nowPlaying(entity('idle', song))).toBeNull();
    expect(nowPlaying(entity('off', song))).toBeNull();
    expect(nowPlaying(entity('playing'))).toBeNull();
    expect(nowPlaying(entity('paused', song))).toMatchObject({ title: 'Time', by: 'Pink Floyd' });
  });

  it('names a series where there is no artist', () => {
    const show = {
      media_title: 'Pilot',
      media_series_title: 'Farm',
      media_season: 2,
      media_episode: 7,
      app_name: 'Plex',
    };
    expect(nowPlaying(entity('playing', show))).toMatchObject({ by: 'Farm', from: 'Season 2, Episode 7' });
  });

  it('writes a time that ticks', () => {
    expect([0, 59.9, 412, 4100].map(clockTime)).toEqual(['0:00', '0:59', '6:52', '1:08:20']);
  });

  it('asks for the state it wants, by name where the player has both', () => {
    expect(playVerb(entity('playing', { supported_features: 1 + 16384 }))).toBe('pause');
    expect(playVerb(entity('paused', { supported_features: 1 + 16384 }))).toBe('play');
    expect(playCommand('pause').service).toBe('media_pause');
    expect(playCommand('stop').service).toBe('media_stop');
  });

  it('offers nothing a player would refuse', () => {
    // Home Assistant wants Play AND Pause for media_play_pause, so that is never it.
    expect(playVerb(entity('playing', { supported_features: 1 }))).toBe('pause');
    expect(playVerb(entity('paused', { supported_features: 1 }))).toBeNull();
    expect(playVerb(entity('playing', { supported_features: 4096 }))).toBe('stop');
    // A receiver: volume and sources.
    expect(playVerb(entity('on', { supported_features: 4 + 2048 }))).toBeNull();
  });

  it('is silent when muted and says nothing about a volume it does not know', () => {
    expect(volumeOf(entity('playing', { volume_level: 0.35 }))).toBe(35);
    expect(volumeOf(entity('playing', { volume_level: 0.35, is_volume_muted: true }))).toBe(0);
    expect(volumeOf(entity('playing'))).toBeNull();
  });
});

describe('timer', () => {
  const now = Date.parse('2026-12-24T20:00:00Z');

  it('reads the durations Home Assistant writes', () => {
    expect(durationSeconds('0:05:00')).toBe(300);
    expect(durationSeconds('01:30:00')).toBe(5400);
    expect(durationSeconds('')).toBeNull();
    expect(durationSeconds('soon')).toBeNull();
  });

  it('counts down to the moment it ends and not from the attribute that is left behind', () => {
    const running = entity('active', {
      duration: '0:10:00',
      remaining: '0:10:00',
      finishes_at: '2026-12-24T20:04:00Z',
    });
    expect(readTimer(running, now)).toMatchObject({ left: 240, total: 600, over: false });
    expect(readTimer(running, now + 300_000)).toMatchObject({ left: 0, over: true });
  });

  it('holds what is left while it is paused', () => {
    expect(
      readTimer(entity('paused', { duration: '0:10:00', remaining: '0:03:30' }), now + 999_000),
    ).toMatchObject({ state: 'paused', left: 210, ends: null });
  });
});

describe('vacuum', () => {
  const labels = (state: string, supported_features?: number) =>
    vacuumActions(entity(state, supported_features == null ? {} : { supported_features })).map(
      (a) => a.label,
    );

  it('offers what makes sense now', () => {
    expect(labels('docked')).toEqual(['Clean']);
    expect(labels('cleaning')).toEqual(['Pause', 'Dock']);
    expect(labels('paused')).toEqual(['Resume', 'Dock']);
    expect(labels('error')).toEqual(['Find it', 'Dock']);
  });

  it('offers only what it can do', () => {
    // Stop and return home, but no pause and no locate.
    expect(labels('cleaning', 8 + 16)).toEqual(['Stop', 'Dock']);
    expect(labels('error', 8 + 16)).toEqual(['Dock']);
    // It can start, and that is all.
    expect(labels('error', 8192)).toEqual(['Clean']);
    // One that only reports. Home Assistant refused the Clean it had.
    expect(labels('docked', 0)).toEqual([]);
    expect(labels('error', 0)).toEqual([]);
  });
});

describe('vehicle', () => {
  it('reads a battery, a tank, or both', () => {
    expect(readVehicle(entity('parked', { battery_level: 67 }))).toMatchObject({
      level: 67,
      kind: 'battery',
    });
    expect(readVehicle(entity('parked', { fuel_level: 40 }))).toMatchObject({ level: 40, kind: 'fuel' });
    expect(readVehicle(entity('parked', { battery_level: 67, fuel_level: 40 }))).toMatchObject({
      level: 67,
      fuel: 40,
    });
    expect(readVehicle(entity('parked'))).toMatchObject({ level: null, range: null, charging: false });
  });

  it('takes the state of a battery sensor for the level', () => {
    expect(readVehicle(entity('55', { unit_of_measurement: '%' })).level).toBe(55);
    expect(readVehicle(entity('55', { unit_of_measurement: 'mi' })).level).toBeNull();
  });

  it('reads the sensors of a real car, in their own units, before any attribute', () => {
    const battery = entity('14', { unit_of_measurement: '%', range_miles: 5 });
    const km = { unit_of_measurement: 'km' };
    const car = readVehicle(battery, {
      range: entity('71', km),
      charging: entity('charging'),
      odometer: entity('48210', km),
      tires: entity('2.9', { unit_of_measurement: 'bar' }),
    });
    expect(car).toMatchObject({ level: 14, charging: true });
    expect([car.range, car.odometer?.unit, car.tires]).toEqual([
      { text: '71', unit: 'km' },
      'km',
      { text: '2.9', unit: 'bar' },
    ]);
    expect(readVehicle(battery, { charging: entity('on') }).charging).toBe(true);
    expect(readVehicle(battery, { charging: entity('complete') }).charging).toBe(false);
    expect(readVehicle(battery).range).toEqual({ text: '5', unit: 'mi' });
  });

  it('knows the climate is on in any mode', () => {
    expect(climateCommand(true).done?.(entity('heat_cool'))).toBe(true);
    expect(climateCommand(false).done?.(entity('off'))).toBe(true);
    expect(climateCommand(false).done?.(entity('heat'))).toBe(false);
  });
});
