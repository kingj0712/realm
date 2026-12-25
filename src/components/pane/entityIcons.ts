// The glyph an entity gets when nobody has picked one: by its domain and its device
// class, close to the ones Home Assistant draws. Pure.
//
// Notes to self: without it a Status pane had an empty square in front of its word, and
// a Button pane the power sign, which on a garage door, a lawn mower or an alarm panel
// says that a press switches something off.
import {
  mdiAccount,
  mdiAccountOutline,
  mdiAirHumidifier,
  mdiAirHumidifierOff,
  mdiAlertCircleOutline,
  mdiAudioVideo,
  mdiAutoFix,
  mdiAwning,
  mdiAwningOutline,
  mdiBatteryAlertVariantOutline,
  mdiBatteryCharging,
  mdiBatteryHigh,
  mdiBlinds,
  mdiBlindsOpen,
  mdiBrightness5,
  mdiBrightness7,
  mdiBullhorn,
  mdiBullhornOutline,
  mdiCalendar,
  mdiCalendarClock,
  mdiCheckCircleOutline,
  mdiCheckNetworkOutline,
  mdiClipboardListOutline,
  mdiClockOutline,
  mdiCloseNetworkOutline,
  mdiCrosshairsQuestion,
  mdiCurtains,
  mdiCurtainsClosed,
  mdiDoorClosed,
  mdiDoorOpen,
  mdiEyeOutline,
  mdiFan,
  mdiFanOff,
  mdiFire,
  mdiFormatListBulleted,
  mdiFormTextbox,
  mdiGarage,
  mdiGarageOpen,
  mdiGate,
  mdiGateOpen,
  mdiGestureTapButton,
  mdiHome,
  mdiHomeOutline,
  mdiImage,
  mdiLightbulb,
  mdiLightbulbOutline,
  mdiLockOpenVariant,
  mdiLockOutline,
  mdiMessageOutline,
  mdiMotionSensor,
  mdiMotionSensorOff,
  mdiMusicNote,
  mdiMusicNoteOff,
  mdiPackageDown,
  mdiPlayCircle,
  mdiPower,
  mdiPowerPlug,
  mdiPowerPlugOutline,
  mdiRayVertex,
  mdiRemote,
  mdiRestart,
  mdiRobot,
  mdiRobotMower,
  mdiRobotMowerOutline,
  mdiRobotOutline,
  mdiRobotVacuum,
  mdiRollerShade,
  mdiRollerShadeClosed,
  mdiScriptText,
  mdiScriptTextOutline,
  mdiShieldLock,
  mdiShieldOffOutline,
  mdiSmokeDetectorVariant,
  mdiSnowflake,
  mdiSpeaker,
  mdiStopCircleOutline,
  mdiTelevision,
  mdiThermometer,
  mdiThermostat,
  mdiTimerOutline,
  mdiToggleSwitch,
  mdiToggleSwitchOffOutline,
  mdiValveClosed,
  mdiValveOpen,
  mdiVibrate,
  mdiVibrateOff,
  mdiVideo,
  mdiWater,
  mdiWaterBoiler,
  mdiWaterBoilerOff,
  mdiWaterOutline,
  mdiWeatherNight,
  mdiWeatherPartlyCloudy,
  mdiWeatherSunny,
  mdiWindowClosed,
  mdiWindowOpen,
  mdiWindowShutter,
  mdiWindowShutterOpen,
} from '@mdi/js';
import type { HassEntity } from '../../types';

export interface LampIcons {
  // At rest: hollow or shut. And when it is on: filled or open (spec 6.4).
  icon: string;
  iconOn: string;
}

export const pair = (icon: string, iconOn: string = icon): LampIcons => ({ icon, iconOn });

export const BULB = pair(mdiLightbulbOutline, mdiLightbulb);
export const PLUG = pair(mdiPowerPlugOutline, mdiPowerPlug);
export const DOOR = pair(mdiDoorClosed, mdiDoorOpen);
export const GARAGE = pair(mdiGarage, mdiGarageOpen);
export const PADLOCK = pair(mdiLockOutline, mdiLockOpenVariant);
export const FAN = pair(mdiFanOff, mdiFan);
const WINDOW = pair(mdiWindowClosed, mdiWindowOpen);
const FAULT = pair(mdiCheckCircleOutline, mdiAlertCircleOutline);
const PRESENCE = pair(mdiHomeOutline, mdiHome);
const PERSON = pair(mdiAccountOutline, mdiAccount);
const LEVEL = pair(mdiRayVertex);
const LIST = pair(mdiFormatListBulleted);
const TEXT = pair(mdiFormTextbox);
const PRESS = pair(mdiGestureTapButton);
const DETECTOR = pair(mdiSmokeDetectorVariant);
// For what has no better one and is only looked at.
const WATCHED = pair(mdiEyeOutline);

