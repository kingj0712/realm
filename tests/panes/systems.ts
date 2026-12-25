import type { PaneCase } from './cases';

// Network gear, servers, storage and equipment.
// Each entry is rendered at every size in panes.spec.ts. Add the variants that
// look different: on and off, a long name, nothing to show.
const ha = {
  cpuEntityId: 'sensor.ha_cpu',
  memoryEntityId: 'sensor.ha_memory',
  diskEntityId: 'sensor.ha_disk',
};

// The demo's homelab, with everything a host can report.
const hosts = [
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
];
const media = {
  name: 'Media box',
  cpuEntityId: 'sensor.media_box_cpu',
  memoryEntityId: 'sensor.media_box_memory',
  statusEntityId: 'binary_sensor.media_box_up',
};
// Processor and memory alone, as the first dashboards had them.
const plain = hosts.map(({ name, cpuEntityId, memoryEntityId }) => ({ name, cpuEntityId, memoryEntityId }));

export const systems: PaneCase[] = [
  ['server', 'ServerStatsTile', { icon: 'mdiServerNetwork', ...ha }],
  // A disk past its limit: the fuel tank stands in for it.
  [
    'server-full',
    'ServerStatsTile',
    { label: 'Backup server', icon: 'mdiServerNetwork', ...ha, diskEntityId: 'sensor.ups_battery' },
  ],
  // No disk sensor at all, and one that does not exist.
  ['server-two', 'ServerStatsTile', { label: 'Docker host', ...ha, diskEntityId: '' }],
  ['server-dead', 'ServerStatsTile', { label: 'NAS', ...ha, diskEntityId: 'sensor.no_such_disk' }],
  [
    'server-gone',
    'ServerStatsTile',
    {
      label: 'Old laptop',
      cpuEntityId: 'sensor.old_cpu',
      memoryEntityId: 'sensor.old_memory',
      diskEntityId: 'sensor.old_disk',
    },
  ],
  [
    'speed',
    'SpeedTestTile',
    {
      entityId: 'sensor.speedtest',
      icon: 'mdiTrendingUp',
      downloadEntityId: 'sensor.speedtest_download',
      uploadEntityId: 'sensor.speedtest_upload',
      pingEntityId: 'sensor.speedtest_ping',
    },
  ],
  ['speed-plain', 'SpeedTestTile', { entityId: 'sensor.speedtest', icon: 'mdiTrendingUp' }],
  // Something with no result yet: a plain button.
  [
    'speed-never',
    'SpeedTestTile',
    { entityId: 'button.tesla_model3_remote_start', label: 'Fiber test', icon: 'mdiTrendingUp' },
  ],
  [
    'starlink',
    'StarlinkTile',
    {
      entityId: 'sensor.starlink',
      icon: 'mdiWifi',
      downloadEntityId: 'sensor.starlink_downlink',
      uploadEntityId: 'sensor.starlink_uplink',
      pingEntityId: 'sensor.starlink_ping',
    },
  ],
  ['starlink-plain', 'StarlinkTile', { entityId: 'sensor.starlink', icon: 'mdiWifi' }],
  [
    'udm',
    'UDMTile',
    {
      entityId: 'sensor.udm',
      icon: 'mdiServerNetwork',
      downloadEntityId: 'sensor.udm_wan_download',
      uploadEntityId: 'sensor.udm_wan_upload',
      cpuEntityId: 'sensor.udm_cpu',
      memoryEntityId: 'sensor.udm_memory',
    },
  ],
  ['udm-plain', 'UDMTile', { entityId: 'sensor.udm', icon: 'mdiServerNetwork' }],
  ['nas', 'NASTile', { entityId: 'sensor.nas_storage', icon: 'mdiServerNetwork' }],
  // Only a percentage, and past its limit.
  ['nas-full', 'NASTile', { entityId: 'sensor.ups_battery', label: 'Backup disk', icon: 'mdiServerNetwork' }],
  ['nas-gone', 'NASTile', { entityId: 'sensor.no_such_nas', label: 'Old NAS', icon: 'mdiServerNetwork' }],
  ['homelab', 'HomelabTile', { icon: 'mdiServerNetwork', hosts }],
  ['homelab-plain', 'HomelabTile', { icon: 'mdiServerNetwork', hosts: plain }],
  // One that is down, and one whose disk is past its limit.
  [
    'homelab-down',
    'HomelabTile',
    { icon: 'mdiServerNetwork', hosts: [{ ...hosts[1], diskEntityId: 'sensor.ups_battery' }, media] },
  ],
  ['homelab-one', 'HomelabTile', { label: 'Server', hosts: hosts.slice(0, 1) }],
  ['homelab-four', 'HomelabTile', { icon: 'mdiServerNetwork', hosts: [...hosts, media] }],
  [
    'homelab-many-long',
    'HomelabTile',
    {
      icon: 'mdiServerNetwork',
      hosts: [...hosts, media, ...plain].map((h, i) => ({
        ...h,
        name: i > 3 ? `${h.name} node ${i}` : h.name,
      })),
    },
  ],
  ['homelab-empty', 'HomelabTile', { icon: 'mdiServerNetwork', hosts: [] }],
  ['gen', 'GeneratorTile', { entityId: 'sensor.generator', icon: 'mdiEngine' }],
  // A machine with a state and nothing else.
  ['gen-bare', 'GeneratorTile', { entityId: 'sensor.dishwasher', label: 'Standby set', icon: 'mdiEngine' }],
  [
    'gen-gone',
    'GeneratorTile',
    { entityId: 'sensor.no_such_generator', label: 'Generator', icon: 'mdiEngine' },
  ],
  [
    'hive',
    'BeehiveTile',
    {
      label: 'Hive',
      icon: 'mdiBeehiveOutline',
      weightEntityId: 'sensor.beehive_weight',
      tempEntityId: 'sensor.beehive_temp',
      humidityEntityId: 'sensor.beehive_humidity',
    },
  ],
  ['hive-scale', 'BeehiveTile', { label: 'Hive 2', weightEntityId: 'sensor.beehive_weight' }],
  // The weather outside stands in for a nest that is far too cold.
  [
    'hive-cold',
    'BeehiveTile',
    {
      label: 'Hive 3',
      icon: 'mdiBeehiveOutline',
      weightEntityId: 'sensor.beehive_weight',
      tempEntityId: 'sensor.outdoor_temperature',
      humidityEntityId: 'sensor.outdoor_humidity',
    },
  ],
  [
    'laundry',
    'LaundryTile',
    {
      label: 'Laundry',
      icon: 'mdiWashingMachine',
      washerEntityId: 'sensor.washing_machine',
      dryerEntityId: 'sensor.dryer',
    },
  ],
  // Both running, with more about the first one than most panes have room for.
  [
    'laundry-both',
    'LaundryTile',
    {
      label: 'Laundry',
      icon: 'mdiWashingMachine',
      washerEntityId: 'sensor.washing_machine',
      dryerEntityId: 'sensor.dishwasher',
      washerExtras: [
        { label: 'Door', entityId: 'binary_sensor.back_door' },
        { label: 'Power', entityId: 'sensor.power_consumption' },
      ],
    },
  ],
  // Only a washer, and a dryer that is not there.
  [
    'laundry-one',
    'LaundryTile',
    {
      label: 'Washer',
      icon: 'mdiWashingMachine',
      washerEntityId: 'sensor.washing_machine',
      dryerEntityId: '',
    },
  ],
  [
    'laundry-half',
    'LaundryTile',
    { label: 'Laundry', washerEntityId: 'sensor.dryer', dryerEntityId: 'sensor.no_such_dryer' },
  ],
  // One of each kind of machine: a program with an end, heat on its way to a
  // target, on without a word more, two temperatures, and nothing going on.
  ['dish', 'ApplianceTile', { entityId: 'sensor.dishwasher', icon: 'mdiDishwasher' }],
  ['oven', 'ApplianceTile', { entityId: 'sensor.oven', icon: 'mdiStove' }],
  ['stove', 'ApplianceTile', { entityId: 'sensor.stovetop', icon: 'mdiFire' }],
  ['fridge', 'ApplianceTile', { entityId: 'sensor.refrigerator', icon: 'mdiFridge' }],
  ['microwave', 'ApplianceTile', { entityId: 'sensor.microwave', icon: 'mdiMicrowave' }],
  [
    'dish-gone',
    'ApplianceTile',
    { entityId: 'sensor.no_such_dishwasher', label: 'Dishwasher', icon: 'mdiDishwasher' },
  ],
];
