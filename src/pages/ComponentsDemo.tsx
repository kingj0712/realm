import { Children, type FC, type ReactNode } from 'react';
import {
  mdiAccount,
  mdiAccountGroup,
  mdiAutoFix,
  mdiBarrel,
  mdiBatteryHigh,
  mdiBed,
  mdiBeehiveOutline,
  mdiBell,
  mdiBlinds,
  mdiBrightness6,
  mdiCalendarClock,
  mdiCalendarMonth,
  mdiCamera,
  mdiCar,
  mdiCarElectric,
  mdiChartBar,
  mdiChartLine,
  mdiCheckboxMultipleMarked,
  mdiClock,
  mdiCompass,
  mdiCurtains,
  mdiDishwasher,
  mdiDoor,
  mdiEngine,
  mdiFire,
  mdiFlash,
  mdiFridge,
  mdiGarage,
  mdiGarageOpen,
  mdiGauge,
  mdiHomeLightningBolt,
  mdiHomeThermometer,
  mdiLightbulbOn,
  mdiLockOutline,
  mdiMailbox,
  mdiMicrowave,
  mdiMotionSensor,
  mdiMusic,
  mdiNas,
  mdiPalette,
  mdiPowerPlug,
  mdiRobotVacuum,
  mdiRouterNetwork,
  mdiSatelliteUplink,
  mdiServerNetwork,
  mdiShakerOutline,
  mdiSmokeDetectorVariant,
  mdiSpeedometer,
  mdiSprinkler,
  mdiStove,
  mdiThermometer,
  mdiTimerOutline,
  mdiTransmissionTower,
  mdiTrashCan,
  mdiWashingMachine,
  mdiWater,
  mdiWaterAlert,
  mdiWaterPercent,
  mdiWaterPump,
  mdiWeatherPartlyCloudy,
  mdiWeatherPouring,
  mdiViewDashboard,
  mdiWeatherSunny,
  mdiWifi,
  mdiWindowOpen,
} from '@mdi/js';
import {
  StatusTile,
  ValueTile,
  ToggleTile,
  SetpointTile,
  AlarmTile,
  TankTile,
  BarTile,
  ButtonTile,
  GaugeTile,
  DonutTile,
  SparklineTile,
  MultiMetricTile,
  StatusListTile,
  AreaListTile,
  SliderTile,
  ClockTile,
  PlotTile,
  WeatherTile,
  CameraTile,
  EnergyFlowTile,
  MediaPlayerTile,
  ColorPickerTile,
  CalendarTile,
  TodoListTile,
  PersonTile,
  PresenceListTile,
  SceneButtonTile,
  NotificationFeedTile,
  WindCompassTile,
  SunMoonTile,
  HeatmapTile,
  NetworkTile,
  ServerStatsTile,
  VacuumTile,
  BeehiveTile,
  IrrigationTile,
  TrashScheduleTile,
  GeneratorTile,
  MailboxTile,
  TimerTile,
  HVACScheduleTile,
  HistoryBarsTile,
  ClimateThermostatTile,
  AirPurifierTile,
  LightFanTile,
  CurtainTile,
  BlindsTile,
  NASTile,
  SpeedTestTile,
  StarlinkTile,
  UDMTile,
  VehicleTile,
  LaundryTile,
  SankeyTile,
  CountdownTile,
  WeatherRadarTile,
  WeeklyDigestTile,
  ApplianceTile,
  HomelabTile,
} from '../components/tiles';
import { Icon } from '../components/Icon';
import { Pane } from '../layout/PaneContext';
import { SamplesShown } from '../hass';
import { gridPaneBox } from '../layout/paneSize';
import { SIZE, type SizeClass } from '../edit/types';
import { ControlsDemo } from './ControlsDemo';

interface DemoGridProps {
  // The size a dashboard would give these panes. A slotted tile fills a pane of a
  // known height and has none of its own.
  size: SizeClass;
  children: ReactNode;
}

// One row of the catalog. Each tile sits in a <Pane>, as on a dashboard, so it
// can ask how big it is.
const DemoGrid: FC<DemoGridProps> = ({ size, children }) => {
  const { h: height } = gridPaneBox(SIZE[size], 12, 1368);
  return (
    <div className={`demo-grid${SIZE[size].w > 3 ? ' demo-grid--wide' : ''}`}>
      {Children.map(children, (tile) => (
        <Pane nominalHeight={height} height={height}>
          {tile}
        </Pane>
      ))}
    </div>
  );
};

interface DemoSectionProps {
  title: string;
  // How many quarters of a desktop page it needs. Two small ones share a row.
  cells: 1 | 2 | 3 | 4;
  note?: string;
  children: ReactNode;
}

// One pane type, or two that belong together.
const DemoSection: FC<DemoSectionProps> = ({ title, cells, note, children }) => (
  <section className={`demo-section demo-section--${cells}`}>
    <h3 className="demo-section__title">{title}</h3>
    <p className="demo-section__note">{note}</p>
    <div>{children}</div>
  </section>
);

const DemoGroup: FC<{ title: string; children: ReactNode }> = ({ title, children }) => (
  <>
    <h2 className="demo-group__title">{title}</h2>
    <div className="demo-group">{children}</div>
  </>
);

