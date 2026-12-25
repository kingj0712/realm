// Every pane that commands something, on a device of every kind the demo integration
// has. Three questions each time: does the pane say what Home Assistant says, does Home
// Assistant do what was pressed (asked over its API, not of the pane), and is there
// nothing to press that the device cannot do.
//
// The demo's devices are slow on purpose: a cover takes a second for every ten percent, a
// lock two seconds. So each one is moved a little and not from end to end.

import type { Locator } from '@playwright/test';
import { findCutOrOverprinted } from '../tests/panes/measure';
import { board, pane, type Size } from './board';
import { expect, test, type Device } from './device';
import { callService, stateOf, store } from './homeAssistant';

const state = (entityId: string) => async () => (await stateOf(entityId)).state;
const attribute = (entityId: string, name: string) => async () => (await stateOf(entityId)).attributes[name];

const word = (tile: Locator) => tile.locator('.hero-word');
const number = (tile: Locator) => tile.locator('.hero__num');
const button = (where: Locator, name: string | RegExp) => where.getByRole('button', { name, exact: true });
// What can be pressed on a pane. Its label opens the details, on every pane.
const pressable = (tile: Locator) =>
  tile.locator('.tile__body').locator('button, [role="slider"], [role="switch"], [role="radio"]');

const question = (desk: Device) => desk.page.locator('.confirm-modal');
async function answer(desk: Device, verb: string, code?: string) {
  await expect(question(desk)).toBeVisible();
  if (code != null) await question(desk).locator('input').fill(code);
  // It does not listen for the first 300 ms, so that a double press is no answer.
  await desk.page.waitForTimeout(350);
  await question(desk).getByRole('button', { name: verb, exact: true }).click();
  await expect(question(desk)).toHaveCount(0);
}

async function details(desk: Device, id: string): Promise<Locator> {
  await desk.tile(id).locator('.tile__label').click();
  const window = desk.page.locator('.tile-modal');
  await expect(window).toBeVisible();
  return window;
}
async function closeDetails(desk: Device) {
  await desk.page.keyboard.press('Escape');
  await expect(desk.page.locator('.tile-modal')).toHaveCount(0);
}
// The arrow keys: the handle walks while one is down, the command goes when it is let go.
const slide = (where: Locator, name: string, key: string) =>
  where.getByRole('slider', { name, exact: true }).press(key);

// Refusals are asked for in here, and Home Assistant's own page logs them.
const REFUSED = /\[realm\] callService failed/;

test('lights: on and off, how bright, which color, which white', async ({ open }) => {
  const [bed, ceiling, kitchen] = ['light.bed_light', 'light.ceiling_lights', 'light.kitchen_lights'];
  await callService('light.turn_off', { entity_id: bed });
  await callService('light.turn_on', { entity_id: ceiling, brightness: 180, color_temp_kelvin: 2700 });
  await callService('light.turn_on', { entity_id: kitchen, brightness: 180, hs_color: [345, 75] });
  await store(
    board([
      pane('bed', 'ToggleTile', bed),
      pane('word', 'StatusTile', bed),
      pane('ceiling', 'SliderTile', ceiling, 'M'),
      pane('kitchen', 'ColorPickerTile', kitchen, 'L'),
      pane('entrance', 'ColorPickerTile', 'light.entrance_color_white_lights', 'M'),
      pane('hall', 'ToggleTile', 'group.hall'),
    ]),
  );
  const [desk, wall] = [await open(), await open()];

  await expect(word(desk.tile('bed'))).toHaveText('Off');
  // The lamp switches. The rest of the pane opens its details.
  await desk.tile('bed').locator('.lamp').click();
  await expect.poll(state(bed)).toBe('on');
  for (const tile of [desk.tile('bed'), desk.tile('word'), wall.tile('bed')]) {
    await expect(word(tile)).toHaveText('On');
  }
  await expect(word(desk.tile('hall'))).toHaveText('On');
  await desk.tile('hall').locator('.lamp').click();
  await expect.poll(state(bed)).toBe('off');
  await expect(word(wall.tile('bed'))).toHaveText('Off');

  await expect(number(desk.tile('ceiling'))).toHaveText('71');
  await slide(desk.tile('ceiling'), 'Ceiling Lights brightness', 'Home');
  await expect.poll(state(ceiling)).toBe('off');
  await slide(desk.tile('ceiling'), 'Ceiling Lights brightness', 'End');
  await expect.poll(attribute(ceiling, 'brightness')).toBe(255);
  await expect(number(desk.tile('ceiling'))).toHaveText('100');

  const colors = desk.tile('kitchen');
  await expect(colors).toContainText('Red, on');
  await button(colors, 'Blue').click();
  await expect.poll(attribute(kitchen, 'hs_color')).toEqual([226, 100]);
  await expect(colors).toContainText('Blue, on');
  await slide(colors, 'Kitchen Lights white', 'Home');
  await expect.poll(attribute(kitchen, 'color_mode')).toBe('color_temp');
  expect(await attribute(kitchen, 'color_temp_kelvin')()).toBe(2000);
  await expect(colors).toContainText('Warm white, on');
  // One without a color temperature has no slider for it, and says nothing of one.
  await expect(desk.tile('entrance').getByRole('slider')).toHaveCount(1);
  const window = await details(desk, 'entrance');
  await expect(window.getByRole('slider')).toHaveCount(3);
  await closeDetails(desk);
  await desk.shot('30-lights');
});

