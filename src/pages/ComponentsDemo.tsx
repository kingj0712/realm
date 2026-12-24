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
  mdiBrightness6,
  mdiCalendarClock,
  mdiCalendarMonth,
  mdiCamera,
  mdiChartBar,
  mdiChartLine,
  mdiChartTimelineVariant,
  mdiCheckboxMultipleMarked,
  mdiClock,
  mdiCompass,
  mdiDoor,
  mdiEngine,
  mdiFan,
  mdiFire,
  mdiFlash,
  mdiFlashTriangle,
  mdiGarage,
  mdiGarageOpen,
  mdiGauge,
  mdiHome,
  mdiHomeThermometer,
  mdiLightbulbOn,
  mdiLockOutline,
  mdiMailbox,
  mdiMotionSensor,
  mdiMusic,
  mdiPalette,
  mdiPowerPlug,
  mdiRobotVacuum,
  mdiServerNetwork,
  mdiShakerOutline,
  mdiSmokeDetectorVariant,
  mdiSprinkler,
  mdiThermometer,
  mdiTimerOutline,
  mdiTransmissionTower,
  mdiTrashCan,
  mdiTrendingUp,
  mdiWater,
  mdiWaterAlert,
  mdiWaterPercent,
  mdiWaterPump,
  mdiWeatherPartlyCloudy,
  mdiWeatherPouring,
  mdiWeatherSunny,
  mdiWifi,
  mdiWindowOpen,
  mdiWrench,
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
  NASTile,
  SpeedTestTile,
  StarlinkTile,
  UDMTile,
  VehicleTile,
  LaundryTile,
  SankeyTile,
  CountdownTile,
  WeatherRadarTile,
  ApplianceTile,
  HomelabTile,
} from '../components/tiles';
import { Icon } from '../components/Icon';
import { Pane } from '../layout/PaneContext';
import { gridPaneBox } from '../layout/paneSize';
import { SIZE, type SizeClass } from '../edit/types';

interface DemoGridProps {
  // The size a dashboard would give these panes. Set it for every migrated
  // tile: their layout fills a pane of a known height and has none of its own.
  // Left out, a pane is as tall as its content, which is how the tiles that
  // still draw into the old body want it.
  size?: SizeClass;
  className?: string;
  children: ReactNode;
}

// One row of the catalog. Each tile sits in a <Pane>, as on a dashboard, so it
// can ask how big it is.
const DemoGrid: FC<DemoGridProps> = ({ size, className = '', children }) => {
  const height = size ? gridPaneBox(SIZE[size], 12, 1368).h : undefined;
  return (
    <div className={`demo-grid ${className}`}>
      {Children.map(children, (tile) => (
        <Pane className={size ? undefined : 'demo-pane'} nominalHeight={height ?? 216} height={height}>
          {tile}
        </Pane>
      ))}
    </div>
  );
};

