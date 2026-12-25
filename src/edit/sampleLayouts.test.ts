import { describe, expect, it } from 'vitest';
import { collides } from '../layout/grid';
import { createMockStore } from '../hass/MockHass';
import { findEntityIds } from './entityRemap';
import {
  SAMPLE_LAYOUTS,
  homesteadOpsLayout,
  showcaseLayout,
  smartHomeStarterLayout,
  welcomeLayout,
} from './sampleLayouts';
import { TILE_BY_TYPE, TILE_REGISTRY } from './tileRegistry';
import { SIZE, type LayoutItem } from './types';

// Guards the layout grammar the curated templates are written in
// (docs/design/pane-evaluation.md, rules R16 to R22 and section 5.2).
// If one of these fails after editing a template, the template is wrong, not
// the test: fix the band (usually a column whose stack is too short or a band
// whose widths do not add up to 12).

const COLS = 12;
// One cell is 3 columns by 4 rows. Written out as numbers on purpose, so a
// change to CELL_H in types.ts shows up here as a decision, not silently.
const WIDTHS = [3, 6, 12];
const HEIGHTS = [2, 4, 8, 12];
const HEADER = { w: 12, h: 2 };

const GRAMMAR_TEMPLATES: Array<[name: string, build: () => LayoutItem[]]> = [
  ['Smart Home Starter', smartHomeStarterLayout],
  ['Homestead Ops', homesteadOpsLayout],
  ['Showcase', showcaseLayout],
];

const isHeader = (item: LayoutItem) => item.type === 'HeaderTile';
const where = (item: LayoutItem) => `${item.type} at x${item.x} y${item.y} (${item.w}x${item.h})`;
const bottomOf = (items: LayoutItem[]) => Math.max(...items.map((i) => i.y + i.h));

// How many panes cover each cell: rows[y][x]. 1 everywhere means the page is
// fully tiled, 0 is a hole, 2 or more is an overlap.
function coverage(items: LayoutItem[]): number[][] {
  const rows = Array.from({ length: bottomOf(items) }, () => new Array<number>(COLS).fill(0));
  for (const item of items) {
    for (let y = item.y; y < item.y + item.h; y++) {
      for (let x = item.x; x < item.x + item.w; x++) rows[y][x] += 1;
    }
  }
  return rows;
}

// Bands per section, as [startRow, height] lists keyed by the header text. A
// band boundary is a row that no pane of the section crosses: every pane
// either ends at it or starts at it. Used for the "1 to 3 bands" rule (R17).
function bandsBySection(items: LayoutItem[]): Array<{ title: string; bands: Array<[y: number, h: number]> }> {
  const headers = items.filter(isHeader).sort((a, b) => a.y - b.y);
  return headers.map((header, i) => {
    const top = header.y + header.h;
    const bottom = i + 1 < headers.length ? headers[i + 1].y : bottomOf(items);
    const panes = items.filter((p) => !isHeader(p) && p.y >= top && p.y < bottom);
    const cuts = [top];
    for (let y = top + 1; y <= bottom; y++) {
      if (!panes.some((p) => p.y < y && p.y + p.h > y)) cuts.push(y);
    }
    const bands = cuts.slice(1).map((y, k): [number, number] => [cuts[k], y - cuts[k]]);
    return { title: String(header.props.text), bands };
  });
}

// R19: a 6-wide pane goes at x0. Anywhere else (x3 in the middle of a band, x6
// on the right) it is only allowed as the right half of a matched pair, which
// means a 6-wide twin at x0 on the same rows. A twin at x0 rules out x3 by
// itself: the two would overlap, and the overlap test fails. Returns the
// 6-wide panes that break this.
function unmatchedHalves(items: LayoutItem[]): LayoutItem[] {
  const panes = items.filter((i) => !isHeader(i));
  return panes
    .filter((p) => p.w === 6 && p.x !== 0)
    .filter((p) => !panes.some((q) => q.w === 6 && q.x === 0 && q.y === p.y && q.h === p.h));
}

function overlaps(items: LayoutItem[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (collides(items[i], items[j])) out.push(`${where(items[i])} <> ${where(items[j])}`);
    }
  }
  return out;
}