test('switches: also one that refuses', async ({ open }) => {
  const plug = 'switch.stubborn_plug';
  await callService('switch.turn_off', { entity_id: 'switch.ac' });
  await store(
    board([
      pane('ac', 'ToggleTile', 'switch.ac'),
      pane('lights', 'ButtonTile', 'switch.decorative_lights'),
      pane('plug', 'ToggleTile', plug),
      pane('rooms', 'AreaListTile', {
        label: 'Rooms',
        rows: [
          { label: 'Attic', cells: [{ type: 'toggle', entityId: 'switch.ac' }] },
          { label: 'Shed', cells: [{ type: 'toggle', entityId: plug }] },
        ],
      }),
    ]),
  );
  const desk = await open();
  desk.expectComplaints(REFUSED);
  await desk.tile('ac').locator('.lamp').click();
  await expect.poll(state('switch.ac')).toBe('on');
  await expect(word(desk.tile('ac'))).toHaveText('On');

  const was = await state('switch.decorative_lights')();
  await button(desk.tile('lights'), was === 'on' ? /^Turn off/ : /^Turn on/).click();
  await expect.poll(state('switch.decorative_lights')).toBe(was === 'on' ? 'off' : 'on');

  await desk.tile('plug').locator('.lamp').click();
  await expect(desk.tile('plug')).toContainText('The plug is out of reach');
  await expect(word(desk.tile('plug'))).toHaveText('Off');
  const toast = desk.page.locator('.toast', { hasText: 'Turning on: The plug is out of reach' });
  await expect(toast).toHaveCount(1);
  await expect(button(toast, 'Retry')).toBeVisible();
  expect(await state(plug)()).toBe('off');

  // Said by the pane and its toast, and not by Home Assistant's own page on top.
  await expect(desk.page.getByText('Failed to perform')).toHaveCount(0);
  await desk.shot('31-switches');
});

test('locks: unlocking asks, one jams, one wants a code', async ({ open }) => {
  const [front, bad, safe] = ['lock.front_door', 'lock.poorly_installed_door', 'lock.gun_safe'];
  // How they are after a start, and then this takes no time.
  if ((await state(front)()) !== 'locked') await callService('lock.lock', { entity_id: front });
  if ((await state(bad)()) !== 'unlocked') await callService('lock.unlock', { entity_id: bad });
  await store(
    board([
      pane('front', 'ButtonTile', front),
      pane('toggle', 'ToggleTile', front),
      pane('status', 'StatusTile', front),
      pane('bad', 'ButtonTile', bad),
      pane('badStatus', 'StatusTile', bad),
      pane('safe', 'ButtonTile', safe),
      pane('safeToggle', 'ToggleTile', safe),
    ]),
  );
  const desk = await open();
  desk.expectComplaints(REFUSED);
  for (const id of ['front', 'toggle', 'status']) await expect(word(desk.tile(id))).toHaveText('Locked');
  await expect(word(desk.tile('bad'))).toHaveText('Unlocked');

  // No is no.
  await button(desk.tile('front'), 'Unlock Front Door').click();
  await expect(question(desk)).toContainText('Unlock Front Door?');
  await answer(desk, 'Cancel');
  await desk.tile('toggle').locator('.lamp').click();
  await answer(desk, 'Cancel');
  await desk.page.waitForTimeout(500);
  expect(await state(front)()).toBe('locked');

  // Three at a time: they take two seconds each.
  await button(desk.tile('front'), 'Unlock Front Door').click();
  await answer(desk, 'Unlock');
  await button(desk.tile('bad'), 'Lock Poorly Installed Door').click();
  await expect(question(desk)).toHaveCount(0);
  await button(desk.tile('safe'), 'Unlock Gun safe').click();
  await answer(desk, 'Unlock', '1111');
  await expect(desk.tile('safe')).toContainText('Wrong code');
  await expect(word(desk.tile('safe'))).toHaveText('Locked');
  // The same code is as wrong the second time.
  await expect(desk.page.locator('.toast', { hasText: 'Wrong code' }).getByText('Retry')).toHaveCount(0);

  await expect.poll(state(front)).toBe('unlocked');
  for (const id of ['front', 'toggle', 'status']) await expect(word(desk.tile(id))).toHaveText('Unlocked');
  await expect.poll(state(bad)).toBe('jammed');
  for (const id of ['bad', 'badStatus']) {
    await expect(word(desk.tile(id))).toHaveText('Jammed');
    await expect(desk.tile(id).locator('.tile--alarm')).toHaveCount(1);
  }
  await desk.shot('32-locks');

  await button(desk.tile('safe'), 'Unlock Gun safe').click();
  await answer(desk, 'Unlock', '4321');
  await expect.poll(state(safe)).toBe('unlocked');
  await expect(word(desk.tile('safe'))).toHaveText('Unlocked');
  // There is no place for a code on a Toggle pane, so it only shows this one.
  await expect(pressable(desk.tile('safeToggle'))).toHaveCount(0);
  await expect(word(desk.tile('safeToggle'))).toHaveText('Unlocked');

  // Locking does not ask, and takes the code where it needs one.
  await button(desk.tile('front'), 'Lock Front Door').click();
  await button(desk.tile('safe'), 'Lock Gun safe').click();
  await answer(desk, 'Lock', '4321');
  await expect.poll(state(safe)).toBe('locked');
  await expect.poll(state(front)).toBe('locked');
});

