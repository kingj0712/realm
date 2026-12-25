import { describe, expect, it } from 'vitest';
import { sampleHouse, type Thing } from '../../house';
import { bigHouse, smallHouse } from '../../house/fixtures';
import { choiceRows, foundRows, isAboutSections, keepFor, openAtFirst, treeRows, type Row } from './tree';

const house = sampleHouse();
const none: ReadonlySet<string> = new Set();
const says = (row: Row): string => {
  const at = '  '.repeat(row.level - 1);
  switch (row.kind) {
    case 'head':
      return `# ${row.text}`;
    case 'area':
      return `${at}${row.area.name} (${row.count})`;
    case 'group':
      return `${at}${row.name} (${row.count})`;
    case 'device':
      return `${at}${row.device.name}`;
    case 'thing':
      return `${at}${row.name}`;
    case 'more':
      return `${at}${row.count} more`;
    case 'empty':
      return row.text;
    case 'new':
      return `+ ${row.name}`;
  }
};
const drawn = (rows: readonly Row[]) => rows.map(says);

describe('the tree', () => {
  it('starts with the floors and their rooms, all closed', () => {
    const rows = treeRows(house, openAtFirst(house));
    expect(drawn(rows).slice(0, 3)).toEqual([
      '# Ground floor',
      expect.stringMatching(/^Hallway \(\d+\)$/),
      expect.stringMatching(/^Living room \(\d+\)$/),
    ]);
    expect(rows.every((row) => row.level === 1)).toBe(true);
    expect(drawn(rows)).toContain('# Not in a room');
    expect(new Set(rows.map((row) => row.key)).size).toBe(rows.length);
  });

  it('opens a room, and a device in it', () => {
    const basement = house.areas.find((area) => area.name === 'Basement')!;
    const sump = basement.devices.find((device) => device.name === 'Sump pump')!;
    const open = new Set([basement.id, `${basement.id}/${sump.id}`]);
    const rows = drawn(treeRows(house, open));
    const at = rows.indexOf('  Sump pump');
    expect(rows.slice(at, at + 3)).toEqual(['  Sump pump', '    High water', '    Pit level']);
  });

  it('keeps settings and diagnostics behind one more press', () => {
    const area = house.areas.find((a) => a.name === 'Server closet')!;
    const nas = area.devices.find((device) => device.name === 'NAS')!;
    const key = `${area.id}/${nas.id}`;
    const closed = drawn(treeRows(house, new Set([area.id, key])));
    expect(closed).toContain('    1 more');
    expect(closed).not.toContain('    Last boot');
    expect(drawn(treeRows(house, new Set([area.id, key, `${key}/more`])))).toContain('    Last boot');
  });

  it('has the devices of a house without rooms open', () => {
    const bare = { ...house, floors: [], areas: [], unplaced: house.devices };
    const rows = treeRows(bare, openAtFirst(bare));
    expect(rows[0]).toMatchObject({ kind: 'group', name: 'Devices', isOpen: true });
    expect(rows.length).toBeGreaterThan(house.devices.length / 2);
    expect(rows.some((row) => row.kind === 'head')).toBe(false);
  });

  it('opens the only room there is', () => {
    const one = { ...house, areas: house.areas.slice(0, 1) };
    expect([...openAtFirst(one)]).toEqual([house.areas[0].id]);
  });

  it('leaves out rooms with nothing of what is asked for', () => {
    const all = treeRows(house, none).filter((row) => row.kind === 'area').length;
    const controls = treeRows(house, none, keepFor('controls', none)).filter((row) => row.kind === 'area');
    expect(controls.length).toBeLessThan(all);
    const every = new Set(house.things.keys());
    expect(treeRows(house, none, keepFor('new', every))).toEqual([]);
  });

  it('shows what is not on the dashboard yet, thing by thing', () => {
    const used = new Set(['binary_sensor.sump_high_water']);
    const area = house.areas.find((a) => a.name === 'Basement')!;
    const rows = drawn(treeRows(house, new Set([area.id]), keepFor('new', used)));
    expect(rows).toContain('  Sump Pit Level');
    expect(rows).not.toContain('  Sump pump');
    used.add('sensor.sump_pit_level');
    expect(drawn(treeRows(house, new Set([area.id]), keepFor('new', used)))).not.toContain(
      '  Sump Pit Level',
    );
  });
});