describe('size classes', () => {
  it('uses a 3 column by 4 row cell with heights 4, 8 and 12', () => {
    expect(SIZE.S).toEqual({ w: 3, h: 4 });
    expect(SIZE.M).toEqual({ w: 3, h: 8 });
    expect(SIZE.L).toEqual({ w: 6, h: 8 });
    expect(SIZE.XL).toEqual({ w: 6, h: 12 });
    expect(SIZE.HEADER).toEqual(HEADER);
  });

  it('stacks exactly: S + S = M and S + M = XL', () => {
    expect(SIZE.S.h + SIZE.S.h).toBe(SIZE.M.h);
    expect(SIZE.S.h + SIZE.M.h).toBe(SIZE.XL.h);
  });
});

describe.each(GRAMMAR_TEMPLATES)('%s template', (_name, build) => {
  const items = build();
  const headers = items.filter(isHeader);
  const panes = items.filter((i) => !isHeader(i));

  it('only uses registered tile types and unique ids', () => {
    expect(items.filter((i) => !TILE_BY_TYPE[i.type]).map(where)).toEqual([]);
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
  });

  it('has no overlapping panes', () => {
    expect(overlaps(items)).toEqual([]);
  });

  it('keeps every pane inside the 12 columns', () => {
    expect(items.filter((i) => i.x < 0 || i.y < 0 || i.x + i.w > COLS).map(where)).toEqual([]);
  });

  it('uses widths 3, 6 and 12 only', () => {
    expect(items.filter((i) => !WIDTHS.includes(i.w)).map(where)).toEqual([]);
  });

  it('uses heights 2, 4, 8 and 12 only', () => {
    expect(items.filter((i) => !HEIGHTS.includes(i.h)).map(where)).toEqual([]);
  });

  it('makes every section header 12x2, and nothing else 2 rows tall', () => {
    expect(headers.filter((h) => h.x !== 0 || h.w !== HEADER.w || h.h !== HEADER.h).map(where)).toEqual([]);
    expect(panes.filter((p) => p.h === HEADER.h).map(where)).toEqual([]);
  });

  it('covers every band completely (no holes)', () => {
    const holes: string[] = [];
    coverage(items).forEach((row, y) => {
      row.forEach((count, x) => {
        if (count !== 1) holes.push(`row ${y} col ${x}: covered ${count} times`);
      });
    });
    expect(holes).toEqual([]);
  });

  it('lines column edges up at 3, 6 and 9', () => {
    expect(items.filter((i) => i.x % 3 !== 0).map(where)).toEqual([]);
  });

  it('puts a half-width pane at the left edge or in a matched pair', () => {
    expect(unmatchedHalves(items).map(where)).toEqual([]);
  });

  it('gives every section 1 to 3 bands of 4, 8 or 12 rows', () => {
    // R17. Four bands under one header means the section should be split.
    const wrong = bandsBySection(items)
      .filter(
        ({ bands }) => bands.length < 1 || bands.length > 3 || bands.some(([, h]) => ![4, 8, 12].includes(h)),
      )
      .map(
        ({ title, bands }) => `${title}: bands ${bands.map(([y, h]) => `y${y} h${h}`).join(', ') || 'none'}`,
      );
    expect(wrong).toEqual([]);
  });

  it('opens with a header, has at most 7 sections and no empty section', () => {
    expect(headers.length).toBeGreaterThan(0);
    expect(headers.length).toBeLessThanOrEqual(7);
    expect(Math.min(...headers.map((h) => h.y))).toBe(0);
    // Every header has a pane starting directly under it.
    const empty = headers.filter((h) => !panes.some((p) => p.y === h.y + h.h));
    expect(empty.map(where)).toEqual([]);
  });

  it('keeps section headers neutral', () => {
    expect(headers.filter((h) => h.props.accent !== 'default').map(where)).toEqual([]);
  });
});