test('covers: position, slats, a garage door that asks', async ({ open }) => {
  const [window, office, roof, gate, garage] = [
    'cover.living_room_window',
    'cover.office_blind',
    'cover.pergola_roof',
    'cover.front_gate',
    'cover.garage_door',
  ];
  for (const id of [gate, garage]) await callService('cover.close_cover', { entity_id: id });
  await store(
    board([
      pane('window', 'BlindsTile', window, 'M'),
      pane('office', 'BlindsTile', office, 'M'),
      pane('roof', 'BlindsTile', roof, 'M'),
      pane('curtains', 'CurtainTile', 'cover.bedroom_curtains', 'M'),
      pane('kitchen', 'BlindsTile', 'cover.kitchen_window', 'M'),
      pane('garage', 'ButtonTile', garage),
      pane('gate', 'ButtonTile', gate),
      pane('door', 'StatusTile', garage),
    ]),
  );
  const desk = await open();
  const position = attribute(window, 'current_position');
  const tilt = attribute(window, 'current_tilt_position');
  const from = Number(await position());
  await expect(number(desk.tile('window'))).toHaveText(String(from));

  // Four steps of five percent. It gets there in two seconds, and the pane goes along.
  await slide(desk.tile('window'), 'Living Room Window position', 'PageDown');
  // At the same time the slats of the roof. They have no position at all.
  await expect(word(desk.tile('roof'))).toHaveText('Open');
  await expect(button(desk.tile('roof'), 'Open Pergola Roof')).toBeDisabled();
  await button(desk.tile('roof'), 'Close Pergola Roof').click();
  await expect.poll(attribute(roof, 'current_tilt_position')).toBeLessThan(60);
  await button(desk.tile('roof'), 'Stop Pergola Roof').click();
  await expect.poll(state(roof)).toBe('open');
  await expect(desk.tile('roof').locator('.request-line')).toHaveCount(0);
  const slats = Number(await attribute(roof, 'current_tilt_position')());
  // Open at 60, shut at 0.
  await expect(number(desk.tile('roof'))).toHaveText(String(Math.round((slats / 60) * 100)));
  await expect.poll(position).toBe(from - 20);
  await expect(number(desk.tile('window'))).toHaveText(String(from - 20));

  // This one is as shut at 100 as it is at 0, and open in the middle.
  let inside = await details(desk, 'office');
  await expect(inside).toContainText('0% open');
  const turned = Number(await attribute(office, 'current_tilt_position')());
  await slide(inside, 'Office Blind slats', 'PageDown');
  await expect.poll(attribute(office, 'current_tilt_position')).toBe(turned - 20);
  await expect(inside.locator('.named-control', { hasText: 'Slats' })).toContainText('40% open');
  await slide(inside, 'Office Blind slats', 'End');
  await closeDetails(desk);
  inside = await details(desk, 'window');
  await slide(inside, 'Living Room Window slats', 'ArrowDown');
  await slide(inside, 'Living Room Window slats', 'ArrowDown');
  await expect.poll(tilt).toBe(40);
  await closeDetails(desk);
  await button(desk.tile('window'), 'Open Living Room Window').click();
  await expect(word(desk.tile('window')).or(number(desk.tile('window')))).toBeVisible();
  await expect.poll(state(window)).toBe('opening');
  await expect.poll(position).toBe(from);
  await button(desk.tile('window'), 'Stop Living Room Window').click();
  await expect.poll(state(window)).toBe('open');

  // One without a position or slats: two buttons, no slider.
  await expect(desk.tile('kitchen').getByRole('slider')).toHaveCount(0);

  await expect(word(desk.tile('garage'))).toHaveText('Closed');
  for (const [id, name] of [
    ['garage', 'Garage Door'],
    ['gate', 'Front Gate'],
  ]) {
    await button(desk.tile(id), `Open ${name}`).click();
    await expect(question(desk)).toContainText(`Open ${name}?`);
    await answer(desk, 'Cancel');
  }
  await desk.page.waitForTimeout(500);
  expect(await state(garage)()).toBe('closed');
  await button(desk.tile('garage'), 'Open Garage Door').click();
  await answer(desk, 'Open');
  await expect.poll(state(garage)).toBe('open');
  await expect(word(desk.tile('door'))).toHaveText('Open');
  // Open for longer than it should be is a warning. Closing it asks nothing.
  await expect(desk.tile('garage').locator('.tile--warn')).toHaveCount(1);
  await desk.shot('33-covers');
  await button(desk.tile('garage'), 'Close Garage Door').click();
  await expect.poll(state(garage)).toBe('closed');
});

test('valves: what one can do, and how far it is open', async ({ open }) => {
  await store(
    board([
      pane('orchard', 'ButtonTile', 'valve.orchard'),
      pane('front', 'ButtonTile', 'valve.front_garden'),
      pane('trees', 'ButtonTile', 'valve.trees', 'M'),
      pane('toggle', 'ToggleTile', 'valve.orchard'),
      pane(
        'water',
        'IrrigationTile',
        {
          label: 'Garden',
          zones: [
            { entityId: 'valve.orchard', label: 'Orchard' },
            { entityId: 'switch.ac', label: 'Pump' },
          ],
        },
        'M',
      ),
    ]),
  );
  const desk = await open();
  await expect(word(desk.tile('orchard'))).toHaveText('Closed');
  // Closed, and its lamp was lit: it did not say off.
  await expect(desk.tile('toggle').locator('.lamp')).toHaveAttribute('aria-pressed', 'false');
  await expect(desk.tile('trees')).toContainText('30% open');
  // At the same time: each of them takes two seconds.
  await desk.tile('water').getByRole('switch', { name: 'Orchard' }).click();
  await button(desk.tile('front'), 'Close Front Garden').click();
  await button(desk.tile('trees'), 'Open Trees').click();
  await expect.poll(state('valve.trees')).toBe('opening');
  await button(desk.tile('trees'), 'Stop Trees').click();
  await expect.poll(state('valve.trees')).toBe('open');
  await expect.poll(state('valve.orchard')).toBe('open');
  await expect(word(desk.tile('orchard'))).toHaveText('Open');
  await expect.poll(state('valve.front_garden')).toBe('closed');
  await expect(word(desk.tile('front'))).toHaveText('Closed');
  await desk.shot('34-valves');
  await button(desk.tile('front'), 'Open Front Garden').click();
  await desk.tile('toggle').locator('.lamp').click();
  await expect.poll(state('valve.orchard')).toBe('closed');
  await expect.poll(state('valve.front_garden')).toBe('open');
});

