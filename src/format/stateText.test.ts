import { describe, expect, it, vi } from 'vitest';
import type { HassEntity } from '../types';
import { changeText, isSafetyEntity, ownWord, sentenceCase, stateText } from './stateText';

function entity(id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity {
  return {
    entity_id: id,
    state,
    attributes,
    last_changed: '2026-12-24T12:00:00+00:00',
    last_updated: '2026-12-24T12:00:00+00:00',
    context: { id: 'ctx', user_id: null, parent_id: null },
  };
}

const binary = (deviceClass: string | undefined, state: string) =>
  entity('binary_sensor.thing', state, deviceClass ? { device_class: deviceClass } : {});

describe('the binary sensor table', () => {
  // binary_sensor/const.py of Home Assistant 2026.12. Paste the new list here when
  // it grows: a class nobody has heard of says On, in the calm look of a lamp.
  const CLASSES = [
    'battery',
    'battery_charging',
    'carbon_monoxide',
    'cold',
    'connectivity',
    'door',
    'garage_door',
    'gas',
    'glass_break',
    'heat',
    'light',
    'lock',
    'moisture',
    'motion',
    'moving',
    'occupancy',
    'opening',
    'plug',
    'presence',
    'problem',
    'running',
    'safety',
    'smoke',
    'sound',
    'tamper',
    'update',
    'vibration',
    'window',
  ];

  it('has a word of its own for both states of every class', () => {
    for (const cls of CLASSES) {
      expect([cls, stateText('binary_sensor', 'on', cls)]).not.toEqual([cls, 'On']);
      expect([cls, stateText('binary_sensor', 'off', cls)]).not.toEqual([cls, 'Off']);
    }
  });

  it('calls broken glass an alarm, and its silence a warning', () => {
    expect(stateText(binary('glass_break', 'on'))).toEqual({ text: 'Detected', status: 'alarm' });
    expect(stateText(binary('glass_break', 'unavailable')).status).toBe('warn');
  });
});

describe('stateText(domain, state), the bare enum form', () => {
  it('spells out weather conditions that are one raw word in HA', () => {
    expect(stateText('weather', 'partlycloudy')).toBe('Partly cloudy');
    expect(stateText('weather', 'clear-night')).toBe('Clear');
    expect(stateText('weather', 'lightning-rainy')).toBe('Lightning, rainy');
    expect(stateText('weather', 'sunny')).toBe('Sunny');
  });

  it('names the climate modes people read wrong as enums', () => {
    expect(stateText('climate', 'heat_cool')).toBe('Heat/Cool');
    expect(stateText('climate', 'fan_only')).toBe('Fan only');
  });

  it('falls back to sentence case for words no table knows', () => {
    expect(stateText('climate', 'heat')).toBe('Heat');
    expect(stateText('climate', 'heating')).toBe('Heating');
    expect(stateText('climate', 'eco')).toBe('Eco');
    expect(stateText('weather', 'some_new-condition')).toBe('Some new condition');
    expect(stateText('vacuum', 'returning')).toBe('Returning');
  });

  it('does not turn unavailable into Offline: that is a fact about an entity', () => {
    expect(stateText('sensor', 'unavailable')).toBe('Unavailable');
    expect(stateText('sensor', 'unknown')).toBe('Unknown');
  });

  it('leaves the capitals of a user-named preset alone', () => {
    expect(stateText('climate', 'Movie Night')).toBe('Movie Night');
  });

  it('takes a device class for binary sensors and covers', () => {
    expect(stateText('binary_sensor', 'on', 'door')).toBe('Open');
    expect(stateText('binary_sensor', 'off', 'moisture')).toBe('Dry');
    expect(stateText('binary_sensor', 'on')).toBe('On');
    expect(stateText('cover', 'closing', 'garage')).toBe('Closing');
  });

  it('prints a zone name exactly as sent', () => {
    expect(stateText('person', 'home')).toBe('Home');
    expect(stateText('person', 'not_home')).toBe('Away');
    expect(stateText('person', 'co-op')).toBe('co-op');
    expect(stateText('device_tracker', 'Lake House')).toBe('Lake House');
  });

  it('is not fooled by a state named like an Object method', () => {
    expect(stateText('weather', 'constructor')).toBe('Constructor');
    expect(stateText('constructor', 'toString')).toBe('ToString');
    expect(stateText('binary_sensor', 'on', 'hasOwnProperty')).toBe('On');
  });

  it('always returns text, even for words that are Object.prototype members', () => {
    // A plain object lookup returned the inherited function for these, and
    // the caller's .toUpperCase() threw (a climate preset called 'toString').
    expect(stateText('climate', 'toString')).toBe('ToString');
    expect(stateText('climate', '__proto__')).toBe('Proto');
    // The domain is a lookup too.
    expect(stateText('constructor', 'keys')).toBe('Keys');
    expect(stateText('__proto__', 'valueOf')).toBe('ValueOf');
    for (const word of ['hasOwnProperty', 'valueOf', 'isPrototypeOf']) {
      expect(typeof stateText('weather', word)).toBe('string');
    }
  });

  it('returns an empty string for an empty state', () => {
    expect(stateText('sensor', '')).toBe('');
  });

  it('prints dates, times and other values exactly as sent', () => {
    // Sentence-casing swaps hyphens for spaces, which would wreck a date.
    expect(stateText('sensor', '2026-05-14')).toBe('2026-05-14');
    expect(stateText('sensor', '2026-05-14T11:00:00+00:00')).toBe('2026-05-14T11:00:00+00:00');
    expect(stateText('sensor', '3:45')).toBe('3:45');
    expect(stateText('sensor', '-4')).toBe('-4');
  });
});

describe('sentenceCase', () => {
  it('swaps separators for spaces and capitalizes the first letter only', () => {
    expect(sentenceCase('not_home')).toBe('Not home');
    expect(sentenceCase('windy-variant')).toBe('Windy variant');
    expect(sentenceCase('__idle__')).toBe('Idle');
  });

  it('returns an empty string for an empty state', () => {
    expect(sentenceCase('')).toBe('');
    expect(sentenceCase('_')).toBe('');
  });
});

describe('stateText(entity), binary sensors by device class', () => {
  it.each([
    ['door', 'Open', 'warn', 'Closed', 'ok'],
    ['window', 'Open', 'warn', 'Closed', 'ok'],
    ['garage_door', 'Open', 'warn', 'Closed', 'ok'],
    ['opening', 'Open', 'warn', 'Closed', 'ok'],
    ['moisture', 'Leak', 'alarm', 'Dry', 'ok'],
    ['smoke', 'Detected', 'alarm', 'Clear', 'ok'],
    ['gas', 'Detected', 'alarm', 'Clear', 'ok'],
    ['carbon_monoxide', 'Detected', 'alarm', 'Clear', 'ok'],
    ['safety', 'Unsafe', 'alarm', 'Safe', 'ok'],
    ['tamper', 'Tampered', 'warn', 'Clear', 'ok'],
    ['problem', 'Problem', 'warn', 'OK', 'ok'],
    ['motion', 'Detected', 'info', 'Clear', 'idle'],
    ['occupancy', 'Detected', 'info', 'Clear', 'idle'],
    ['vibration', 'Detected', 'info', 'Clear', 'idle'],
    ['presence', 'Home', 'info', 'Away', 'idle'],
    ['battery', 'Low', 'warn', 'Normal', 'ok'],
    ['connectivity', 'Connected', 'ok', 'Disconnected', 'warn'],
    ['running', 'Running', 'info', 'Not running', 'idle'],
    ['plug', 'Plugged in', 'info', 'Unplugged', 'idle'],
  ])('%s: on is %s (%s), off is %s (%s)', (deviceClass, onText, onStatus, offText, offStatus) => {
    expect(stateText(binary(deviceClass, 'on'))).toEqual({ text: onText, status: onStatus });
    expect(stateText(binary(deviceClass, 'off'))).toEqual({ text: offText, status: offStatus });
  });

  it('reads a binary_sensor lock the right way round: on means UNLOCKED', () => {
    expect(stateText(binary('lock', 'on'))).toEqual({ text: 'Unlocked', status: 'warn' });
    expect(stateText(binary('lock', 'off'))).toEqual({ text: 'Locked', status: 'ok' });
  });

  it('says On and Off for a binary sensor with no device class', () => {
    expect(stateText(binary(undefined, 'on'))).toEqual({ text: 'On', status: 'info' });
    expect(stateText(binary(undefined, 'off'))).toEqual({ text: 'Off', status: 'idle' });
  });

  it('says On and Off for a device class it has never heard of', () => {
    expect(stateText(binary('brand_new_class', 'on'))).toEqual({ text: 'On', status: 'info' });
  });

  it('keeps red for what needs action now', () => {
    // Every on-word that is an alarm, across the whole table.
    const classes = [
      'battery',
      'battery_charging',
      'carbon_monoxide',
      'cold',
      'connectivity',
      'door',
      'garage_door',
      'gas',
      'heat',
      'light',
      'lock',
      'moisture',
      'motion',
      'moving',
      'occupancy',
      'opening',
      'plug',
      'power',
      'presence',
      'problem',
      'running',
      'safety',
      'smoke',
      'sound',
      'tamper',
      'update',
      'vibration',
      'window',
    ];
    const alarms = classes.filter((c) => stateText(binary(c, 'on')).status === 'alarm');
    expect(alarms).toEqual(['carbon_monoxide', 'gas', 'moisture', 'safety', 'smoke']);
    // And nothing is an alarm when it is off.
    expect(classes.filter((c) => stateText(binary(c, 'off')).status === 'alarm')).toEqual([]);
  });

  it('only uses the device class table for binary sensors', () => {
    // A sensor with device_class door does not exist in HA, and a switch
    // that is on is not "Open".
    expect(stateText(entity('switch.door_chime', 'on', { device_class: 'door' }))).toEqual({
      text: 'On',
      status: 'info',
    });
  });
});

describe('stateText(entity), other domains', () => {
  it('says On and Off for switches, lights and the like', () => {
    expect(stateText(entity('switch.porch_light', 'on'))).toEqual({ text: 'On', status: 'info' });
    expect(stateText(entity('light.kitchen', 'off'))).toEqual({ text: 'Off', status: 'idle' });
    expect(stateText(entity('input_boolean.guest_mode', 'on'))).toEqual({ text: 'On', status: 'info' });
  });

  it('warns about an open garage door cover but not about open blinds', () => {
    const garage = (state: string) => entity('cover.garage_door', state, { device_class: 'garage' });
    expect(stateText(garage('open'))).toEqual({ text: 'Open', status: 'warn' });
    expect(stateText(garage('closed'))).toEqual({ text: 'Closed', status: 'ok' });
    expect(stateText(garage('opening'))).toEqual({ text: 'Opening', status: 'info' });
    expect(stateText(garage('closing'))).toEqual({ text: 'Closing', status: 'info' });

    const blind = (state: string) => entity('cover.office_blind', state, { device_class: 'blind' });
    expect(stateText(blind('open'))).toEqual({ text: 'Open', status: 'idle' });
    expect(stateText(blind('closed'))).toEqual({ text: 'Closed', status: 'idle' });
    expect(stateText(entity('cover.mystery', 'open'))).toEqual({ text: 'Open', status: 'idle' });
  });

  it('knows the lock domain', () => {
    expect(stateText(entity('lock.front', 'locked'))).toEqual({ text: 'Locked', status: 'ok' });
    expect(stateText(entity('lock.front', 'unlocked'))).toEqual({ text: 'Unlocked', status: 'warn' });
    expect(stateText(entity('lock.front', 'unlocking'))).toEqual({ text: 'Unlocking', status: 'info' });
    expect(stateText(entity('lock.front', 'jammed'))).toEqual({ text: 'Jammed', status: 'alarm' });
  });

  it('says Home and Away for people, and prints other zones as sent', () => {
    expect(stateText(entity('person.jake', 'home'))).toEqual({ text: 'Home', status: 'info' });
    expect(stateText(entity('person.jake', 'not_home'))).toEqual({ text: 'Away', status: 'idle' });
    expect(stateText(entity('person.jake', 'Work'))).toEqual({ text: 'Work', status: 'idle' });
    expect(stateText(entity('device_tracker.phone', 'not_home'))).toEqual({ text: 'Away', status: 'idle' });
  });

  it('names weather conditions and climate modes', () => {
    expect(stateText(entity('weather.home', 'partlycloudy'))).toEqual({
      text: 'Partly cloudy',
      status: 'idle',
    });
    expect(stateText(entity('weather.home', 'clear-night'))).toEqual({ text: 'Clear', status: 'idle' });
    expect(stateText(entity('climate.upstairs', 'heat_cool'))).toEqual({ text: 'Heat/Cool', status: 'idle' });
    expect(stateText(entity('climate.upstairs', 'heat'))).toEqual({ text: 'Heat', status: 'idle' });
    expect(stateText(entity('climate.upstairs', 'off'))).toEqual({ text: 'Off', status: 'idle' });
  });

  it('knows an alarm panel', () => {
    const panel = (state: string) => stateText(entity('alarm_control_panel.house', state));
    expect(panel('disarmed')).toEqual({ text: 'Disarmed', status: 'idle' });
    expect(panel('armed_away')).toEqual({ text: 'Armed away', status: 'ok' });
    expect(panel('pending')).toEqual({ text: 'Pending', status: 'warn' });
    expect(panel('triggered')).toEqual({ text: 'Triggered', status: 'alarm' });
  });

  it('sentence-cases an enum no table knows, with no status claim', () => {
    expect(stateText(entity('vacuum.robot', 'returning'))).toEqual({ text: 'Returning', status: 'idle' });
    expect(stateText(entity('sensor.washer', 'spin_cycle'))).toEqual({ text: 'Spin cycle', status: 'idle' });
  });

  it('leaves a date or timestamp state as sent', () => {
    expect(stateText(entity('sensor.next_pickup', '2026-05-14'))).toEqual({
      text: '2026-05-14',
      status: 'idle',
    });
  });
});

describe('stateText(entity), unavailable and unknown come first', () => {
  it('says Offline, as a warning for the entities that guard something', () => {
    expect(stateText(binary('smoke', 'unavailable'))).toEqual({ text: 'Offline', status: 'warn' });
    expect(stateText(binary('door', 'unavailable'))).toEqual({ text: 'Offline', status: 'warn' });
    expect(stateText(entity('lock.front', 'unavailable'))).toEqual({ text: 'Offline', status: 'warn' });
  });

  it('says Offline, as stale, for everything else', () => {
    expect(stateText(binary('motion', 'unavailable'))).toEqual({ text: 'Offline', status: 'stale' });
    expect(stateText(entity('sensor.outdoor_temperature', 'unavailable'))).toEqual({
      text: 'Offline',
      status: 'stale',
    });
    expect(stateText(entity('switch.porch_light', 'unavailable'))).toEqual({
      text: 'Offline',
      status: 'stale',
    });
  });

  it('says No data for unknown', () => {
    expect(stateText(binary('motion', 'unknown'))).toEqual({ text: 'No data', status: 'stale' });
    // It guards nothing, like one that is offline.
    expect(stateText(binary('smoke', 'unknown'))).toEqual({ text: 'No data', status: 'warn' });
    // Unless Home Assistant has only just started.
    const fresh = { ...binary('smoke', 'unknown'), last_changed: new Date().toISOString() };
    expect(stateText(fresh).status).toBe('stale');
    expect(stateText(entity('person.jake', 'unknown'))).toEqual({ text: 'No data', status: 'stale' });
  });

  it('never reads an offline sensor as its calm off state', () => {
    // The bug this order exists for: "not on" used to mean Clear, in green.
    const offline = stateText(binary('moisture', 'unavailable'));
    expect(offline.text).not.toBe('Dry');
    expect(offline.status).not.toBe('ok');
  });
});

describe('stateText(entity), with the formatter HA provides', () => {
  it('prefers its own table in English', () => {
    const formatEntityState = vi.fn(() => 'Wet');
    expect(stateText(binary('moisture', 'on'), { formatEntityState, language: 'en' })).toEqual({
      text: 'Leak',
      status: 'alarm',
    });
    expect(formatEntityState).not.toHaveBeenCalled();
  });

  it('asks HA when no table knows the state', () => {
    const formatEntityState = vi.fn(() => 'Spinning');
    const washer = entity('sensor.washer', 'spin_cycle');
    expect(stateText(washer, { formatEntityState, language: 'en-GB' })).toEqual({
      text: 'Spinning',
      status: 'idle',
    });
    expect(formatEntityState).toHaveBeenCalledWith(washer);
  });

  it('falls back to sentence case when HA only echoes the raw state', () => {
    // What HA's formatter does before its translations have loaded.
    const echo = (e: HassEntity) => e.state;
    expect(stateText(entity('sensor.washer', 'spin_cycle'), { formatEntityState: echo })).toEqual({
      text: 'Spin cycle',
      status: 'idle',
    });
  });

  it('falls back when the formatter returns nothing useful or throws', () => {
    const washer = entity('sensor.washer', 'spin_cycle');
    expect(stateText(washer, { formatEntityState: () => '' }).text).toBe('Spin cycle');
    expect(stateText(washer, { formatEntityState: () => '   ' }).text).toBe('Spin cycle');
    expect(
      stateText(washer, {
        formatEntityState: () => {
          throw new Error('boom');
        },
      }).text,
    ).toBe('Spin cycle');
  });

  it('hands every word to HA on a non-English install, and keeps the status', () => {
    const german: Record<string, string> = { on: 'Nass', off: 'Trocken', unavailable: 'Nicht verfügbar' };
    const formatEntityState = (e: HassEntity) => german[e.state] ?? e.state;
    const opts = { formatEntityState, language: 'de' };
    expect(stateText(binary('moisture', 'on'), opts)).toEqual({ text: 'Nass', status: 'alarm' });
    expect(stateText(binary('moisture', 'off'), opts)).toEqual({ text: 'Trocken', status: 'ok' });
    expect(stateText(binary('moisture', 'unavailable'), opts)).toEqual({
      text: 'Nicht verfügbar',
      status: 'warn',
    });
  });

  it('uses its own words on a non-English install when HA has no formatter', () => {
    expect(stateText(binary('door', 'on'), { language: 'de' })).toEqual({ text: 'Open', status: 'warn' });
  });

  it('treats a missing language as English', () => {
    const formatEntityState = vi.fn(() => 'Wet');
    expect(stateText(binary('moisture', 'on'), { formatEntityState }).text).toBe('Leak');
  });
});

describe('isSafetyEntity', () => {
  it('is true for the sensors that guard something', () => {
    for (const deviceClass of [
      'smoke',
      'moisture',
      'gas',
      'carbon_monoxide',
      'safety',
      'tamper',
      'problem',
      'door',
      'window',
      'garage_door',
      'opening',
      'lock',
    ]) {
      expect(isSafetyEntity(binary(deviceClass, 'off'))).toBe(true);
    }
  });

  it('is true for locks, alarm panels and the covers that are doors', () => {
    expect(isSafetyEntity(entity('lock.front', 'locked'))).toBe(true);
    expect(isSafetyEntity(entity('alarm_control_panel.house', 'disarmed'))).toBe(true);
    expect(isSafetyEntity(entity('cover.garage_door', 'closed', { device_class: 'garage' }))).toBe(true);
  });

  it('is false for everything else', () => {
    expect(isSafetyEntity(binary('motion', 'off'))).toBe(false);
    expect(isSafetyEntity(binary(undefined, 'off'))).toBe(false);
    expect(isSafetyEntity(entity('cover.office_blind', 'open', { device_class: 'blind' }))).toBe(false);
    expect(isSafetyEntity(entity('cover.mystery', 'open'))).toBe(false);
    expect(isSafetyEntity(entity('sensor.outdoor_temperature', '54'))).toBe(false);
    expect(isSafetyEntity(entity('switch.porch_light', 'on'))).toBe(false);
  });
});

describe('ownWord', () => {
  it("keeps the owner's word, and writes the usual one the usual way", () => {
    expect(ownWord('Wide open', 'Open')).toBe('Wide open');
    expect(ownWord('OPEN', 'Open')).toBe('Open');
    expect(ownWord('ZU', 'Closed')).toBe('ZU');
    expect(ownWord(undefined, 'Open')).toBe('Open');
  });
});

describe('changeText', () => {
  const said = (e: HassEntity, name: string) => {
    const { text, status } = changeText(e, name);
    return `${text} (${status})`;
  };

  it('says what happened, in the words of the pane', () => {
    expect(said(binary('door', 'on'), 'Front door')).toBe('Front door opened (info)');
    expect(said(binary('door', 'off'), 'Front door')).toBe('Front door closed (ok)');
    expect(said(entity('lock.front', 'unlocked'), 'Front door')).toBe('Front door unlocked (info)');
    expect(said(entity('lock.front', 'jammed'), 'Front door')).toBe('Front door jammed (alarm)');
    expect(said(entity('cover.garage', 'open', { device_class: 'garage' }), 'Garage')).toBe(
      'Garage opened (info)',
    );
    expect(said(entity('alarm_control_panel.home', 'armed_away'), 'House')).toBe('House armed away (ok)');
    expect(said(entity('alarm_control_panel.home', 'triggered'), 'House')).toBe('House triggered (alarm)');
    expect(said(entity('light.porch', 'on'), 'Porch light')).toBe('Porch light turned on (info)');
    expect(said(binary('connectivity', 'off'), 'Router')).toBe('Router disconnected (warn)');
  });

  it('says what was detected, once', () => {
    expect(said(binary('moisture', 'on'), 'Basement water leak')).toBe(
      'Basement water leak detected (alarm)',
    );
    expect(said(binary('moisture', 'on'), 'Laundry')).toBe('Laundry: Leak detected (alarm)');
    expect(said(binary('smoke', 'on'), 'Kitchen smoke detector')).toBe(
      'Kitchen smoke detector: Smoke detected (alarm)',
    );
    expect(said(binary('motion', 'on'), 'Hall')).toBe('Hall: Motion detected (info)');
    expect(said(binary('moisture', 'off'), 'Basement water leak')).toBe('Basement water leak: Dry (ok)');
  });

  it('has the word itself where there is no verb for it', () => {
    expect(said(entity('person.ann', 'Work'), 'Ann')).toBe('Ann: Work (idle)');
    expect(said(entity('sensor.washer', 'rinse'), 'Washer')).toBe('Washer: Rinse (idle)');
    expect(said(binary('battery', 'on'), 'Remote')).toBe('Remote: Low (warn)');
    // Its state is the time it was pressed.
    expect(said(entity('button.bell', '2026-12-24T12:00:00+00:00'), 'Bell')).toBe('Bell pressed (idle)');
  });

  it("has Home Assistant's word in another language", () => {
    const opts = { language: 'de', formatEntityState: () => 'Offen' };
    expect(changeText(binary('door', 'on'), 'Tür', opts)).toEqual({ text: 'Tür: Offen', status: 'info' });
  });
});
