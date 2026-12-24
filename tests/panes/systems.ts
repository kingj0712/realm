import type { PaneCase } from './cases';

// Network gear, servers, storage and equipment.
// Each entry is rendered at every size in panes.spec.ts. Add the variants that
// look different: on and off, a long name, nothing to show.
const ha = {
  cpuEntityId: 'sensor.ha_cpu',
  memoryEntityId: 'sensor.ha_memory',
  diskEntityId: 'sensor.ha_disk',
};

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
];