test('climate: heat, cool, a range, presets and the fan', async ({ open }) => {
  const [pump, hvac, ecobee] = ['climate.heatpump', 'climate.hvac', 'climate.ecobee'];
  await callService('climate.set_hvac_mode', { entity_id: pump, hvac_mode: 'heat' });
  await callService('climate.set_temperature', { entity_id: pump, temperature: 20 });
  await callService('climate.set_hvac_mode', { entity_id: hvac, hvac_mode: 'cool' });
  await store(
    board([
      pane('pump', 'SetpointTile', pump, 'M'),
      pane('hvac', 'ClimateThermostatTile', hvac, 'L'),
      pane('small', 'SetpointTile', hvac),
      pane('ecobee', 'ClimateThermostatTile', ecobee, 'L'),
      pane('off', 'ButtonTile', hvac, 'M'),
    ]),
  );
  const desk = await open();
  const target = attribute(pump, 'temperature');
  // 25 in the room and 20 asked for: it says heating all the same, and there is nothing
  // left to go. Nor may the dial draw the way from one to the other.
  await expect(number(desk.tile('pump'))).toHaveText('25');
  await expect(desk.tile('pump')).toContainText('Heating');
  await expect(desk.tile('pump')).not.toContainText('to go');
  await expect(desk.tile('hvac').locator('.climate-dial .dial__fill')).toHaveCount(1);
  // Three quick presses are one command.
  const raise = button(desk.tile('pump'), 'Raise HeatPump target');
  await raise.click();
  await raise.click();
  await raise.click();
  await expect.poll(target).toBe(23);
  await desk.tile('pump').getByRole('radio', { name: 'Off' }).click();
  await expect.poll(state(pump)).toBe('off');
  await expect(desk.tile('pump').locator('.tile__context')).toHaveText('Off');

  await expect(number(desk.tile('hvac'))).toHaveText('22');
  await expect(desk.tile('hvac')).toContainText('Cooling, 1° to go');
  await expect(desk.tile('hvac')).toContainText('Humidity 54%');
  await button(desk.tile('hvac'), /^Fan/).click();
  await desk.page.getByRole('menuitemradio', { name: 'Auto low' }).click();
  await expect.poll(attribute(hvac, 'fan_mode')).toBe('auto_low');
  await button(desk.tile('hvac'), /^Mode/).click();
  // Every mode of the thermostat, and no other.
  const modes = (await attribute(hvac, 'hvac_modes')()) as string[];
  await expect(desk.page.getByRole('menuitemradio')).toHaveCount(modes.length);
  await desk.page.getByRole('menuitemradio', { name: 'Heat', exact: true }).click();
  await expect.poll(state(hvac)).toBe('heat');
  await expect(word(desk.tile('off'))).toHaveText('Heat');

  // A range: two numbers, and neither may cross the other.
  const range = desk.tile('ecobee');
  await expect(range).toContainText('Set to heat/cool');
  await button(range, 'Raise Ecobee heat to').click();
  await expect.poll(attribute(ecobee, 'target_temp_low')).toBe(22);
  expect(await attribute(ecobee, 'target_temp_high')()).toBe(24);
  await button(range, 'Lower Ecobee cool to').click();
  await expect.poll(attribute(ecobee, 'target_temp_high')).toBe(23);
  await expect(button(range, 'Raise Ecobee heat to')).toBeDisabled();
  await expect(button(range, 'Lower Ecobee cool to')).toBeDisabled();
  const inside = await details(desk, 'ecobee');
  await inside.getByRole('radio', { name: 'Away' }).click();
  await expect.poll(attribute(ecobee, 'preset_mode')).toBe('away');
  await closeDetails(desk);
  await button(desk.tile('off'), 'Turn off Hvac').click();
  await expect.poll(state(hvac)).toBe('off');
  await desk.shot('35-climate');
});