// Of a domain whose device classes are different things.
const BY_CLASS: Record<string, Record<string, LampIcons>> = {
  binary_sensor: {
    battery: pair(mdiBatteryHigh, mdiBatteryAlertVariantOutline),
    battery_charging: pair(mdiBatteryHigh, mdiBatteryCharging),
    carbon_monoxide: DETECTOR,
    cold: pair(mdiThermometer, mdiSnowflake),
    connectivity: pair(mdiCloseNetworkOutline, mdiCheckNetworkOutline),
    door: DOOR,
    garage_door: GARAGE,
    gas: DETECTOR,
    glass_break: WINDOW,
    heat: pair(mdiThermometer, mdiFire),
    light: pair(mdiBrightness5, mdiBrightness7),
    lock: PADLOCK,
    moisture: pair(mdiWaterOutline, mdiWater),
    motion: pair(mdiMotionSensorOff, mdiMotionSensor),
    occupancy: PRESENCE,
    opening: DOOR,
    plug: PLUG,
    power: PLUG,
    presence: PRESENCE,
    problem: FAULT,
    running: pair(mdiStopCircleOutline, mdiPlayCircle),
    safety: FAULT,
    smoke: DETECTOR,
    sound: pair(mdiMusicNoteOff, mdiMusicNote),
    tamper: FAULT,
    update: pair(mdiPackageDown),
    vibration: pair(mdiVibrateOff, mdiVibrate),
    window: WINDOW,
  },
  button: {
    identify: pair(mdiCrosshairsQuestion),
    restart: pair(mdiRestart),
    update: pair(mdiPackageDown),
  },
  cover: {
    awning: pair(mdiAwningOutline, mdiAwning),
    blind: pair(mdiBlinds, mdiBlindsOpen),
    curtain: pair(mdiCurtainsClosed, mdiCurtains),
    door: DOOR,
    garage: GARAGE,
    gate: pair(mdiGate, mdiGateOpen),
    shade: pair(mdiRollerShadeClosed, mdiRollerShade),
    shutter: pair(mdiWindowShutter, mdiWindowShutterOpen),
  },
  media_player: {
    receiver: pair(mdiAudioVideo),
    tv: pair(mdiTelevision),
  },
};

const BY_DOMAIN: Record<string, LampIcons> = {
  alarm_control_panel: pair(mdiShieldOffOutline, mdiShieldLock),
  automation: pair(mdiRobotOutline, mdiRobot),
  button: PRESS,
  calendar: pair(mdiCalendar),
  camera: pair(mdiVideo),
  climate: pair(mdiThermostat),
  cover: WINDOW,
  date: pair(mdiCalendar),
  datetime: pair(mdiCalendarClock),
  device_tracker: PERSON,
  fan: FAN,
  // On or off, and it says nothing else about itself.
  group: pair(mdiPower),
  humidifier: pair(mdiAirHumidifierOff, mdiAirHumidifier),
  image: pair(mdiImage),
  input_boolean: pair(mdiToggleSwitchOffOutline, mdiToggleSwitch),
  input_button: PRESS,
  input_datetime: pair(mdiCalendarClock),
  input_number: LEVEL,
  input_select: LIST,
  input_text: TEXT,
  lawn_mower: pair(mdiRobotMowerOutline, mdiRobotMower),
  light: BULB,
  lock: PADLOCK,
  media_player: pair(mdiSpeaker),
  notify: pair(mdiMessageOutline),
  number: LEVEL,
  person: PERSON,
  remote: pair(mdiRemote),
  scene: pair(mdiAutoFix),
  script: pair(mdiScriptTextOutline, mdiScriptText),
  select: LIST,
  siren: pair(mdiBullhornOutline, mdiBullhorn),
  sun: pair(mdiWeatherNight, mdiWeatherSunny),
  switch: PLUG,
  text: TEXT,
  time: pair(mdiClockOutline),
  timer: pair(mdiTimerOutline),
  todo: pair(mdiClipboardListOutline),
  // Not the power sign: pressing it installs something.
  update: pair(mdiPackageDown),
  vacuum: pair(mdiRobotVacuum),
  valve: pair(mdiValveClosed, mdiValveOpen),
  water_heater: pair(mdiWaterBoilerOff, mdiWaterBoiler),
  weather: pair(mdiWeatherPartlyCloudy),
};

const own = <T>(table: Record<string, T> | undefined, key: string): T | undefined =>
  table && Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined;

export type Known = Pick<HassEntity, 'entity_id' | 'attributes'>;

export function entityIcons({ entity_id: id, attributes }: Known): LampIcons {
  const domain = id.slice(0, id.indexOf('.'));
  return own(own(BY_CLASS, domain), String(attributes.device_class)) ?? own(BY_DOMAIN, domain) ?? WATCHED;
}