// On a real install samples are hidden everywhere else (SamplesShown). Here they are
// the point.
export const ComponentsDemo: FC = () => (
  <SamplesShown>
    <Catalog />
  </SamplesShown>
);

const Catalog: FC = () => (
  <div className="page">
    <h1 className="page__title">Components</h1>
    <p className="page__lede">
      Every tile at the size a dashboard would give it, on demo data. Everything works: press it.
    </p>

    <ControlsDemo />

    <DemoGroup title="Values and states">
      <DemoSection title="ValueTile" cells={4}>
        <DemoGrid size="S">
          <ValueTile
            entityId="sensor.outdoor_temperature"
            icon={<Icon path={mdiThermometer} />}
            precision={1}
          />
          <ValueTile
            entityId="sensor.fuel_oil_tank"
            icon={<Icon path={mdiBarrel} />}
            thresholds={{ warn: { lt: 30 }, alarm: { lt: 15 } }}
          />
          <ValueTile
            entityId="sensor.sump_pit_level"
            icon={<Icon path={mdiWaterPump} />}
            precision={1}
            thresholds={{ warn: { gt: 10 }, alarm: { gt: 16 } }}
          />
          <ValueTile
            entityId="sensor.basement_humidity"
            icon={<Icon path={mdiWaterPercent} />}
            thresholds={{ warn: { gt: 70 }, alarm: { gt: 85 } }}
          />
        </DemoGrid>
      </DemoSection>
      <DemoSection title="StatusTile" cells={3}>
        <DemoGrid size="S">
          <StatusTile
            entityId="binary_sensor.garage_door"
            icon={<Icon path={mdiGarageOpen} />}
            states={{ on: { text: 'Open', status: 'warn' }, off: { text: 'Closed', status: 'ok' } }}
          />
          <StatusTile
            entityId="binary_sensor.front_door"
            icon={<Icon path={mdiDoor} />}
            states={{ on: { text: 'Open', status: 'alarm' }, off: { text: 'Closed', status: 'ok' } }}
          />
          <StatusTile
            entityId="binary_sensor.basement_motion"
            icon={<Icon path={mdiMotionSensor} />}
            states={{ on: { text: 'Motion', status: 'info' }, off: { text: 'Clear', status: 'idle' } }}
          />
        </DemoGrid>
      </DemoSection>
      <DemoSection title="AlarmTile" cells={3}>
        <DemoGrid size="S">
          <AlarmTile entityId="binary_sensor.smoke_basement" icon={<Icon path={mdiSmokeDetectorVariant} />} />
          <AlarmTile entityId="binary_sensor.water_leak_basement" icon={<Icon path={mdiWaterAlert} />} />
          <AlarmTile
            entityId="binary_sensor.sump_high_water"
            icon={<Icon path={mdiWaterAlert} />}
            activeText="High water"
          />
        </DemoGrid>
      </DemoSection>
      <DemoSection title="SparklineTile" cells={3}>
        <DemoGrid size="S">
          <SparklineTile
            entityId="sensor.outdoor_temperature"
            icon={<Icon path={mdiThermometer} />}
            precision={1}
          />
          <SparklineTile
            entityId="sensor.power_consumption"
            icon={<Icon path={mdiFlash} />}
            precision={2}
            thresholds={{ warn: { gt: 4 }, alarm: { gt: 6 } }}
          />
          <SparklineTile
            entityId="sensor.basement_humidity"
            icon={<Icon path={mdiWaterPercent} />}
            precision={0}
            thresholds={{ warn: { gt: 70 }, alarm: { gt: 85 } }}
          />
        </DemoGrid>
      </DemoSection>
      <DemoSection title="BarTile" cells={2}>
        <DemoGrid size="S">
          <BarTile
            entityId="sensor.sump_pit_level"
            icon={<Icon path={mdiWater} />}
            precision={1}
            min={0}
            max={20}
            thresholds={{ warn: { gt: 10 }, alarm: { gt: 16 } }}
          />
          <BarTile
            entityId="sensor.basement_humidity"
            icon={<Icon path={mdiWaterPercent} />}
            min={0}
            max={100}
            thresholds={{ warn: { gt: 70 }, alarm: { gt: 85 } }}
          />
        </DemoGrid>
      </DemoSection>
      <DemoSection title="GaugeTile" cells={2}>
        <DemoGrid size="M">
          <GaugeTile
            entityId="sensor.boiler_pressure"
            icon={<Icon path={mdiGauge} />}
            precision={1}
            min={0}
            max={30}
            thresholds={{ warn: { gt: 18 }, alarm: { gt: 22 } }}
          />
          <GaugeTile
            entityId="sensor.boiler_supply_temp"
            icon={<Icon path={mdiThermometer} />}
            precision={0}
            min={50}
            max={200}
            thresholds={{ warn: { gt: 175 } }}
          />
        </DemoGrid>
      </DemoSection>
      <DemoSection title="DonutTile" cells={2}>
        <DemoGrid size="M">
          <DonutTile entityId="sensor.ups_battery" icon={<Icon path={mdiBatteryHigh} />} />
          <DonutTile entityId="sensor.softener_salt" icon={<Icon path={mdiShakerOutline} />} />
        </DemoGrid>
      </DemoSection>
      <DemoSection title="TankTile" cells={2}>
        <DemoGrid size="M">
          <TankTile entityId="sensor.fuel_oil_level" icon={<Icon path={mdiBarrel} />} capacity="275 GAL" />
          <TankTile entityId="sensor.propane_level" icon={<Icon path={mdiBarrel} />} capacity="500 GAL" />
        </DemoGrid>
      </DemoSection>
    </DemoGroup>

    <DemoGroup title="Controls">
      <DemoSection title="ToggleTile" cells={4}>
        <DemoGrid size="S">
          <ToggleTile entityId="switch.porch_light" icon={<Icon path={mdiPowerPlug} />} />
          <ToggleTile entityId="light.kitchen_main" icon={<Icon path={mdiLightbulbOn} />} />
          <ToggleTile entityId="light.basement_workshop" icon={<Icon path={mdiLightbulbOn} />} />
          <ToggleTile entityId="light.living_room_accent" icon={<Icon path={mdiLightbulbOn} />} />
        </DemoGrid>
      </DemoSection>
      <DemoSection title="ButtonTile" cells={4}>
        <DemoGrid size="S">
          <ButtonTile entityId="cover.garage_door" icon={<Icon path={mdiGarage} />} confirmBeforeAction />
          <ButtonTile entityId="cover.bedroom_blinds" icon={<Icon path={mdiWindowOpen} />} />
          <ButtonTile entityId="lock.tesla_model3_lock" icon={<Icon path={mdiLockOutline} />} />
          <ButtonTile entityId="light.basement_workshop" icon={<Icon path={mdiLightbulbOn} />} />
        </DemoGrid>
      </DemoSection>
      <DemoSection title="SceneButtonTile" cells={4}>
        <DemoGrid size="S">
          <SceneButtonTile entityId="scene.good_morning" icon={<Icon path={mdiWeatherSunny} />} />
          <SceneButtonTile entityId="scene.movie_night" icon={<Icon path={mdiAutoFix} />} />
          <SceneButtonTile entityId="scene.bedtime" icon={<Icon path={mdiBed} />} />
          <SceneButtonTile entityId="scene.away_mode" icon={<Icon path={mdiLockOutline} />} />
        </DemoGrid>
      </DemoSection>
      <DemoSection title="SliderTile" cells={3}>
        <DemoGrid size="S">
          <SliderTile entityId="light.living_room_dimmer" icon={<Icon path={mdiBrightness6} />} />
          <SliderTile entityId="light.kitchen_main" icon={<Icon path={mdiBrightness6} />} />
          <SliderTile entityId="light.basement_workshop" icon={<Icon path={mdiBrightness6} />} />
        </DemoGrid>
      </DemoSection>
      <DemoSection title="SetpointTile" cells={3}>
        <DemoGrid size="S">
          <SetpointTile entityId="climate.living_room" icon={<Icon path={mdiHomeThermometer} />} />
          <SetpointTile entityId="climate.bedroom" icon={<Icon path={mdiHomeThermometer} />} />
          <SetpointTile entityId="climate.guest_ac" icon={<Icon path={mdiHomeThermometer} />} />
        </DemoGrid>
      </DemoSection>
      <DemoSection
        title="ClimateThermostatTile"
        cells={4}
        note="The room, its target, mode and fan. With a room sensor it draws the day, without one a dial."
      >
        <DemoGrid size="M">
          <ClimateThermostatTile
            entityId="climate.thermostat_main"
            temperatureHistoryEntityId="sensor.main_floor_temperature"
            icon={<Icon path={mdiHomeThermometer} />}
          />
          <ClimateThermostatTile entityId="climate.sunroom" icon={<Icon path={mdiHomeThermometer} />} />
        </DemoGrid>
        <DemoGrid size="L">
          <ClimateThermostatTile
            entityId="climate.thermostat_main"
            temperatureHistoryEntityId="sensor.main_floor_temperature"
            icon={<Icon path={mdiHomeThermometer} />}
          />
          <ClimateThermostatTile
            entityId="climate.thermostat_main"
            label="Main floor"
            icon={<Icon path={mdiHomeThermometer} />}
          />
        </DemoGrid>
      </DemoSection>
      <DemoSection
        title="LightFanTile"
        cells={2}
        note="Two devices, two of everything: a lamp, a level, a day of history and a slider each."
      >
        <DemoGrid size="M">
          <LightFanTile
            label="Ceiling"
            lightEntityId="light.living_room_dimmer"
            fanEntityId="fan.ceiling_fan"
          />
          <LightFanTile
            label="Porch ceiling"
            lightEntityId="light.basement_workshop"
            fanEntityId="fan.porch_fan"
          />
        </DemoGrid>
      </DemoSection>
      <DemoSection
        title="AirPurifierTile"
        cells={2}
        note="The air is the number and its word (US EPA breakpoints for PM2.5), the lamp and the sliders are the machine."
      >
        <DemoGrid size="M">
          <AirPurifierTile
            fanEntityId="fan.living_room_purifier"
            pm1EntityId="sensor.air_pm1"
            pm25EntityId="sensor.air_pm25"
            pm10EntityId="sensor.air_pm10"
            filterLifeEntityId="sensor.air_filter_life"
          />
          <AirPurifierTile
            label="Workshop air"
            fanEntityId="fan.workshop_purifier"
            pm25EntityId="sensor.workshop_pm25"
            filterLifeEntityId="sensor.workshop_filter_life"
          />
        </DemoGrid>
        <DemoGrid size="L">
          <AirPurifierTile
            fanEntityId="fan.living_room_purifier"
            pm1EntityId="sensor.air_pm1"
            pm25EntityId="sensor.air_pm25"
            pm10EntityId="sensor.air_pm10"
            filterLifeEntityId="sensor.air_filter_life"
          />
        </DemoGrid>
      </DemoSection>
      <DemoSection
        title="CurtainTile · BlindsTile"
        cells={4}
        note="A window that shows how far it is really open. Light comes in by day only."
      >
        <DemoGrid size="M">
          <CurtainTile entityId="cover.living_room_curtains" icon={<Icon path={mdiCurtains} />} />
          <CurtainTile entityId="cover.bedroom_curtains" icon={<Icon path={mdiCurtains} />} />
          <BlindsTile entityId="cover.bedroom_blinds" icon={<Icon path={mdiBlinds} />} />
          <BlindsTile entityId="cover.office_blinds" slatCount={8} icon={<Icon path={mdiBlinds} />} />
        </DemoGrid>
        <DemoGrid size="L">
          <CurtainTile entityId="cover.living_room_curtains" icon={<Icon path={mdiCurtains} />} />
          <BlindsTile entityId="cover.bedroom_blinds" icon={<Icon path={mdiBlinds} />} />
        </DemoGrid>
      </DemoSection>
      <DemoSection
        title="ColorPickerTile"
        cells={4}
        note="A card of whites and colors, as big as the pane has room for. Any color in between is in the details."
      >
        <DemoGrid size="M">
          <ColorPickerTile entityId="light.living_room_accent" icon={<Icon path={mdiPalette} />} />
          <ColorPickerTile entityId="light.reading_lamp" icon={<Icon path={mdiPalette} />} />
          <ColorPickerTile entityId="light.shelf_strip" icon={<Icon path={mdiPalette} />} />
          <ColorPickerTile entityId="light.pantry" icon={<Icon path={mdiPalette} />} />
        </DemoGrid>
        <DemoGrid size="L">
          <ColorPickerTile entityId="light.living_room_accent" icon={<Icon path={mdiPalette} />} />
        </DemoGrid>
      </DemoSection>
      <DemoSection
        title="MediaPlayerTile"
        cells={4}
        note="The cover, or a record whose arm is as far in as the song is."
      >
        <DemoGrid size="M">
          <MediaPlayerTile entityId="media_player.den" icon={<Icon path={mdiMusic} />} />
          <MediaPlayerTile entityId="media_player.living_room" icon={<Icon path={mdiMusic} />} />
          <MediaPlayerTile entityId="media_player.tv" icon={<Icon path={mdiMusic} />} />
          <MediaPlayerTile entityId="media_player.kitchen" icon={<Icon path={mdiMusic} />} />
        </DemoGrid>
        <DemoGrid size="L">
          <MediaPlayerTile entityId="media_player.living_room" icon={<Icon path={mdiMusic} />} />
        </DemoGrid>
      </DemoSection>
      <DemoSection
        title="VacuumTile"
        cells={3}
        note="The ring is the battery. The brush turns while it cleans."
      >
        <DemoGrid size="M">
          <VacuumTile
            entityId="vacuum.living_room"
            icon={<Icon path={mdiRobotVacuum} />}
            batteryEntityId="sensor.living_room_vacuum_battery"
          />
          <VacuumTile
            entityId="vacuum.upstairs"
            icon={<Icon path={mdiRobotVacuum} />}
            batteryEntityId="sensor.upstairs_vacuum_battery"
          />
          <VacuumTile
            entityId="vacuum.workshop"
            icon={<Icon path={mdiRobotVacuum} />}
            batteryEntityId="sensor.workshop_vacuum_battery"
          />
        </DemoGrid>
      </DemoSection>
      <DemoSection
        title="VehicleTile"
        cells={4}
        note="How far it will go, the car with what is left in it, and what can be done from here."
      >
        <DemoGrid size="M">
          <VehicleTile
            entityId="sensor.tesla_model3"
            icon={<Icon path={mdiCarElectric} />}
            lockEntityId="lock.tesla_model3_lock"
            climateEntityId="climate.tesla_model3_climate"
            startEntityId="button.tesla_model3_remote_start"
          />
          <VehicleTile entityId="sensor.family_van" icon={<Icon path={mdiCarElectric} />} />
          <VehicleTile entityId="sensor.farm_truck" icon={<Icon path={mdiCar} />} />
        </DemoGrid>
        <DemoGrid size="L">
          <VehicleTile
            entityId="sensor.tesla_model3"
            icon={<Icon path={mdiCarElectric} />}
            lockEntityId="lock.tesla_model3_lock"
            climateEntityId="climate.tesla_model3_climate"
            startEntityId="button.tesla_model3_remote_start"
          />
        </DemoGrid>
      </DemoSection>
      <DemoSection
        title="TimerTile"
        cells={3}
        note="A turn of the dial is the whole time, the arc is what is left."
      >
        <DemoGrid size="M">
          <TimerTile entityId="timer.oven" icon={<Icon path={mdiTimerOutline} />} />
          <TimerTile entityId="timer.tea" icon={<Icon path={mdiTimerOutline} />} />
          <TimerTile entityId="timer.irrigation" icon={<Icon path={mdiTimerOutline} />} />
        </DemoGrid>
      </DemoSection>
    </DemoGroup>

    <DemoGroup title="Charts and energy">
      <DemoSection
        title="PlotTile"
        cells={4}
        note="A day with round hours and round numbers on its axes, the limits as lines, and a readout under the pointer."
      >
        <DemoGrid size="L">
          <PlotTile
            entityId="sensor.outdoor_temperature"
            icon={<Icon path={mdiChartLine} />}
            precision={1}
            points={96}
          />
          <PlotTile
            entityId="sensor.basement_humidity"
            icon={<Icon path={mdiWaterPercent} />}
            precision={0}
            points={96}
            thresholds={{ warn: { gt: 70 }, alarm: { gt: 85 } }}
          />
        </DemoGrid>
      </DemoSection>
      <DemoSection
        title="HeatmapTile · HistoryBarsTile"
        cells={2}
        note="What each day came to, and today beside what is usual by now: from a list in an attribute, a meter that never starts over, one that counts back, and a reading, whose days run from their lowest to their highest. A sensor with a state_class goes back as far as asked, any other as far as the recorder does (ten days)."
      >
        <DemoGrid size="M">
          <HeatmapTile entityId="sensor.daily_energy" icon={<Icon path={mdiCalendarMonth} />} />
          <HistoryBarsTile
            entityId="sensor.daily_energy"
            icon={<Icon path={mdiChartBar} />}
            attributeKey="history_28d"
            bars={14}
          />
          {['sensor.house_meter', 'sensor.grid_meter', 'sensor.outdoor_temperature'].flatMap((id) => [
            <HeatmapTile key={`${id} map`} entityId={id} icon={<Icon path={mdiCalendarMonth} />} />,
            <HistoryBarsTile key={`${id} bars`} entityId={id} icon={<Icon path={mdiChartBar} />} />,
          ])}
        </DemoGrid>
      </DemoSection>
      <DemoSection title="HVACScheduleTile" cells={2}>
        <DemoGrid size="L">
          <HVACScheduleTile
            entityId="sensor.hvac_schedule_living_room"
            icon={<Icon path={mdiCalendarClock} />}
          />
        </DemoGrid>
      </DemoSection>
      <DemoSection
        title="EnergyFlowTile"
        cells={2}
        note="A pipe per source, as thick as what runs through it. The dashes and the arrow run the way the power does: here the battery is charging."
      >
        <DemoGrid size="L">
          <EnergyFlowTile
            icon={<Icon path={mdiHomeLightningBolt} />}
            gridEntityId="sensor.grid_power"
            solarEntityId="sensor.solar_power"
            batteryEntityId="sensor.battery_power"
            homeEntityId="sensor.home_consumption"
          />
        </DemoGrid>
      </DemoSection>
      <DemoSection
        title="SankeyTile"
        cells={4}
        note="Power flow with proportional ribbons between sources and consumers. A negative reading moves to the other column: the battery is listed as a source and shows as a consumer while it charges. The second pane lists one circuit only, so the rest of the supply shows as Unmetered."
      >
        <DemoGrid size="L">
          <SankeyTile
            icon={<Icon path={mdiTransmissionTower} />}
            sources={[
              { entityId: 'sensor.grid_power', label: 'Grid' },
              { entityId: 'sensor.solar_power', label: 'Solar' },
              { entityId: 'sensor.battery_power', label: 'Battery' },
            ]}
            consumers={[{ entityId: 'sensor.home_consumption', label: 'Home' }]}
          />
          <SankeyTile
            label="Power flow, one circuit"
            icon={<Icon path={mdiTransmissionTower} />}
            sources={[
              { entityId: 'sensor.grid_power', label: 'Grid' },
              { entityId: 'sensor.solar_power', label: 'Solar' },
            ]}
            consumers={[{ entityId: 'sensor.power_consumption', label: 'Circuits' }]}
          />
        </DemoGrid>
      </DemoSection>
    </DemoGroup>

    <DemoGroup title="Weather, time and cameras">
      <DemoSection
        title="WeatherTile · WeeklyDigestTile"
        cells={4}
        note="Now, and as many days as the pane has room for. Press it for the next 24 hours."
      >
        <DemoGrid size="L">
          <WeatherTile entityId="weather.home" icon={<Icon path={mdiWeatherPartlyCloudy} />} />
          <WeeklyDigestTile icon={<Icon path={mdiViewDashboard} />} demo />
        </DemoGrid>
      </DemoSection>
      <DemoSection title="WindCompassTile · SunMoonTile" cells={2}>
        <DemoGrid size="M">
          <WindCompassTile
            speedEntityId="sensor.wind_speed"
            directionEntityId="sensor.wind_direction"
            gustEntityId="sensor.wind_gust"
            icon={<Icon path={mdiCompass} />}
          />
          <SunMoonTile
            sunEntityId="sun.sun"
            moonEntityId="sensor.moon_phase"
            icon={<Icon path={mdiWeatherSunny} />}
          />
        </DemoGrid>
      </DemoSection>
      <DemoSection title="ClockTile" cells={2}>
        <DemoGrid size="M">
          <ClockTile icon={<Icon path={mdiClock} />} />
          <ClockTile icon={<Icon path={mdiClock} />} showSeconds hour12 label="Local time" />
        </DemoGrid>
      </DemoSection>
      <DemoSection
        title="CameraTile"
        cells={3}
        note="The picture is the pane. It comes from entity_picture, or from snapshotUrl."
      >
        <DemoGrid size="M">
          <CameraTile entityId="camera.front_porch" icon={<Icon path={mdiCamera} />} />
          <CameraTile entityId="camera.backyard" icon={<Icon path={mdiCamera} />} />
          <CameraTile entityId="camera.driveway" icon={<Icon path={mdiCamera} />} />
        </DemoGrid>
      </DemoSection>
      <DemoSection
        title="WeatherRadarTile"
        cells={1}
        note="A frame for a radar map from Windy, RainViewer and the like."
      >
        <DemoGrid size="M">
          <WeatherRadarTile icon={<Icon path={mdiWeatherPouring} />} />
        </DemoGrid>
      </DemoSection>
      <DemoSection
        title="CalendarTile · MailboxTile"
        cells={3}
        note="The calendar leads with what is next. Something that has been on for days, like a holiday, comes after the rest of today."
      >
        <DemoGrid size="M">
          <CalendarTile entityId="calendar.home" icon={<Icon path={mdiCalendarMonth} />} />
          <MailboxTile entityId="sensor.mailbox" icon={<Icon path={mdiMailbox} />} />
          <MailboxTile entityId="sensor.mailbox_barn" icon={<Icon path={mdiMailbox} />} />
        </DemoGrid>
      </DemoSection>
      <DemoSection
        title="CountdownTile · TrashScheduleTile"
        cells={3}
        note="Days until a date, then today, tomorrow and hours. Optional repeat (daily/weekly/monthly/yearly)."
      >
        <DemoGrid size="M">
          <CountdownTile entityId="sensor.vacation_countdown" icon={<Icon path={mdiTimerOutline} />} />
          <CountdownTile targetIso="2020-06-21" repeat="yearly" label="Midsummer" />
          <TrashScheduleTile entityId="sensor.trash_pickup" icon={<Icon path={mdiTrashCan} />} />
        </DemoGrid>
      </DemoSection>
    </DemoGroup>

    <DemoGroup title="Lists and people">
      <DemoSection title="StatusListTile" cells={2}>
        <DemoGrid size="M">
          <StatusListTile
            label="Entry points"
            icon={<Icon path={mdiDoor} />}
            entries={[
              { entityId: 'binary_sensor.front_door', label: 'Front', activeStatus: 'warn' },
              { entityId: 'binary_sensor.back_door', label: 'Back', activeStatus: 'warn' },
              { entityId: 'binary_sensor.patio_door', label: 'Patio', activeStatus: 'warn' },
              { entityId: 'binary_sensor.garage_door', label: 'Garage', activeStatus: 'warn' },
            ]}
          />
          <StatusListTile
            label="Lights"
            icon={<Icon path={mdiLightbulbOn} />}
            entries={[
              { entityId: 'light.kitchen_main', label: 'Kitchen' },
              { entityId: 'light.basement_workshop', label: 'Workshop' },
              { entityId: 'switch.porch_light', label: 'Porch' },
            ]}
          />
        </DemoGrid>
      </DemoSection>
      <DemoSection
        title="IrrigationTile"
        cells={2}
        note="A switch for every zone. With a timer it says how much longer the running one has."
      >
        <DemoGrid size="M">
          <IrrigationTile
            icon={<Icon path={mdiSprinkler} />}
            zones={[
              { entityId: 'switch.irrigation_zone_1', label: 'Lawn' },
              { entityId: 'switch.irrigation_zone_2', label: 'Garden' },
              { entityId: 'switch.irrigation_zone_3', label: 'Beds' },
              { entityId: 'switch.irrigation_zone_4', label: 'Orchard' },
            ]}
            timerEntityId="timer.irrigation"
          />
          <IrrigationTile
            icon={<Icon path={mdiSprinkler} />}
            zones={[{ entityId: 'switch.irrigation_zone_2', label: 'Garden' }]}
          />
        </DemoGrid>
      </DemoSection>
      <DemoSection
        title="AreaListTile"
        cells={2}
        note="Rooms as a table: readings, sensors and switches, one row each."
      >
        <DemoGrid size="L">
          <AreaListTile
            label="Bedrooms"
            icon={<Icon path={mdiBed} />}
            rows={[
              {
                label: 'Master',
                cells: [
                  { type: 'value', entityId: 'sensor.master_bedroom_temp', precision: 0 },
                  { type: 'value', entityId: 'sensor.master_bedroom_humidity', precision: 0 },
                  {
                    type: 'binary',
                    entityId: 'binary_sensor.master_bedroom_occupancy',
                    icon: <Icon path={mdiMotionSensor} size={14} />,
                    activeStatus: 'info',
                  },
                  {
                    type: 'toggle',
                    entityId: 'light.master_bedroom',
                    icon: <Icon path={mdiLightbulbOn} size={14} />,
                  },
                ],
              },
              {
                label: 'Kids',
                cells: [
                  { type: 'value', entityId: 'sensor.kids_bedroom_temp', precision: 0 },
                  { type: 'value', entityId: 'sensor.kids_bedroom_humidity', precision: 0 },
                  {
                    type: 'binary',
                    entityId: 'binary_sensor.kids_bedroom_occupancy',
                    icon: <Icon path={mdiMotionSensor} size={14} />,
                    activeStatus: 'info',
                  },
                  {
                    type: 'toggle',
                    entityId: 'light.kids_bedroom',
                    icon: <Icon path={mdiLightbulbOn} size={14} />,
                  },
                ],
              },
              {
                label: 'Guest',
                cells: [
                  {
                    type: 'value',
                    entityId: 'sensor.guest_bedroom_temp',
                    precision: 0,
                    thresholds: { warn: { lt: 68 } },
                  },
                  { type: 'value', entityId: 'sensor.guest_bedroom_humidity', precision: 0 },
                  {
                    type: 'binary',
                    entityId: 'binary_sensor.guest_bedroom_occupancy',
                    icon: <Icon path={mdiMotionSensor} size={14} />,
                    activeStatus: 'info',
                  },
                  {
                    type: 'toggle',
                    entityId: 'light.guest_bedroom',
                    icon: <Icon path={mdiLightbulbOn} size={14} />,
                  },
                ],
              },
            ]}
          />
        </DemoGrid>
      </DemoSection>
      <DemoSection
        title="TodoListTile · NotificationFeedTile"
        cells={2}
        note="Press a task to tick it off. The feed needs no entity: it has the notifications of Home Assistant and what the doors, locks and detectors did. The most serious of the last day is the headline."
      >
        <DemoGrid size="M">
          <TodoListTile entityId="todo.house_chores" icon={<Icon path={mdiCheckboxMultipleMarked} />} />
          <NotificationFeedTile icon={<Icon path={mdiBell} />} />
        </DemoGrid>
      </DemoSection>
      <DemoSection
        title="PersonTile · PresenceListTile"
        cells={3}
        note="A bright ring is home, a thin one is away. With a picture in Home Assistant the face takes the place of the initials."
      >
        <DemoGrid size="S">
          <PersonTile entityId="person.user_1" icon={<Icon path={mdiAccount} />} />
          <PersonTile entityId="person.user_2" icon={<Icon path={mdiAccount} />} />
          <PresenceListTile
            icon={<Icon path={mdiAccountGroup} />}
            personIds={['person.user_1', 'person.user_2', 'person.guest']}
          />
        </DemoGrid>
        <p className="demo-section__note">With more height: the day of one person, or a row for everybody.</p>
        <DemoGrid size="M">
          <PersonTile entityId="person.user_1" icon={<Icon path={mdiAccount} />} />
          <PresenceListTile
            icon={<Icon path={mdiAccountGroup} />}
            personIds={['person.user_1', 'person.user_2', 'person.guest']}
          />
        </DemoGrid>
      </DemoSection>
      <DemoSection title="MultiMetricTile" cells={1}>
        <DemoGrid size="M">
          <MultiMetricTile
            label="Oil boiler"
            icon={<Icon path={mdiFire} />}
            pill="Firing"
            metrics={[
              {
                entityId: 'sensor.boiler_supply_temp',
                label: 'Supply',
                precision: 1,
                thresholds: { warn: { gt: 175 } },
              },
              { entityId: 'sensor.boiler_return_temp', label: 'Return', precision: 1 },
              {
                entityId: 'sensor.boiler_delta_t',
                label: 'Delta-T',
                precision: 1,
                thresholds: { warn: { lt: 15 } },
              },
              {
                entityId: 'sensor.boiler_pressure',
                label: 'Pressure',
                precision: 1,
                thresholds: { warn: { gt: 18 }, alarm: { gt: 22 } },
              },
            ]}
          />
        </DemoGrid>
      </DemoSection>
    </DemoGroup>

    <DemoGroup title="Machines and network">
      <DemoSection
        title="NetworkTile"
        cells={2}
        note="With sensors for the two speeds it draws a trend. With only the attributes of the connection it shows the outages."
      >
        <DemoGrid size="M">
          <NetworkTile
            entityId="sensor.internet_status"
            icon={<Icon path={mdiWifi} />}
            downloadEntityId="sensor.wan_download"
            uploadEntityId="sensor.wan_upload"
            pingEntityId="sensor.wan_ping"
          />
          <NetworkTile entityId="sensor.internet_status" icon={<Icon path={mdiWifi} />} />
        </DemoGrid>
      </DemoSection>
      <DemoSection title="ServerStatsTile" cells={2}>
        <DemoGrid size="M">
          <ServerStatsTile
            icon={<Icon path={mdiServerNetwork} />}
            cpuEntityId="sensor.ha_cpu"
            memoryEntityId="sensor.ha_memory"
            diskEntityId="sensor.ha_disk"
          />
          <ServerStatsTile
            label="Docker host"
            icon={<Icon path={mdiServerNetwork} />}
            cpuEntityId="sensor.docker_host_cpu"
            memoryEntityId="sensor.docker_host_memory"
            diskEntityId=""
          />
        </DemoGrid>
      </DemoSection>
      <DemoSection
        title="SpeedTestTile · StarlinkTile · UDMTile"
        cells={4}
        note="The connection panes, one look with NetworkTile. With a sensor per figure they draw a trend; the second speed test has only the attributes of the test itself."
      >
        <DemoGrid size="M">
          <SpeedTestTile
            entityId="sensor.speedtest"
            icon={<Icon path={mdiSpeedometer} />}
            downloadEntityId="sensor.speedtest_download"
            uploadEntityId="sensor.speedtest_upload"
            pingEntityId="sensor.speedtest_ping"
          />
          <SpeedTestTile entityId="sensor.speedtest" icon={<Icon path={mdiSpeedometer} />} />
          <StarlinkTile
            entityId="sensor.starlink"
            icon={<Icon path={mdiSatelliteUplink} />}
            downloadEntityId="sensor.starlink_downlink"
            uploadEntityId="sensor.starlink_uplink"
            pingEntityId="sensor.starlink_ping"
          />
          <UDMTile
            entityId="sensor.udm"
            icon={<Icon path={mdiRouterNetwork} />}
            downloadEntityId="sensor.udm_wan_download"
            uploadEntityId="sensor.udm_wan_upload"
            cpuEntityId="sensor.udm_cpu"
            memoryEntityId="sensor.udm_memory"
          />
        </DemoGrid>
      </DemoSection>
      <DemoSection
        title="HomelabTile"
        cells={2}
        note="A block per host, in the richest form in which all of them fit. A host with a status sensor that is down goes first."
      >
        <DemoGrid size="M">
          <HomelabTile
            icon={<Icon path={mdiServerNetwork} />}
            hosts={[
              {
                name: 'Home Assistant',
                cpuEntityId: 'sensor.ha_cpu',
                memoryEntityId: 'sensor.ha_memory',
                diskEntityId: 'sensor.ha_disk',
                uptimeEntityId: 'sensor.ha_uptime',
              },
              {
                name: 'NAS',
                cpuEntityId: 'sensor.nas_cpu',
                memoryEntityId: 'sensor.nas_memory',
                diskEntityId: 'sensor.nas_storage',
                uptimeEntityId: 'sensor.nas_uptime',
              },
              {
                name: 'Docker',
                cpuEntityId: 'sensor.docker_host_cpu',
                memoryEntityId: 'sensor.docker_host_memory',
                diskEntityId: 'sensor.docker_host_disk',
                uptimeEntityId: 'sensor.docker_host_uptime',
              },
            ]}
          />
          <HomelabTile
            label="One is down"
            icon={<Icon path={mdiServerNetwork} />}
            hosts={[
              {
                name: 'NAS',
                cpuEntityId: 'sensor.nas_cpu',
                memoryEntityId: 'sensor.nas_memory',
                diskEntityId: 'sensor.nas_storage',
              },
              {
                name: 'Media box',
                cpuEntityId: 'sensor.media_box_cpu',
                memoryEntityId: 'sensor.media_box_memory',
                statusEntityId: 'binary_sensor.media_box_up',
              },
            ]}
          />
        </DemoGrid>
      </DemoSection>
      <DemoSection
        title="NASTile"
        cells={1}
        note="How full it is, with what is free inside the ring. Wider panes draw the last month and say when it will be full."
      >
        <DemoGrid size="M">
          <NASTile entityId="sensor.nas_storage" icon={<Icon path={mdiNas} />} />
        </DemoGrid>
      </DemoSection>
      <DemoSection
        title="LaundryTile"
        cells={3}
        note="The rim is the program, the drum behind the glass turns while the machine runs. The third pane is a house with one machine."
      >
        <DemoGrid size="M">
          <LaundryTile
            washerEntityId="sensor.washing_machine"
            dryerEntityId="sensor.dryer"
            icon={<Icon path={mdiWashingMachine} />}
          />
          <LaundryTile
            label="Both running"
            washerEntityId="sensor.washing_machine"
            dryerEntityId="sensor.dishwasher"
            icon={<Icon path={mdiWashingMachine} />}
          />
          <LaundryTile
            label="Washer"
            washerEntityId="sensor.washing_machine"
            dryerEntityId=""
            icon={<Icon path={mdiWashingMachine} />}
          />
        </DemoGrid>
      </DemoSection>
      <DemoSection
        title="ApplianceTile"
        cells={4}
        note="One machine. What it shows follows from what the machine reports: a program with an end, heat on its way to a target, two temperatures, or only whether it is on."
      >
        <DemoGrid size="M">
          <ApplianceTile entityId="sensor.dishwasher" icon={<Icon path={mdiDishwasher} />} />
          <ApplianceTile entityId="sensor.oven" icon={<Icon path={mdiStove} />} />
          <ApplianceTile entityId="sensor.refrigerator" icon={<Icon path={mdiFridge} />} />
          <ApplianceTile entityId="sensor.microwave" icon={<Icon path={mdiMicrowave} />} />
        </DemoGrid>
      </DemoSection>
      <DemoSection
        title="BeehiveTile · GeneratorTile"
        cells={2}
        note="A hive on a scale with a week of it, and a standby generator with its fuel and its weekly test."
      >
        <DemoGrid size="M">
          <BeehiveTile
            weightEntityId="sensor.beehive_weight"
            tempEntityId="sensor.beehive_temp"
            humidityEntityId="sensor.beehive_humidity"
            icon={<Icon path={mdiBeehiveOutline} />}
          />
          <GeneratorTile entityId="sensor.generator" icon={<Icon path={mdiEngine} />} />
        </DemoGrid>
      </DemoSection>
    </DemoGroup>
  </div>
);