test('fans: speeds, presets and the direction', async ({ open }) => {
  const [fan, preset] = ['fan.living_room_fan', 'fan.preset_only_limited_fan'];
  for (const id of [fan, preset]) await callService('fan.turn_off', { entity_id: id });
  await store(
    board([
      pane(
        'duo',
        'LightFanTile',
        {
          label: 'Bedroom',
          lightEntityId: 'light.ceiling_lights',
          fanEntityId: fan,
        },
        'L',
      ),
      pane('air', 'AirPurifierTile', { label: 'Purifier', fanEntityId: fan }, 'M'),
      pane('simple', 'AirPurifierTile', { label: 'Preset only', fanEntityId: preset }, 'M'),
      pane('toggle', 'ToggleTile', preset),
    ]),
  );
  const desk = await open();
  const speed = attribute(fan, 'percentage');
  // Without a sensor for the air the machine is all there is, and it is said once.
  await expect(desk.tile('air')).not.toContainText('Purifier off');
  await desk.tile('duo').getByRole('slider', { name: 'Bedroom fan speed' }).press('End');
  await expect.poll(speed).toBe(100);
  await expect(desk.tile('air')).toContainText('Fan at 100%');
  // Three speeds: 33, 66 and 100. The lowest has to be one of them.
  await desk.tile('air').getByRole('slider', { name: 'Purifier speed' }).press('ArrowLeft');
  await expect.poll(speed).toBe(66);
  await desk.tile('air').getByRole('radio', { name: 'Sleep' }).click();
  await expect.poll(attribute(fan, 'preset_mode')).toBe('sleep');
  await expect(desk.tile('air')).toContainText('Sleep');
  const inside = await details(desk, 'duo');
  await inside.getByRole('radio', { name: 'Reverse' }).click();
  await expect.poll(attribute(fan, 'direction')).toBe('reverse');
  await closeDetails(desk);
  await desk.tile('air').locator('.lamp').click();
  await expect.poll(state(fan)).toBe('off');

  // Home Assistant refuses a speed for this one.
  await expect(desk.tile('simple').getByRole('slider')).toHaveCount(0);
  await desk.tile('toggle').locator('.lamp').click();
  await expect.poll(state(preset)).toBe('on');
  await desk.tile('simple').getByRole('radio', { name: 'Smart' }).click();
  await expect.poll(attribute(preset, 'preset_mode')).toBe('smart');
  await desk.shot('36-fans');
});

test('robots: clean, mow, stop on the way, and the ones that only report', async ({ open }) => {
  const [vacuum, basic, minimal, mower] = [
    'vacuum.demo_vacuum_0_ground_floor',
    'vacuum.demo_vacuum_2_second_floor',
    'vacuum.demo_vacuum_3_third_floor',
    'lawn_mower.my_lawn_mower',
  ];
  await store(
    board([
      pane('vacuum', 'VacuumTile', { entityId: vacuum, label: 'Ground floor' }, 'L'),
      pane('basic', 'VacuumTile', { entityId: basic, label: 'Second floor' }, 'M'),
      pane('minimal', 'VacuumTile', { entityId: minimal, label: 'Third floor' }, 'M'),
      pane('button', 'ButtonTile', { entityId: minimal, label: 'Third floor' }),
      pane('mower', 'ButtonTile', { entityId: mower, label: 'Mower' }, 'M'),
      pane('toggle', 'ToggleTile', { entityId: mower, label: 'Mower' }),
    ]),
  );
  const desk = await open();
  await expect(word(desk.tile('vacuum'))).toHaveText('Docked');
  await button(desk.tile('vacuum'), 'Clean, Ground floor').click();
  await expect.poll(state(vacuum)).toBe('cleaning');
  await expect(word(desk.tile('vacuum'))).toHaveText('Cleaning');
  await button(desk.tile('vacuum'), 'Pause, Ground floor').click();
  await expect.poll(state(vacuum)).toBe('paused');
  await button(desk.tile('vacuum'), 'Resume, Ground floor').click();
  await expect.poll(state(vacuum)).toBe('cleaning');
  const inside = await details(desk, 'vacuum');
  await inside.getByRole('radio', { name: 'Max' }).click();
  await expect.poll(attribute(vacuum, 'fan_speed')).toBe('max');
  await closeDetails(desk);
  await button(desk.tile('vacuum'), 'Dock, Ground floor').click();
  await expect.poll(state(vacuum)).toBe('returning');
  await expect(word(desk.tile('vacuum'))).toHaveText('Returning');

  // This one can start and stop, but not pause, and does not find its way home.
  await button(desk.tile('basic'), 'Clean, Second floor').click();
  await expect.poll(state(basic)).toBe('cleaning');
  await expect(desk.tile('basic').locator('.tile__footer .btn')).toHaveText(['Stop']);
  await button(desk.tile('basic'), 'Stop, Second floor').click();
  await expect.poll(state(basic)).toBe('idle');
  // And this one says where it is, and Home Assistant refuses anything else.
  for (const id of ['minimal', 'button']) {
    await expect(word(desk.tile(id))).toHaveText('Docked');
    await expect(pressable(desk.tile(id))).toHaveCount(0);
  }

  await button(desk.tile('mower'), 'Mow Mower').click();
  await expect.poll(state(mower)).toBe('mowing');
  await button(desk.tile('mower'), 'Pause Mower').click();
  await expect.poll(state(mower)).toBe('paused');
  await button(desk.tile('mower'), 'Dock Mower').click();
  await expect.poll(state(mower)).toBe('returning');
  // Neither on nor off: a Toggle pane has nothing to switch, and its lamp was lit.
  await expect(pressable(desk.tile('toggle'))).toHaveCount(0);
  await desk.shot('37-robots');
});