describe('a search', () => {
  it('says where what it found stands', () => {
    const rows = foundRows(house, 'bed light');
    const thing = rows.find((row) => row.kind === 'device' || row.kind === 'thing');
    expect(thing).toMatchObject({ where: expect.stringMatching(/bedroom/i) });
  });

  it('names a lamp once and not again as its light', () => {
    const names = foundRows(house, 'light').flatMap((row) =>
      row.kind === 'device' ? row.device.name : row.kind === 'thing' ? row.thing.name : [],
    );
    expect(new Set(names).size).toBe(names.length);
  });

  it('lists two lamps of a kind under one title, whichever name was found', () => {
    const dim = { supported_color_modes: ['brightness'] };
    const lamps = smallHouse({
      Bedroom: {
        'Ceiling light': [
          ['light | | on', dim],
          'sensor | Signal | -60 | signal_strength dBm m | diagnostic',
        ],
        'Bedside lamp': [['light | | on', dim]],
      },
    });
    // The second one is only found by what it is.
    expect(drawn(foundRows(lamps, 'light')).slice(0, 3)).toEqual([
      '# Devices',
      'Ceiling light',
      'Bedside lamp',
    ]);
  });

  it('knows what a room has, for how much of it is on the page', () => {
    const row = treeRows(house, none).find((one) => one.kind === 'area' && one.area.name === 'Basement');
    expect(row).toMatchObject({ kind: 'area' });
    if (row?.kind !== 'area') return;
    expect(row.has).toHaveLength(row.count);
    const pump = row.has.find((things) => things.some((t) => t.id === 'sensor.sump_pit_level'))!;
    expect(pump.map((t) => t.id)).toContain('binary_sensor.sump_high_water');
  });

  it('has a key of its own for every row, also when a room and a device have one name', () => {
    for (const letter of 'abcdefghijklmnopqrstuvwxyz') {
      const keys = foundRows(house, letter).map((row) => row.key);
      expect(new Set(keys).size, letter).toBe(keys.length);
    }
  });

  it('says so when there is nothing', () => {
    expect(drawn(foundRows(house, ' submarine '))).toEqual(['Nothing found for "submarine"']);
    // Nor of a room with nothing in it.
    const areas = [...house.areas, { id: 'sauna', name: 'Sauna', devices: [], things: [] }];
    expect(drawn(foundRows({ ...house, areas }, 'sauna'))).toEqual(['Nothing found for "sauna"']);
  });
});

it('knows somebody who looks for a title by any of its names', () => {
  expect(['new', 'section', 'sec', 'header', 'Heading', 'title'].map(isAboutSections)).not.toContain(false);
  expect(['', 'se', 'heating', 'den', 'ade'].map(isAboutSections)).not.toContain(true);
});

describe('a list to choose from', () => {
  const fits = (thing: Thing) => thing.deviceClass === 'temperature';
  const first = [...house.things.values()].find(fits)!;

  it('has the best ones first and every other one that fits once, by room', () => {
    const rows = choiceRows(house, { best: [{ thing: first, from: 'On this device' }], fits }, '');
    expect(drawn(rows).slice(0, 2)).toEqual(['# On this device', first.name]);
    const ids = rows.flatMap((row) => (row.kind === 'thing' ? row.thing.id : []));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe([...house.things.values()].filter(fits).length);
  });

  it('only finds what fits', () => {
    const rows = choiceRows(house, { fits }, 'basement');
    for (const row of rows) if (row.kind === 'thing') expect(fits(row.thing)).toBe(true);
  });

  it('also finds what stands on the same device', () => {
    const pit = house.things.get('sensor.sump_pit_level')!;
    const alarms = (thing: Thing) => thing.deviceClass === 'moisture';
    const isNear = (thing: Thing) => thing.deviceId === pit.deviceId;
    expect(drawn(choiceRows(house, { fits: alarms }, 'pit'))).toEqual(['Nothing found for "pit"']);
    expect(drawn(choiceRows(house, { fits: alarms, isNear }, 'pit'))).toEqual([pit.name]);
  });
});

it('is quick in a large house', () => {
  const big = bigHouse();
  const open = new Set(big.areas.map((area) => area.id));
  treeRows(big, open);
  foundRows(big, 'light');
  const times = Array.from({ length: 9 }, () => {
    const start = performance.now();
    treeRows(big, open);
    foundRows(big, 'be');
    return performance.now() - start;
  }).sort((a, b) => a - b);
  // Together under a frame. The middle one, because other tests run beside this one.
  expect(times[4]).toBeLessThan(40);
});
