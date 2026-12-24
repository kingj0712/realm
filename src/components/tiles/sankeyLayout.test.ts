import { describe, expect, it } from 'vitest';
import { layoutSankey, UNMETERED_LABEL, type SankeyLayout } from './sankeyLayout';

const BOX = { top: 10, height: 140, gap: 2 };

// Sum of the band thicknesses touching one node, from either side.
function bandsAt(layout: SankeyLayout, side: 'source' | 'consumer', index: number): number {
  return layout.ribbons.filter((r) => r[side] === index).reduce((a, r) => a + r.h, 0);
}

describe('layoutSankey', () => {
  it('sizes each band as src_i * con_j / total', () => {
    const layout = layoutSankey(
      [
        { label: 'Grid', value: 2 },
        { label: 'Solar', value: 6 },
      ],
      [
        { label: 'Home', value: 5 },
        { label: 'EV', value: 3 },
      ],
      BOX,
    );
    expect(layout.total).toBe(8);
    const band = (s: number, c: number) => layout.ribbons.find((r) => r.source === s && r.consumer === c);
    expect(band(0, 0)?.value).toBeCloseTo((2 * 5) / 8);
    expect(band(0, 1)?.value).toBeCloseTo((2 * 3) / 8);
    expect(band(1, 0)?.value).toBeCloseTo((6 * 5) / 8);
    expect(band(1, 1)?.value).toBeCloseTo((6 * 3) / 8);
    // Thickness is the value on the shared scale. There is one h per band, so
    // the two ends cannot disagree.
    for (const r of layout.ribbons) expect(r.h).toBeCloseTo(r.value * layout.scale);
  });

  it('fills every node exactly with its bands when the sides balance', () => {
    const layout = layoutSankey(
      [
        { label: 'Grid', value: 2 },
        { label: 'Solar', value: 6 },
      ],
      [
        { label: 'Home', value: 5 },
        { label: 'EV', value: 3 },
      ],
      BOX,
    );
    layout.sources.forEach((s, i) => expect(bandsAt(layout, 'source', i)).toBeCloseTo(s.h));
    layout.consumers.forEach((c, j) => expect(bandsAt(layout, 'consumer', j)).toBeCloseTo(c.h));
  });

  it('draws both columns on one scale, so a smaller side is shorter', () => {
    // The demo case: 5.0 kW of sources against 6.9 kW of consumers used to be
    // drawn the same height.
    const layout = layoutSankey(
      [
        { label: 'Grid', value: 1.8 },
        { label: 'Solar', value: 3.2 },
      ],
      [
        { label: 'Home', value: 4.5 },
        { label: 'Circuits', value: 2.4 },
      ],
      BOX,
    );
    const metered = (nodes: SankeyLayout['sources']) =>
      nodes.filter((n) => !n.unmetered).reduce((a, n) => a + n.h, 0);
    expect(metered(layout.sources) / metered(layout.consumers)).toBeCloseTo(5.0 / 6.9);
    // Same value, same height, whichever column it is in.
    expect(layout.sources[0].h / layout.sources[0].value).toBeCloseTo(layout.scale);
    expect(layout.consumers[0].h / layout.consumers[0].value).toBeCloseTo(layout.scale);
  });

  it('adds an Unmetered source when consumers exceed sources', () => {
    const layout = layoutSankey(
      [
        { label: 'Grid', value: 1.8 },
        { label: 'Solar', value: 3.2 },
      ],
      [
        { label: 'Home', value: 4.5 },
        { label: 'Circuits', value: 2.4 },
      ],
      BOX,
    );
    expect(layout.consumers).toHaveLength(2);
    expect(layout.sources).toHaveLength(3);
    const extra = layout.sources[2];
    expect(extra.label).toBe(UNMETERED_LABEL);
    expect(extra.unmetered).toBe(true);
    expect(extra.value).toBeCloseTo(6.9 - 5.0);
    expect(layout.total).toBeCloseTo(6.9);
    // With the remainder as a node, every node is filled again.
    layout.sources.forEach((s, i) => expect(bandsAt(layout, 'source', i)).toBeCloseTo(s.h));
    layout.consumers.forEach((c, j) => expect(bandsAt(layout, 'consumer', j)).toBeCloseTo(c.h));
  });

  it('adds an Unmetered consumer when sources exceed consumers', () => {
    const layout = layoutSankey(
      [{ label: 'Solar', value: 10 }],
      [
        { label: 'Home', value: 4 },
        { label: 'EV', value: 3 },
      ],
      BOX,
    );
    expect(layout.sources).toHaveLength(1);
    expect(layout.consumers).toHaveLength(3);
    expect(layout.consumers[2]).toMatchObject({ label: UNMETERED_LABEL, unmetered: true, value: 3 });
    expect(bandsAt(layout, 'source', 0)).toBeCloseTo(layout.sources[0].h);
  });

  it('skips the Unmetered node when the remainder is meter noise', () => {
    const layout = layoutSankey([{ label: 'Grid', value: 10 }], [{ label: 'Home', value: 9.95 }], BOX);
    expect(layout.sources).toHaveLength(1);
    expect(layout.consumers).toHaveLength(1);
    expect(layout.total).toBe(10);
    // The band still has one thickness and fits inside both nodes.
    expect(layout.ribbons).toHaveLength(1);
    expect(layout.ribbons[0].h).toBeLessThanOrEqual(layout.sources[0].h + 1e-9);
    expect(layout.ribbons[0].h).toBeLessThanOrEqual(layout.consumers[0].h + 1e-9);
  });

  it('stacks bands inside a node without gaps or overlap', () => {
    const layout = layoutSankey(
      [
        { label: 'A', value: 3 },
        { label: 'B', value: 5 },
      ],
      [
        { label: 'X', value: 2 },
        { label: 'Y', value: 2 },
        { label: 'Z', value: 4 },
      ],
      BOX,
    );
    layout.sources.forEach((s, i) => {
      let cursor = s.y;
      for (const r of layout.ribbons.filter((b) => b.source === i)) {
        expect(r.sourceY).toBeCloseTo(cursor);
        cursor += r.h;
      }
      expect(cursor).toBeCloseTo(s.y + s.h);
    });
    layout.consumers.forEach((c, j) => {
      let cursor = c.y;
      for (const r of layout.ribbons.filter((b) => b.consumer === j)) {
        expect(r.consumerY).toBeCloseTo(cursor);
        cursor += r.h;
      }
      expect(cursor).toBeCloseTo(c.y + c.h);
    });
  });

  it('keeps the taller column inside the box, gaps included', () => {
    const layout = layoutSankey(
      [{ label: 'Grid', value: 8 }],
      [
        { label: 'A', value: 2 },
        { label: 'B', value: 2 },
        { label: 'C', value: 2 },
        { label: 'D', value: 2 },
      ],
      BOX,
    );
    const last = layout.consumers[layout.consumers.length - 1];
    expect(last.y + last.h).toBeCloseTo(BOX.top + BOX.height);
    expect(layout.sources[0].y).toBe(BOX.top);
    // The single source is the same total, so it is shorter by the gaps only.
    expect(layout.sources[0].h).toBeCloseTo(BOX.height - 3 * BOX.gap);
  });

  it('treats negative, missing and non-numeric readings as zero flow', () => {
    const layout = layoutSankey(
      [
        { label: 'Grid', value: 4 },
        { label: 'Battery', value: -0.5 },
        { label: 'Broken', value: Number.NaN },
      ],
      [{ label: 'Home', value: 4 }],
      BOX,
    );
    expect(layout.sources[1]).toMatchObject({ value: 0, h: 0 });
    expect(layout.sources[2]).toMatchObject({ value: 0, h: 0 });
    expect(layout.ribbons).toHaveLength(1);
    for (const n of [...layout.sources, ...layout.consumers]) {
      expect(Number.isFinite(n.y)).toBe(true);
      expect(Number.isFinite(n.h)).toBe(true);
    }
  });

  it('returns flat nodes and no bands when nothing is flowing', () => {
    const layout = layoutSankey([{ label: 'Grid', value: 0 }], [{ label: 'Home', value: 0 }], BOX);
    expect(layout.total).toBe(0);
    expect(layout.scale).toBe(0);
    expect(layout.ribbons).toEqual([]);
    expect(layout.sources[0]).toMatchObject({ y: BOX.top, h: 0, unmetered: false });
  });

  it('handles an empty side without dividing by zero', () => {
    const layout = layoutSankey([], [{ label: 'Home', value: 3 }], BOX);
    // Every watt is unaccounted for, so the whole source column is Unmetered.
    expect(layout.sources).toHaveLength(1);
    expect(layout.sources[0]).toMatchObject({ label: UNMETERED_LABEL, value: 3, unmetered: true });
    expect(layout.ribbons).toHaveLength(1);
    expect(layout.ribbons[0].h).toBeCloseTo(BOX.height);
  });
});