test('players: play, volume, source, and the one that can only be looked at', async ({ open }) => {
  const [film, music, lounge, browse] = [
    'media_player.living_room',
    'media_player.kitchen',
    'media_player.lounge_room',
    'media_player.browse',
  ];
  await store(
    board([
      pane('film', 'MediaPlayerTile', film, 'M'),
      pane('music', 'MediaPlayerTile', music, 'M'),
      pane('lounge', 'MediaPlayerTile', lounge, 'L'),
      pane('browse', 'MediaPlayerTile', browse, 'M'),
      pane('short', 'MediaPlayerTile', browse),
      pane('button', 'ButtonTile', music),
      pane('toggle', 'ToggleTile', browse),
    ]),
  );
  const desk = await open();
  const title = (id: string) => desk.tile(id).locator('.media-title');
  await expect(title('film')).toHaveText(String(await attribute(film, 'media_title')()));
  await expect(desk.tile('film').getByRole('slider', { name: 'Position' })).toHaveCount(1);
  // This one says how long a song is and never where it is in it.
  await expect(desk.tile('music')).not.toContainText('0:00');

  await button(desk.tile('music'), 'Pause Kitchen').click();
  await expect.poll(state(music)).toBe('paused');
  await expect(desk.tile('music')).toContainText('Paused');
  await button(desk.tile('music'), 'Play Kitchen').click();
  await expect.poll(state(music)).toBe('playing');
  const before = await attribute(music, 'media_title')();
  await button(desk.tile('music'), 'Next').click();
  await expect.poll(attribute(music, 'media_title')).not.toBe(before);
  await expect(title('music')).toHaveText(String(await attribute(music, 'media_title')()));

  let inside = await details(desk, 'music');
  await inside.getByRole('slider', { name: 'Kitchen volume' }).press('PageDown');
  await expect.poll(attribute(music, 'volume_level')).toBe(0.8);
  await button(inside, 'Mute').click();
  await expect.poll(attribute(music, 'is_volume_muted')).toBe(true);
  await button(inside, 'Sound on').click();
  await expect.poll(attribute(music, 'is_volume_muted')).toBe(false);
  await closeDetails(desk);

  inside = await details(desk, 'lounge');
  await inside.getByRole('radio', { name: 'youtube' }).click();
  await expect.poll(attribute(lounge, 'source')).toBe('youtube');
  // Its volume cannot be set, so there is no word about it either.
  await expect(inside).not.toContainText('Volume');
  await closeDetails(desk);
  await expect(desk.tile('lounge')).toContainText('youtube');

  await button(desk.tile('button'), 'Turn off Kitchen').click();
  await expect.poll(state(music)).toBe('off');
  await button(desk.tile('music'), 'Turn on Kitchen').click();
  await expect.poll(state(music)).toBe('playing');
  for (const id of ['browse', 'short', 'toggle']) {
    await expect(word(desk.tile(id))).toHaveText('Playing');
    await expect(pressable(desk.tile(id))).toHaveCount(0);
  }
  await desk.shot('38-players');
});

test('the alarm panel wants its code, both ways', async ({ open }) => {
  const alarm = 'alarm_control_panel.security';
  await store(
    board([
      pane('panel', 'ButtonTile', alarm, 'M'),
      pane('status', 'StatusTile', alarm),
      pane('toggle', 'ToggleTile', alarm),
    ]),
  );
  const desk = await open();
  desk.expectComplaints(REFUSED);
  await expect(word(desk.tile('panel'))).toHaveText('Disarmed');
  await expect(pressable(desk.tile('toggle'))).toHaveCount(0);
  await button(desk.tile('panel'), 'Arm away Security').click();
  await answer(desk, 'Arm away', '9999');
  await expect(desk.tile('panel').locator('.request-line--failed')).toHaveText(/invalid alarm code/i);
  expect(await state(alarm)()).toBe('disarmed');
  await button(desk.tile('panel'), 'Arm home Security').click();
  await answer(desk, 'Arm home', '1234');
  await expect.poll(state(alarm)).toBe('arming');
  await expect(word(desk.tile('panel'))).toHaveText('Arming');
  await expect.poll(state(alarm), { timeout: 15_000 }).toBe('armed_home');
  await expect(word(desk.tile('status'))).toHaveText('Armed home');
  await desk.shot('39-alarm');
  await callService('alarm_control_panel.alarm_trigger', { entity_id: alarm });
  await expect(word(desk.tile('panel'))).toHaveText(/^(Triggered|Alarm)$/);
  for (const id of ['panel', 'status', 'toggle']) {
    await expect(desk.tile(id).locator('.tile--alarm')).toHaveCount(1);
  }
  await button(desk.tile('panel'), 'Disarm Security').click();
  await answer(desk, 'Disarm', '1234');
  await expect.poll(state(alarm)).toBe('disarmed');
});