describe('grammar checks catch what they are for', () => {
  // The half-width and band rules are easy to get subtly wrong, so prove each
  // helper flags the layout it exists to reject. Sizes only; ids and props do
  // not matter.
  const at = (x: number, y: number, w: number, h: number): LayoutItem => ({
    id: `p${x}-${y}`,
    type: w === 12 && h === 2 ? 'HeaderTile' : 'ValueTile',
    x,
    y,
    w,
    h,
    props: { text: 'SECTION' },
  });

  it('rejects a half-width pane in the middle or on the right of a band', () => {
    const header = at(0, 0, 12, 2);
    // M | L | M and M | M | L: both wrong.
    expect(unmatchedHalves([header, at(0, 2, 3, 8), at(3, 2, 6, 8), at(9, 2, 3, 8)]).map((p) => p.x)).toEqual(
      [3],
    );
    expect(unmatchedHalves([header, at(0, 2, 3, 8), at(3, 2, 3, 8), at(6, 2, 6, 8)]).map((p) => p.x)).toEqual(
      [6],
    );
    // L | M | M and a matched L | L pair: both fine. A pair of unequal
    // heights (L beside XL) is not a matched pair.
    expect(unmatchedHalves([header, at(0, 2, 6, 8), at(6, 2, 3, 8), at(9, 2, 3, 8)])).toEqual([]);
    expect(unmatchedHalves([header, at(0, 2, 6, 8), at(6, 2, 6, 8)])).toEqual([]);
    expect(unmatchedHalves([header, at(0, 2, 6, 8), at(6, 2, 6, 12)]).map((p) => p.x)).toEqual([6]);
  });

  it('counts bands between headers', () => {
    // One header, then an h8 band (with an S + S stack) and an h4 band.
    const items = [
      at(0, 0, 12, 2),
      at(0, 2, 3, 4),
      at(0, 6, 3, 4),
      at(3, 2, 3, 8),
      at(6, 2, 6, 8),
      at(0, 10, 12, 4),
    ];
    expect(bandsBySection(items)).toEqual([
      {
        title: 'SECTION',
        bands: [
          [2, 8],
          [10, 4],
        ],
      },
    ]);
  });

  it('sees four bands as four', () => {
    const items = [at(0, 0, 12, 2), at(0, 2, 12, 4), at(0, 6, 12, 4), at(0, 10, 12, 4), at(0, 14, 12, 4)];
    expect(bandsBySection(items)[0].bands).toHaveLength(4);
  });
});

describe('Showcase template', () => {
  // Totals of the C1 band table: 7 headers x 2 rows + 92 rows of bands.
  it('matches the band table totals', () => {
    const items = showcaseLayout();
    expect(items.filter(isHeader).map((h) => h.props.text)).toEqual([
      'House status',
      'Environment',
      'Household',
      'Comfort',
      'Energy',
      'Homestead',
      'Systems',
    ]);
    expect(items.filter((i) => !isHeader(i))).toHaveLength(43);
    expect(bottomOf(items)).toBe(106);
  });

  // The band table of docs/design/pane-evaluation.md 8.1 (C1), written out as
  // grid coordinates by hand: "Type x,y wxh". This is the one place the
  // Showcase positions are spelled out, so a slip in the band builder or an
  // accidental reorder shows up as a readable diff.
  it('places every pane where the band table puts it', () => {
    const placed = showcaseLayout()
      .filter((i) => !isHeader(i))
      .map((i) => `${i.type.replace(/Tile$/, '')} ${i.x},${i.y} ${i.w}x${i.h}`);
    expect(placed).toEqual([
      // House status, h8 (header at y0)
      'Alarm 0,2 3x4',
      'Alarm 0,6 3x4',
      'StatusList 3,2 3x8',
      'Camera 6,2 3x8',
      'Camera 9,2 3x8',
      // House status, h8
      'Alarm 0,10 3x4',
      'Button 0,14 3x4',
      'PresenceList 3,10 3x8',
      'NotificationFeed 6,10 3x8',
      'Clock 9,10 3x4',
      'SceneButton 9,14 3x4',
      // Environment, h8 (header at y18)
      'Weather 0,20 6x8',
      'SunMoon 6,20 3x8',
      'WindCompass 9,20 3x8',
      // Household, h8 (header at y28)
      'Calendar 0,30 3x8',
      'TodoList 3,30 3x8',
      'Vehicle 6,30 3x8',
      'Mailbox 9,30 3x4',
      'TrashSchedule 9,34 3x4',
      // Household, h8
      'Laundry 0,38 3x8',
      'Appliance 3,38 3x8',
      'MediaPlayer 6,38 3x8',
      'Vacuum 9,38 3x8',
      // Comfort, h8 (header at y46)
      'HVACSchedule 0,48 6x8',
      'ClimateThermostat 6,48 3x8',
      'AirPurifier 9,48 3x8',
      // Comfort, h8
      'AreaList 0,56 6x8',
      'LightFan 6,56 3x8',
      'Blinds 9,56 3x8',
      // Energy, h12 (header at y64)
      'EnergyFlow 0,66 6x12',
      'Sankey 6,66 6x12',
      // Energy, h8
      'Tank 0,78 3x8',
      'Tank 3,78 3x8',
      'Gauge 6,78 3x8',
      'Donut 9,78 3x8',
      // Homestead, h8 (header at y86)
      'WeeklyDigest 0,88 6x8',
      'Irrigation 6,88 3x8',
      'Beehive 9,88 3x4',
      'Generator 9,92 3x4',
      // Systems, h8 (header at y96)
      'Network 0,98 3x8',
      'SpeedTest 3,98 3x8',
      'NAS 6,98 3x8',
      'Homelab 9,98 3x8',
    ]);
  });

  it('labels each demo camera frame with its own camera', () => {
    const cameras = showcaseLayout().filter((i) => i.type === 'CameraTile');
    expect(cameras.map((c) => [c.props.entityId, c.props.placeholderLabel])).toEqual([
      ['camera.front_porch', 'Front porch'],
      ['camera.backyard', 'Backyard'],
    ]);
  });
});