export const ComponentsDemo: FC = () => (
  <div className="page">
    <h1 className="page__title">Components</h1>
    <p className="page__lede">Every tile variant against the mock dataset. Click to interact.</p>

    <section className="demo-section">
      <h2 className="demo-section__title">ClimateThermostatTile (NEW)</h2>
      <p className="demo-section__note">
        Full thermostat with mode/fan/preset buttons, current+target+humidity. More detail than SetpointTile.
      </p>
      <DemoGrid className="--multi">
        <ClimateThermostatTile entityId="climate.thermostat_main" icon={<Icon path={mdiHomeThermometer} />} />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">AirPurifierTile (NEW)</h2>
      <p className="demo-section__note">
        PM1/PM2.5/PM10 + filter life + fan presets. Animated airflow when active.
      </p>
      <DemoGrid className="--multi">
        <AirPurifierTile
          fanEntityId="fan.living_room_purifier"
          pm1EntityId="sensor.air_pm1"
          pm25EntityId="sensor.air_pm25"
          pm10EntityId="sensor.air_pm10"
          filterLifeEntityId="sensor.air_filter_life"
          icon={<Icon path={mdiFan} />}
        />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">LightFanTile (NEW)</h2>
      <p className="demo-section__note">
        Combined ceiling light + fan. Brightness slider, speed selector, direction toggle.
      </p>
      <DemoGrid className="--multi">
        <LightFanTile
          lightEntityId="light.living_room_dimmer"
          fanEntityId="fan.ceiling_fan"
          icon={<Icon path={mdiFan} />}
        />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">CurtainTile (NEW)</h2>
      <p className="demo-section__note">Animated curtains that slide open/closed based on cover position.</p>
      <DemoGrid>
        <CurtainTile entityId="cover.living_room_curtains" icon={<Icon path={mdiWindowOpen} />} />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">NASTile (NEW)</h2>
      <p className="demo-section__note">Storage donut + read/write throughput + connected users.</p>
      <DemoGrid>
        <NASTile entityId="sensor.nas_storage" icon={<Icon path={mdiServerNetwork} />} />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">SpeedTestTile / StarlinkTile / UDMTile (NEW)</h2>
      <p className="demo-section__note">Network family. Run-test button, obstruction bar, client count.</p>
      <DemoGrid>
        <SpeedTestTile entityId="sensor.speedtest" icon={<Icon path={mdiTrendingUp} />} />
        <StarlinkTile entityId="sensor.starlink" icon={<Icon path={mdiWifi} />} />
        <UDMTile entityId="sensor.udm" icon={<Icon path={mdiServerNetwork} />} />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">VehicleTile (NEW)</h2>
      <p className="demo-section__note">Car: battery + range + lock/start/climate controls.</p>
      <DemoGrid>
        <VehicleTile
          entityId="sensor.tesla_model3"
          icon={<Icon path={mdiHome} />}
          lockEntityId="lock.tesla_model3_lock"
          climateEntityId="climate.tesla_model3_climate"
          startEntityId="button.tesla_model3_remote_start"
        />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">LaundryTile (NEW)</h2>
      <p className="demo-section__note">
        Washer + dryer side-by-side. Drum spins (CSS rotation) when state = running.
      </p>
      <DemoGrid className="--multi">
        <LaundryTile
          washerEntityId="sensor.washing_machine"
          dryerEntityId="sensor.dryer"
          icon={<Icon path={mdiWrench} />}
        />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">SankeyTile (NEW)</h2>
      <p className="demo-section__note">
        Power flow with proportional ribbons between sources and consumers. A negative reading moves to the
        other column: the battery is listed as a source and shows as a consumer while it charges. The second
        pane lists one circuit only, so the rest of the supply shows as Unmetered.
      </p>
      {/* Same grid as EnergyFlowTile below, so the two panes sit side by side
          at a width a dashboard would really give them. */}
      <DemoGrid className="--energy">
        <SankeyTile
          icon={<Icon path={mdiTransmissionTower} />}
          sources={[
            { entityId: 'sensor.grid_power', label: 'GRID' },
            { entityId: 'sensor.solar_power', label: 'SOLAR' },
            { entityId: 'sensor.battery_power', label: 'BATTERY' },
          ]}
          consumers={[{ entityId: 'sensor.home_consumption', label: 'HOME' }]}
        />
        <SankeyTile
          label="POWER FLOW (ONE CIRCUIT)"
          icon={<Icon path={mdiTransmissionTower} />}
          sources={[
            { entityId: 'sensor.grid_power', label: 'GRID' },
            { entityId: 'sensor.solar_power', label: 'SOLAR' },
          ]}
          consumers={[{ entityId: 'sensor.power_consumption', label: 'CIRCUITS' }]}
        />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">CountdownTile (NEW)</h2>
      <p className="demo-section__note">
        D/H/M/S countdown to a target. Optional repeat (daily/weekly/monthly/yearly).
      </p>
      <DemoGrid>
        <CountdownTile entityId="sensor.vacation_countdown" icon={<Icon path={mdiTimerOutline} />} />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">WeatherRadarTile (NEW)</h2>
      <p className="demo-section__note">
        Iframe slot for windy.com / rainviewer / etc. Animated radar placeholder when no URL set.
      </p>
      <DemoGrid className="--multi">
        <WeatherRadarTile icon={<Icon path={mdiWeatherPouring} />} />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">ApplianceTile (NEW)</h2>
      <p className="demo-section__note">
        Generic appliance — wires to Samsung/SmartThings shaped sensors (cycle, time remaining, temps, door,
        power).
      </p>
      <DemoGrid>
        <ApplianceTile entityId="sensor.dishwasher" icon={<Icon path={mdiWrench} />} />
        <ApplianceTile entityId="sensor.oven" icon={<Icon path={mdiFire} />} />
        <ApplianceTile entityId="sensor.refrigerator" icon={<Icon path={mdiHome} />} />
        <ApplianceTile entityId="sensor.microwave" icon={<Icon path={mdiWrench} />} />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">HomelabTile (NEW)</h2>
      <p className="demo-section__note">Multiple homelab hosts in one tile, each with CPU + RAM bars.</p>
      <DemoGrid className="--multi">
        <HomelabTile
          icon={<Icon path={mdiServerNetwork} />}
          hosts={[
            { name: 'HA', cpuEntityId: 'sensor.ha_cpu', memoryEntityId: 'sensor.ha_memory' },
            { name: 'NAS', cpuEntityId: 'sensor.nas_cpu', memoryEntityId: 'sensor.nas_memory' },
            {
              name: 'DOCKER',
              cpuEntityId: 'sensor.docker_host_cpu',
              memoryEntityId: 'sensor.docker_host_memory',
            },
          ]}
        />
      </DemoGrid>
    </section>

    {/* === Round-4 tiles (the prior 20) === */}

    <section className="demo-section">
      <h2 className="demo-section__title">CalendarTile · TodoListTile · NotificationFeedTile</h2>
      <DemoGrid>
        <CalendarTile entityId="calendar.home" icon={<Icon path={mdiCalendarMonth} />} />
        <TodoListTile entityId="todo.house_chores" icon={<Icon path={mdiCheckboxMultipleMarked} />} />
        <NotificationFeedTile entityId="sensor.notifications" icon={<Icon path={mdiBell} />} />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">PersonTile · PresenceListTile</h2>
      <DemoGrid>
        <PersonTile entityId="person.user_1" icon={<Icon path={mdiAccount} />} />
        <PersonTile entityId="person.user_2" icon={<Icon path={mdiAccount} />} />
        <PresenceListTile
          icon={<Icon path={mdiAccountGroup} />}
          personIds={['person.user_1', 'person.user_2', 'person.guest']}
        />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">SceneButtonTile</h2>
      <DemoGrid>
        <SceneButtonTile entityId="scene.good_morning" icon={<Icon path={mdiWeatherSunny} />} />
        <SceneButtonTile entityId="scene.movie_night" icon={<Icon path={mdiAutoFix} />} />
        <SceneButtonTile entityId="scene.bedtime" icon={<Icon path={mdiBed} />} />
        <SceneButtonTile entityId="scene.away_mode" icon={<Icon path={mdiLockOutline} />} />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">WindCompassTile · SunMoonTile</h2>
      <DemoGrid>
        <WindCompassTile
          speedEntityId="sensor.wind_speed"
          directionEntityId="sensor.wind_direction"
          icon={<Icon path={mdiCompass} />}
        />
        <SunMoonTile
          sunEntityId="sun.sun"
          moonEntityId="sensor.moon_phase"
          icon={<Icon path={mdiWeatherSunny} />}
        />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">HeatmapTile · HistoryBarsTile · ServerStatsTile</h2>
      <DemoGrid>
        <HeatmapTile entityId="sensor.daily_energy" icon={<Icon path={mdiChartTimelineVariant} />} />
        <HistoryBarsTile
          entityId="sensor.daily_energy"
          icon={<Icon path={mdiChartBar} />}
          attributeKey="history_28d"
          bars={14}
        />
        <ServerStatsTile
          icon={<Icon path={mdiServerNetwork} />}
          cpuEntityId="sensor.ha_cpu"
          memoryEntityId="sensor.ha_memory"
          diskEntityId="sensor.ha_disk"
        />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">
        VacuumTile · BeehiveTile · IrrigationTile · TrashScheduleTile · GeneratorTile · MailboxTile
      </h2>
      <DemoGrid>
        <VacuumTile entityId="vacuum.living_room" icon={<Icon path={mdiRobotVacuum} />} />
        <BeehiveTile
          weightEntityId="sensor.beehive_weight"
          tempEntityId="sensor.beehive_temp"
          humidityEntityId="sensor.beehive_humidity"
          icon={<Icon path={mdiBeehiveOutline} />}
        />
        <IrrigationTile
          icon={<Icon path={mdiSprinkler} />}
          zones={[
            { entityId: 'switch.irrigation_zone_1', label: 'LAWN' },
            { entityId: 'switch.irrigation_zone_2', label: 'GARDEN' },
            { entityId: 'switch.irrigation_zone_3', label: 'BEDS' },
            { entityId: 'switch.irrigation_zone_4', label: 'ORCHARD' },
          ]}
        />
        <TrashScheduleTile entityId="sensor.trash_pickup" icon={<Icon path={mdiTrashCan} />} />
        <GeneratorTile entityId="sensor.generator" icon={<Icon path={mdiEngine} />} />
        <MailboxTile entityId="sensor.mailbox" icon={<Icon path={mdiMailbox} />} />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">TimerTile · HVACScheduleTile</h2>
      <DemoGrid>
        <TimerTile entityId="timer.oven" icon={<Icon path={mdiTimerOutline} />} />
        <HVACScheduleTile
          entityId="sensor.hvac_schedule_living_room"
          icon={<Icon path={mdiCalendarClock} />}
        />
      </DemoGrid>
    </section>

    {/* === Original tiles === */}

    <section className="demo-section">
      <h2 className="demo-section__title">EnergyFlowTile</h2>
      <p className="demo-section__note">
        Animated dashed flow lines toward home. Reversed direction when battery is charging.
      </p>
      <DemoGrid className="--energy">
        <EnergyFlowTile
          icon={<Icon path={mdiFlashTriangle} />}
          gridEntityId="sensor.grid_power"
          solarEntityId="sensor.solar_power"
          batteryEntityId="sensor.battery_power"
          homeEntityId="sensor.home_consumption"
        />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">WeatherTile</h2>
      <p className="demo-section__note">Current conditions + 3-day forecast strip.</p>
      <DemoGrid className="--weather">
        <WeatherTile entityId="weather.home" icon={<Icon path={mdiWeatherPartlyCloudy} />} />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">PlotTile</h2>
      <p className="demo-section__note">
        Full chart with Y gridlines, axis labels, line + filled area. Hand-rolled SVG (no chart lib).
      </p>
      <DemoGrid className="--plot">
        <PlotTile
          entityId="sensor.outdoor_temperature"
          icon={<Icon path={mdiChartLine} />}
          precision={1}
          points={60}
          timeRange="60m"
        />
        <PlotTile
          entityId="sensor.power_consumption"
          icon={<Icon path={mdiFlash} />}
          precision={2}
          points={90}
          timeRange="90m"
          thresholds={{ warn: { gt: 4 }, alarm: { gt: 6 } }}
        />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">CameraTile</h2>
      <p className="demo-section__note">
        Placeholder viewport with REC overlay and live timestamp. Real wiring: pass entity_picture as
        snapshotUrl.
      </p>
      <DemoGrid className="--camera">
        <CameraTile entityId="camera.front_porch" icon={<Icon path={mdiCamera} />} />
        <CameraTile entityId="camera.backyard" icon={<Icon path={mdiCamera} />} />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">MediaPlayerTile</h2>
      <p className="demo-section__note">
        Track info + progress + transport. Animated equalizer when playing.
      </p>
      <DemoGrid className="--media">
        <MediaPlayerTile entityId="media_player.living_room" icon={<Icon path={mdiMusic} />} />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">ColorPickerTile</h2>
      <p className="demo-section__note">
        Hue strip + brightness. Commits hs_color on release, keeping the bulb's saturation.
      </p>
      <DemoGrid>
        <ColorPickerTile entityId="light.living_room_accent" icon={<Icon path={mdiPalette} />} />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">AreaListTile</h2>
      <p className="demo-section__note">Multiple entities per row (values, binary indicators, controls).</p>
      <DemoGrid className="--multi">
        <AreaListTile
          label="BEDROOMS"
          icon={<Icon path={mdiBed} />}
          rows={[
            {
              label: 'MASTER',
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
              label: 'KIDS',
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
              label: 'GUEST',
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
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">SliderTile</h2>
      <DemoGrid>
        <SliderTile entityId="light.living_room_dimmer" icon={<Icon path={mdiBrightness6} />} />
        <SliderTile entityId="light.kitchen_main" icon={<Icon path={mdiBrightness6} />} />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">ClockTile</h2>
      <DemoGrid>
        <ClockTile icon={<Icon path={mdiClock} />} />
        <ClockTile icon={<Icon path={mdiClock} />} showSeconds hour12 label="LOCAL TIME" />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">GaugeTile</h2>
      <DemoGrid size="M" className="--gauge">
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
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">DonutTile</h2>
      <DemoGrid className="--gauge">
        <DonutTile entityId="sensor.ups_battery" icon={<Icon path={mdiBatteryHigh} />} />
        <DonutTile entityId="sensor.softener_salt" icon={<Icon path={mdiShakerOutline} />} />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">NetworkTile</h2>
      <p className="demo-section__note">
        With sensors for the two speeds it draws a trend. With only the attributes of the connection it shows
        the outages.
      </p>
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
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">TankTile</h2>
      <DemoGrid size="M" className="--tank">
        <TankTile entityId="sensor.fuel_oil_level" icon={<Icon path={mdiBarrel} />} capacity="275 GAL" />
        <TankTile entityId="sensor.propane_level" icon={<Icon path={mdiBarrel} />} capacity="500 GAL" />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">SparklineTile</h2>
      <DemoGrid>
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
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">MultiMetricTile</h2>
      <DemoGrid className="--multi">
        <MultiMetricTile
          label="OIL BOILER"
          icon={<Icon path={mdiFire} />}
          status="warn"
          pill="FIRING"
          columns={4}
          metrics={[
            {
              entityId: 'sensor.boiler_supply_temp',
              label: 'SUPPLY',
              precision: 1,
              thresholds: { warn: { gt: 175 } },
            },
            { entityId: 'sensor.boiler_return_temp', label: 'RETURN', precision: 1 },
            {
              entityId: 'sensor.boiler_delta_t',
              label: 'DELTA-T',
              precision: 1,
              thresholds: { warn: { lt: 15 } },
            },
            {
              entityId: 'sensor.boiler_pressure',
              label: 'PSI',
              precision: 1,
              thresholds: { warn: { gt: 18 }, alarm: { gt: 22 } },
            },
          ]}
        />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">StatusListTile</h2>
      <DemoGrid>
        <StatusListTile
          label="ENTRY POINTS"
          icon={<Icon path={mdiDoor} />}
          entries={[
            {
              entityId: 'binary_sensor.front_door',
              label: 'FRONT',
              stateLabels: { on: 'OPEN', off: 'CLOSED' },
              activeStatus: 'warn',
            },
            {
              entityId: 'binary_sensor.back_door',
              label: 'BACK',
              stateLabels: { on: 'OPEN', off: 'CLOSED' },
              activeStatus: 'warn',
            },
            {
              entityId: 'binary_sensor.patio_door',
              label: 'PATIO',
              stateLabels: { on: 'OPEN', off: 'CLOSED' },
              activeStatus: 'warn',
            },
            {
              entityId: 'binary_sensor.garage_door',
              label: 'GARAGE',
              stateLabels: { on: 'OPEN', off: 'CLOSED' },
              activeStatus: 'warn',
            },
          ]}
        />
        <StatusListTile
          label="LIGHTS"
          icon={<Icon path={mdiLightbulbOn} />}
          entries={[
            { entityId: 'light.kitchen_main', label: 'KITCHEN', activeStatus: 'info' },
            { entityId: 'light.basement_workshop', label: 'WORKSHOP', activeStatus: 'info' },
            { entityId: 'switch.porch_light', label: 'PORCH', activeStatus: 'info' },
          ]}
        />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">BarTile</h2>
      <DemoGrid>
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
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">ButtonTile</h2>
      <DemoGrid>
        <ButtonTile
          entityId="cover.garage_door"
          icon={<Icon path={mdiGarage} />}
          buttonText="OPERATE"
          states={{
            open: { pill: 'OPEN', status: 'warn', buttonText: 'CLOSE' },
            closed: { pill: 'CLOSED', status: 'ok', buttonText: 'OPEN' },
            opening: { pill: 'OPENING', status: 'info', buttonText: 'STOP' },
            closing: { pill: 'CLOSING', status: 'info', buttonText: 'STOP' },
          }}
        />
        <ButtonTile
          entityId="light.basement_workshop"
          icon={<Icon path={mdiLightbulbOn} />}
          buttonText="TOGGLE"
          states={{ on: { pill: 'ON', status: 'info' }, off: { pill: 'OFF', status: 'idle' } }}
        />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">StatusTile</h2>
      <DemoGrid size="S">
        <StatusTile
          entityId="binary_sensor.garage_door"
          icon={<Icon path={mdiGarageOpen} />}
          states={{ on: { text: 'OPEN', status: 'warn' }, off: { text: 'CLOSED', status: 'ok' } }}
        />
        <StatusTile
          entityId="binary_sensor.front_door"
          icon={<Icon path={mdiDoor} />}
          states={{ on: { text: 'OPEN', status: 'alarm' }, off: { text: 'CLOSED', status: 'ok' } }}
        />
        <StatusTile
          entityId="binary_sensor.basement_motion"
          icon={<Icon path={mdiMotionSensor} />}
          states={{ on: { text: 'MOTION', status: 'info' }, off: { text: 'CLEAR', status: 'idle' } }}
        />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">ValueTile</h2>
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
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">ToggleTile</h2>
      <DemoGrid>
        <ToggleTile entityId="switch.porch_light" icon={<Icon path={mdiPowerPlug} />} />
        <ToggleTile entityId="light.kitchen_main" icon={<Icon path={mdiLightbulbOn} />} />
        <ToggleTile entityId="light.basement_workshop" icon={<Icon path={mdiLightbulbOn} />} />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">SetpointTile</h2>
      <DemoGrid>
        <SetpointTile entityId="climate.living_room" icon={<Icon path={mdiHomeThermometer} />} />
        <SetpointTile entityId="climate.bedroom" icon={<Icon path={mdiHomeThermometer} />} />
      </DemoGrid>
    </section>

    <section className="demo-section">
      <h2 className="demo-section__title">AlarmTile</h2>
      <DemoGrid size="S">
        <AlarmTile entityId="binary_sensor.smoke_basement" icon={<Icon path={mdiSmokeDetectorVariant} />} />
        <AlarmTile entityId="binary_sensor.water_leak_basement" icon={<Icon path={mdiWaterAlert} />} />
        <AlarmTile
          entityId="binary_sensor.sump_high_water"
          icon={<Icon path={mdiWaterAlert} />}
          activeText="High water"
        />
      </DemoGrid>
    </section>

    <span style={{ display: 'none' }}>
      <Icon path={mdiTransmissionTower} />
    </span>
  </div>
);