test('buttons, a scene, a script and a kitchen timer', async ({ open }) => {
  const [ceiling, bed] = ['light.ceiling_lights', 'light.bed_light'];
  await callService('light.turn_on', { entity_id: [ceiling, bed], brightness: 200 });
  await store(
    board([
      pane('push', 'ButtonTile', 'button.push'),
      pane('pump', 'ButtonTile', 'input_button.restart_pump'),
      pane('scene', 'SceneButtonTile', 'scene.movie_night', 'M'),
      pane('sceneButton', 'ButtonTile', 'scene.movie_night'),
      pane('script', 'ButtonTile', 'script.good_night'),
      pane('scriptToggle', 'ToggleTile', 'script.good_night'),
      pane('timer', 'TimerTile', 'timer.oven', 'M'),
      pane(
        'speed',
        'SpeedTestTile',
        { entityId: 'sensor.line_download', label: 'Line', downloadEntityId: 'sensor.line_download' },
        'M',
      ),
    ]),
  );
  const desk = await open();
  const pressed = await state('button.push')();
  await expect(desk.tile('push')).toContainText(pressed === 'unknown' ? 'Not pressed yet' : 'Last pressed');
  await button(desk.tile('push'), 'Run Push').click();
  await expect.poll(state('button.push')).not.toBe(pressed);
  await expect(desk.tile('push')).toContainText('Last pressed');
  await button(desk.tile('pump'), 'Restart Restart pump').click();
  await expect(desk.tile('pump')).toContainText('Last pressed');

  await button(desk.tile('scene'), 'Run scene, Movie night').click();
  await expect.poll(state(bed)).toBe('off');
  await expect.poll(attribute(ceiling, 'brightness')).toBe(77);
  await expect(desk.tile('scene')).toContainText('Last run');
  await expect(desk.tile('scene')).toContainText('30%');

  await button(desk.tile('script'), 'Run Good night').click();
  await expect.poll(state('script.good_night')).toBe('on');
  await expect.poll(state(ceiling)).toBe('off');
  await expect(word(desk.tile('script'))).toHaveText('Running');
  // It runs for half a minute, and can be stopped from either.
  await desk.tile('scriptToggle').locator('.lamp').click();
  await expect.poll(state('script.good_night')).toBe('off');
  await expect(word(desk.tile('script'))).toHaveText('Ready');

  await button(desk.tile('timer'), /^Start/)
    .first()
    .click();
  await expect.poll(state('timer.oven')).toBe('active');
  await expect(desk.tile('timer')).toContainText('9:5');
  await button(desk.tile('timer'), /^Pause/)
    .first()
    .click();
  await expect.poll(state('timer.oven')).toBe('paused');
  await button(desk.tile('timer'), /^Cancel/).click();
  await expect.poll(state('timer.oven')).toBe('idle');

  // Home Assistant is asked for a new reading, and this one stays what it was.
  await button(desk.tile('speed'), 'Run test, Line').click();
  await expect(desk.tile('speed').locator('.tile__tag')).toHaveText(/pending/i);
  await desk.shot('40-buttons');
});

// No pane is made for these. In a Button pane there is their state, what they are set to,
// and the one thing that can be done about it.
test('a siren, a humidifier, a water heater, updates and a car in the panes they fit in', async ({
  open,
}) => {
  const [siren, humidifier, heater, addOn, slow] = [
    'siren.siren',
    'humidifier.humidifier',
    'water_heater.demo_water_heater',
    'update.demo_add_on',
    'update.demo_update_with_progress',
  ];
  await callService('siren.turn_on', { entity_id: siren });
  if ((await state('lock.openable_lock')()) !== 'locked') {
    await callService('lock.lock', { entity_id: 'lock.openable_lock' });
  }
  await store(
    board([
      pane('siren', 'ToggleTile', siren),
      pane('humidifier', 'ButtonTile', humidifier, 'M'),
      pane('heater', 'ButtonTile', heater, 'M'),
      pane('remote', 'ToggleTile', 'remote.remote_one'),
      pane('addOn', 'ButtonTile', addOn, 'M'),
      pane('slow', 'ButtonTile', slow, 'M'),
      pane('manual', 'ButtonTile', 'update.demo_update_no_install', 'M'),
      pane(
        'car',
        'VehicleTile',
        {
          entityId: 'sensor.car_battery',
          label: 'Car',
          lockEntityId: 'lock.openable_lock',
          climateEntityId: 'climate.heatpump',
          startEntityId: 'input_button.restart_pump',
        },
        'M',
      ),
    ]),
  );
  const desk = await open();
  await desk.tile('siren').locator('.lamp').click();
  await expect.poll(state(siren)).toBe('off');
  await desk.tile('remote').locator('.lamp').click();
  await expect.poll(state('remote.remote_one')).toBe('on');

  const facts = (id: string) => desk.tile(id).locator('.stats');
  await expect(facts('humidifier')).toHaveText(/Humidity45%Target65%/);
  await button(desk.tile('humidifier'), 'Turn off Humidifier').click();
  await expect.poll(state(humidifier)).toBe('off');
  await expect(facts('heater')).toHaveText(/Target48.3\s*°C/);
  await button(desk.tile('heater'), 'Turn off Demo Water Heater').click();
  await expect.poll(state(heater)).toBe('off');
  await expect(word(desk.tile('heater'))).toHaveText('Off');

  // It restarts something, so it asks.
  await expect(facts('addOn')).toHaveText(/Latest1\.0\.1Installed1\.0\.0/);
  await button(desk.tile('addOn'), 'Install Demo add-on').click();
  await answer(desk, 'Cancel');
  expect(await state(addOn)()).toBe('on');
  await button(desk.tile('slow'), 'Install Demo Update with Progress').click();
  await answer(desk, 'Install');
  await expect(word(desk.tile('slow'))).toHaveText('Installing');
  await expect(desk.tile('slow')).toContainText('% done');
  await button(desk.tile('addOn'), 'Install Demo add-on').click();
  await answer(desk, 'Install');
  await expect.poll(state(addOn)).toBe('off');
  await expect(word(desk.tile('addOn'))).toHaveText('Up to date');
  await expect(word(desk.tile('manual'))).toHaveText(/^Update/);
  await expect(pressable(desk.tile('manual'))).toHaveCount(0);

  await expect(number(desk.tile('car'))).toHaveText('64');
  await button(desk.tile('car'), 'Unlock Car').click();
  await answer(desk, 'Unlock');
  await expect.poll(state('lock.openable_lock')).toBe('unlocked');
  await expect(desk.tile('car')).toContainText('Unlocked');
  const pressed = await state('input_button.restart_pump')();
  // Its place is in the details where the pane is no wider than two buttons.
  await button(await details(desk, 'car'), 'Start Car').click();
  await answer(desk, 'Start');
  await expect.poll(state('input_button.restart_pump')).not.toBe(pressed);
  await desk.shot('41-others');
});

