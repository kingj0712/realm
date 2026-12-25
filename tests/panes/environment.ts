import type { PaneCase } from './cases';

// Weather, sky, time, cameras, calendar and the other glance panes.
// Each entry is rendered at every size in panes.spec.ts. Add the variants that
// look different: on and off, a long name, nothing to show.
// The weather radar is not here: it is a frame from another site.
export const environment: PaneCase[] = [
  ['weather', 'WeatherTile', { entityId: 'weather.home', icon: 'mdiWeatherPartlyCloudy' }],
  ['weather-gone', 'WeatherTile', { entityId: '', label: 'Cabin weather' }],
  [
    'sun',
    'SunMoonTile',
    { sunEntityId: 'sun.sun', moonEntityId: 'sensor.moon_phase', icon: 'mdiWeatherSunny' },
  ],
  ['sun-alone', 'SunMoonTile', { sunEntityId: 'sun.sun', label: 'Sun' }],
  [
    'wind',
    'WindCompassTile',
    {
      speedEntityId: 'sensor.wind_speed',
      directionEntityId: 'sensor.wind_direction',
      gustEntityId: 'sensor.wind_gust',
      icon: 'mdiCompass',
    },
  ],
  // No gusts and nobody knows where it comes from.
  [
    'wind-plain',
    'WindCompassTile',
    { speedEntityId: 'sensor.wind_speed', directionEntityId: 'sensor.none', label: 'Wind at the barn' },
  ],
  ['clock', 'ClockTile', { icon: 'mdiClock' }],
  ['clock-seconds', 'ClockTile', { icon: 'mdiClock', showSeconds: true, hour12: false, label: 'Kitchen' }],
  [
    'camera',
    'CameraTile',
    { entityId: 'camera.front_porch', icon: 'mdiCamera', placeholderLabel: 'FRONT PORCH' },
  ],
  ['camera-live', 'CameraTile', { entityId: 'camera.backyard', icon: 'mdiCamera' }],
  ['camera-empty', 'CameraTile', { entityId: 'camera.driveway', label: 'Driveway', icon: 'mdiCamera' }],
  ['camera-gone', 'CameraTile', { entityId: '', label: 'Barn' }],
  ['calendar', 'CalendarTile', { entityId: 'calendar.home', icon: 'mdiCalendarMonth' }],
  ['calendar-two', 'CalendarTile', { entityId: 'calendar.home', label: 'Next two', max: 2 }],
  // An entity with no events in it, whatever it is.
  ['calendar-empty', 'CalendarTile', { entityId: 'switch.irrigation_zone_1', label: 'School' }],
  ['countdown', 'CountdownTile', { entityId: 'sensor.vacation_countdown', icon: 'mdiTimerOutline' }],
  ['countdown-past', 'CountdownTile', { targetIso: '2024-05-18', label: 'Kitchen finished' }],
  [
    'countdown-yearly',
    'CountdownTile',
    { targetIso: '2020-02-29T18:30:00', repeat: 'yearly', label: 'Leap day dinner' },
  ],
  ['mailbox', 'MailboxTile', { entityId: 'sensor.mailbox', icon: 'mdiMailbox' }],
  ['mailbox-empty', 'MailboxTile', { entityId: 'sensor.mailbox_barn', icon: 'mdiMailbox' }],
  ['digest', 'WeeklyDigestTile', { demo: true, icon: 'mdiViewDashboard' }],
  ['trash', 'TrashScheduleTile', { entityId: 'sensor.trash_pickup', icon: 'mdiTrashCan' }],
];