describe('Welcome layout', () => {
  // Not in the grammar yet: it uses HeaderTiles as 4-wide cards. Only the
  // basics are checked until it is rebuilt.
  it('stays in bounds with no overlaps', () => {
    const items = welcomeLayout();
    expect(overlaps(items)).toEqual([]);
    expect(items.filter((i) => i.x < 0 || i.x + i.w > COLS).map(where)).toEqual([]);
    expect(items.filter((i) => !TILE_BY_TYPE[i.type]).map(where)).toEqual([]);
  });
});

describe('demo entities', () => {
  // A typo in an entity id passes every geometry test and only shows up in the
  // browser as an UNMAPPED pane. Every id a template or a registry default
  // points at has to exist in the demo store (src/hass/MockHass.ts).
  const known = createMockStore().getAllEntities();
  const missing = (props: Record<string, unknown>) =>
    [...new Set(findEntityIds(props))].filter((id) => !known[id]);

  it.each(SAMPLE_LAYOUTS.map((sample) => [sample.name, sample.build] as const))(
    '%s only points at entities the demo store has',
    (_name, build) => {
      const unknown = build().flatMap((item) => missing(item.props).map((id) => `${item.type}: ${id}`));
      expect(unknown).toEqual([]);
    },
  );

  it('registry defaults only point at entities the demo store has', () => {
    const unknown = TILE_REGISTRY.flatMap((tile) =>
      missing(tile.defaultProps).map((id) => `${tile.type}: ${id}`),
    );
    expect(unknown).toEqual([]);
  });
});

describe('SAMPLE_LAYOUTS', () => {
  it('builds fresh ids on every call so a template can be loaded twice', () => {
    for (const sample of SAMPLE_LAYOUTS) {
      const first = new Set(sample.build().map((i) => i.id));
      expect(sample.build().some((i) => first.has(i.id))).toBe(false);
    }
  });

  it('gives every pane its own props object', () => {
    // A pane that shared nested defaults with the registry would let an edit
    // to one pane leak into every later pane of that type.
    for (const sample of SAMPLE_LAYOUTS) {
      for (const item of sample.build()) {
        const defaults = TILE_BY_TYPE[item.type].defaultProps;
        for (const [key, value] of Object.entries(item.props)) {
          if (value !== null && typeof value === 'object') expect(value).not.toBe(defaults[key]);
        }
      }
    }
  });
});
