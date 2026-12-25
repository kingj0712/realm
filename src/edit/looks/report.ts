// What the looks make of a house, as text for a person to read: every device and every
// entity with its first look, the others, and what is in the places of the first.
// For looks.report.test.ts, which keeps it in fixtures/ so that a change of the table shows
// what it changes for whom.
import type { Device, House, Thing } from '../../house';
import { looksFor } from './fill';
import type { Offer } from './types';

const partsOf = ({ parts, props, look }: Offer): string => {
  const rows = look.members && (props[look.members.prop] as Array<{ label?: string }>);
  return [
    rows && `[${rows.map((row) => row.label ?? String(row)).join(', ')}]`,
    ...parts.map(({ slot, thing }) => `${slot.role}: ${thing.short}`),
  ]
    .filter(Boolean)
    .join(', ');
};

function line(subject: Thing | Device, house: House): string {
  const [first, ...others] = looksFor(subject, house);
  if (!first) return 'NOTHING';
  const parts = partsOf(first);
  const about =
    first.main &&
    first.main.id !== ('things' in subject ? subject.things.find((t) => t.itself)?.id : subject.id)
      ? ` of ${first.main.short}`
      : '';
  return (
    `${first.look.name} ${first.size}${about}${parts ? ` (${parts})` : ''}` +
    (others.length > 0 ? ` | ${others.map((o) => o.look.name).join(', ')}` : '')
  );
}

const about = (thing: Thing): string =>
  [thing.deviceClass, thing.unit, thing.category].filter(Boolean).join(' ');

// Devices of one kind once, with how many there are: nobody reads forty add-ons.
export function reportOf(house: House): string {
  const out: string[] = [];
  const kinds = new Map<string, { devices: Device[]; text: string }>();
  for (const device of house.devices) {
    const things = device.things.map((thing) => {
      const what =
        `${thing.domain} "${thing.short === device.name ? '' : thing.short}" ${about(thing)}`.trim();
      return `    ${what.padEnd(62)} ${line(thing, house)}`;
    });
    const kind = `${device.things[0].platform} ${device.things[0].platform === 'demo' ? device.id : ''} ${device.model ?? ''} ${device.things
      .map((t) => `${t.domain}${t.key ?? ''}${t.deviceClass ?? ''}${t.colorModes ?? ''}`)
      .join()}`;
    const known = kinds.get(kind);
    if (known) known.devices.push(device);
    else kinds.set(kind, { devices: [device], text: `  => ${line(device, house)}\n${things.join('\n')}` });
  }
  for (const { devices, text } of kinds.values()) {
    const more = devices.length > 1 ? ` and ${devices.length - 1} like it` : '';
    out.push(`${devices[0].name}${more} (${devices[0].things[0].platform ?? 'no platform'})\n${text}`);
  }
  const loose = [
    ...house.kinds,
    ...house.areas.map(({ name, things }) => ({ name, things: things.filter((t) => !t.deviceId) })),
  ];
  for (const { name, things } of loose) {
    const lines = new Map<string, { names: string[]; what: string }>();
    for (const thing of things) {
      const what = `${thing.domain} ${about(thing)}`.trim();
      const key = `${what.padEnd(40)} ${line(thing, house)}`;
      const known = lines.get(key);
      if (known) known.names.push(thing.name);
      else lines.set(key, { names: [thing.name], what });
    }
    if (lines.size === 0) continue;
    out.push(
      `Without a device: ${name}\n${[...lines]
        .map(([key, { names }]) => {
          const more = names.length > 2 ? ` and ${names.length - 2} more` : '';
          return `    ${`${names.slice(0, 2).join(', ')}${more}`.padEnd(50)} ${key}`;
        })
        .join('\n')}`,
    );
  }
  return `${out.join('\n\n')}\n`;
}