// What somebody gets who puts these in a pane anyway: the state in Home Assistant's own
// words, and nothing to press.
test('a select, a number, a text and a date are shown, and not switched', async ({ open }) => {
  const kinds = [
    'select.speed',
    'number.volume',
    'number.pwm_1',
    'input_number.tank_limit',
    'input_select.house_mode',
    'text.text',
    'date.date',
    'binary_sensor.cellar_door',
    'sensor.outside_humidity',
  ];
  const types = ['ButtonTile', 'ToggleTile', 'ValueTile', 'StatusTile'];
  await store(board(kinds.flatMap((id) => types.map((type) => pane(`${type} ${id}`, type, id)))));
  const desk = await open({ height: 1300 });
  await expect(desk.tile('StatusTile sensor.outside_humidity').locator('.hero-word')).toBeVisible();
  const said = await desk.page.evaluate((ids) => {
    const app = document.querySelector('home-assistant') as HTMLElement & {
      hass: { states: Record<string, unknown>; formatEntityState: (state: unknown) => string };
    };
    return ids.map((id) => app.hass.formatEntityState(app.hass.states[id]));
  }, kinds);
  const plain = (text: string | null) => (text ?? '').replace(/\s/g, '').toLowerCase();
  for (const [i, id] of kinds.entries()) {
    for (const type of types) {
      const tile = desk.tile(`${type} ${id}`);
      const shown = plain(await tile.locator('.hero-word, .hero').textContent());
      // Home Assistant spells a date out, and it did not fit.
      if (id === 'date.date') expect.soft(shown, `${type} ${id}`).toBe('jan1,2020');
      else expect.soft(shown, `${type} ${id}`).toBe(plain(said[i]));
      await expect.soft(pressable(tile), `${type} ${id}`).toHaveCount(0);
      // An empty square in front of a word says that something did not load.
      await expect.soft(tile.locator('.annunciator:empty')).toHaveCount(0);
    }
  }
  await desk.shot('42-no-pane-of-their-own');
});

// The harness of tests/panes.spec.ts, with the words and the attributes of real devices:
// Realm's own demo has "Returning" where Home Assistant had "Returning to dock".
test('every one of them fits its pane, in every size', async ({ open }) => {
  const kinds: Array<[type: string, ids: string[]]> = [
    ['ToggleTile', ['light.ceiling_lights', 'lock.kitchen_door', 'select.speed', 'media_player.group']],
    [
      'ButtonTile',
      [
        'alarm_control_panel.security',
        'cover.garage_door',
        'valve.trees',
        'lawn_mower.my_lawn_mower',
        'water_heater.demo_water_heater',
        'humidifier.hygrostat',
        'update.demo_update_no_install',
        'update.demo_no_update',
        'climate.ecobee',
        'input_button.restart_pump',
        'datetime.date_and_time',
        'notify.notifier',
      ],
    ],
    ['ValueTile', ['button.push', 'number.pwm_1', 'select.speed']],
    [
      'StatusTile',
      ['binary_sensor.movement_backyard', 'sun.sun', 'datetime.date_and_time', 'update.demo_no_update'],
    ],
    ['SliderTile', ['light.office_rgbw_lights']],
    ['ColorPickerTile', ['light.kitchen_lights', 'light.entrance_color_white_lights']],
    ['SetpointTile', ['climate.heatpump', 'climate.ecobee', 'climate.hvac']],
    ['ClimateThermostatTile', ['climate.ecobee', 'climate.hvac']],
    ['BlindsTile', ['cover.living_room_window', 'cover.pergola_roof', 'cover.kitchen_window']],
    ['CurtainTile', ['cover.bedroom_curtains']],
    ['VacuumTile', ['vacuum.demo_vacuum_0_ground_floor', 'vacuum.demo_vacuum_4_fourth_floor']],
    [
      'MediaPlayerTile',
      ['media_player.bedroom', 'media_player.walkman', 'media_player.lounge_room', 'media_player.group'],
    ],
    ['SceneButtonTile', ['scene.movie_night']],
  ];
  // What is measured is the words of the state. A name can always be too long.
  const panes = (size: Size) =>
    kinds.flatMap(([type, ids]) =>
      ids.map((id) => pane(`${type} ${id}`, type, { entityId: id, label: id.split('.')[0] }, size)),
    );
  // Somebody else's words, with no shorter form, and a title with one of 9 letters. Half a
  // phone ends them in an ellipsis.
  const tooLong = /select\.speed|datetime\.|sun\.sun|media_player\.walkman/;
  // Not all the way up: there the place to touch the handle is cut by the edge.
  await callService('media_player.volume_set', { entity_id: 'all', volume_level: 0.5 });
  const wrong: string[] = [];
  for (const phone of [false, true]) {
    await store(board(panes('S')));
    const device = await open({ phone });
    for (const size of ['S', 'M', 'L', 'T', 'XL'] as const) {
      await store(board(panes(size)));
      const all = device.page.locator(`.pane[data-pane="${size}"]`);
      // On a phone a wide pane is as wide as the screen, and a class lower.
      if (!phone) await expect(all).toHaveCount(panes(size).length);
      await device.page.waitForTimeout(400);
      const found = await device.page.locator('realm-panel').evaluate(findCutOrOverprinted);
      wrong.push(
        ...found
          .filter((what) => !phone || !tooLong.test(what))
          .map((what) => `${phone ? 'phone ' : ''}${size} ${what}`),
      );
      await device.shot(`43-${phone ? 'phone-' : ''}${size}`);
    }
  }
  expect(wrong).toEqual([]);
});
