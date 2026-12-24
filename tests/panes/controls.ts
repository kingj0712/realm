import type { PaneCase } from './cases';

// Panes you operate: switches, buttons, sliders, covers, climate, media, vehicle.
// Each entry is rendered at every size in panes.spec.ts. Add the variants that
// look different: on and off, a long name, nothing to show.
const garage = { entityId: 'cover.garage_door', icon: 'mdiGarage' };

export const controls: PaneCase[] = [
  ['toggle-on', 'ToggleTile', { entityId: 'light.kitchen_main', icon: 'mdiLightbulbOn' }],
  ['toggle-off', 'ToggleTile', { entityId: 'switch.porch_light', icon: 'mdiPowerPlug' }],
  // A light with a color of its own, and a name longer than a phone pane.
  [
    'toggle-long',
    'ToggleTile',
    { entityId: 'light.living_room_accent', label: 'Living room accent light behind the sofa' },
  ],
  [
    'toggle-gone',
    'ToggleTile',
    { entityId: 'switch.no_such_pump', label: 'Pond pump', icon: 'mdiWaterPump' },
  ],
  [
    'button-garage',
    'ButtonTile',
    {
      ...garage,
      buttonText: 'OPERATE',
      states: {
        open: { pill: 'OPEN', status: 'warn', buttonText: 'CLOSE' },
        closed: { pill: 'CLOSED', status: 'ok', buttonText: 'OPEN' },
      },
      confirmBeforeAction: true,
    },
  ],
  // Half open: two things to do about it.
  ['button-blinds', 'ButtonTile', { entityId: 'cover.bedroom_blinds', icon: 'mdiWindowOpen' }],
  ['button-lock', 'ButtonTile', { entityId: 'lock.tesla_model3_lock', icon: 'mdiLockOutline' }],
  // Never pressed, so its state is 'unknown'.
  ['button-press', 'ButtonTile', { entityId: 'button.tesla_model3_remote_start', icon: 'mdiEngine' }],
  ['slider-on', 'SliderTile', { entityId: 'light.living_room_dimmer', icon: 'mdiBrightness6' }],
  ['slider-off', 'SliderTile', { entityId: 'light.basement_workshop', icon: 'mdiLightbulbOn' }],
  ['slider-gone', 'SliderTile', { entityId: 'light.no_such_light', label: 'Attic', icon: 'mdiBrightness6' }],
];
