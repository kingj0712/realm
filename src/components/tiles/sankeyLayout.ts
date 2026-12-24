// Pure geometry for SankeyTile: node boxes and ribbon bands, no React, no DOM.
//
// Notes to self, the three rules this file exists to keep:
// 1. One shared scale. Both columns use the same units-per-pixel, so 5.0 kW of
//    sources is drawn shorter than 6.9 kW of consumers. Each side used to be
//    normalized to its own total, which drew them the same height.
// 2. One width per ribbon. The band from source i to consumer j is
//    src_i * con_j / total thick at BOTH ends. That is a proportional split,
//    not measured per-device data (HA has no submetering here), but it is at
//    least self-consistent: the bands leaving a node add up to the node.
// 3. The columns balance. Whichever side is short gets an "Unmetered" node for
//    the remainder, so rule 2 holds exactly (every band has somewhere to go).
//    On the source side it means "the listed sources do not cover the listed
//    loads"; on the consumer side it means "power nobody on the list used".

export interface SankeyValue {
  label: string;
  value: number;
}

export interface SankeyNodeBox {
  label: string;
  value: number;
  // Top edge and height in the caller's coordinate space.
  y: number;
  h: number;
  // True for the synthetic balancing node. It is not a real meter.
  unmetered: boolean;
}

export interface SankeyRibbon {
  // Indexes into SankeyLayout.sources and SankeyLayout.consumers.
  source: number;
  consumer: number;
  value: number;
  // Thickness, identical at both ends.
  h: number;
  // Top edge where the band leaves the source node and enters the consumer.
  sourceY: number;
  consumerY: number;
}

export interface SankeyLayout {
  sources: SankeyNodeBox[];
  consumers: SankeyNodeBox[];
  ribbons: SankeyRibbon[];
  // The balanced total both columns add up to (the larger of the two sides).
  total: number;
  // Coordinate units per unit of value. 0 when there is nothing to draw.
  scale: number;
}

export interface SankeyBox {
  top: number;
  height: number;
  // Vertical space between stacked nodes.
  gap: number;
}

export const UNMETERED_LABEL = 'Unmetered';

// A remainder under 1% of the total is meter noise, not a finding. Skipping it
// avoids a hairline node with a label that collides with its neighbor.
const UNMETERED_MIN_SHARE = 0.01;

// Missing, negative and non-numeric readings count as zero flow.
// This is the backstop only. SankeyTile never sends a negative: sankeyInput.ts
// has already moved that node to the other column, where it is positive.
function clean(v: number): number {
  return Number.isFinite(v) && v > 0 ? v : 0;
}

function sum(values: SankeyValue[]): number {
  return values.reduce((a, b) => a + b.value, 0);
}

export function layoutSankey(
  sourcesIn: SankeyValue[],
  consumersIn: SankeyValue[],
  box: SankeyBox,
): SankeyLayout {
  const src = sourcesIn.map((s) => ({ label: s.label, value: clean(s.value), unmetered: false }));
  const con = consumersIn.map((c) => ({ label: c.label, value: clean(c.value), unmetered: false }));

  const srcTotal = sum(src);
  const conTotal = sum(con);
  const total = Math.max(srcTotal, conTotal);
  const remainder = srcTotal - conTotal;

  // Rule 3: balance the short side.
  if (total > 0 && Math.abs(remainder) / total >= UNMETERED_MIN_SHARE) {
    const node = { label: UNMETERED_LABEL, value: Math.abs(remainder), unmetered: true };
    if (remainder > 0) con.push(node);
    else src.push(node);
  }

  // Rule 1: one scale for both columns. The taller column (more nodes, so more
  // gaps) decides how much height is left for the values themselves.
  const rows = Math.max(src.length, con.length, 1);
  const usable = Math.max(0, box.height - box.gap * (rows - 1));
  const scale = total > 0 ? usable / total : 0;

  const stack = (nodes: typeof src): SankeyNodeBox[] => {
    let y = box.top;
    return nodes.map((n) => {
      const h = n.value * scale;
      const placed = { ...n, y, h };
      y += h + box.gap;
      return placed;
    });
  };
  const sources = stack(src);
  const consumers = stack(con);

  // Rule 2: each band is src_i * con_j / total thick, at both ends. Bands leave
  // a source in consumer order and enter a consumer in source order, which is
  // what the two cursors track.
  const ribbons: SankeyRibbon[] = [];
  const srcCursor = sources.map((s) => s.y);
  const conCursor = consumers.map((c) => c.y);
  for (let i = 0; i < sources.length; i++) {
    for (let j = 0; j < consumers.length; j++) {
      const value = total > 0 ? (sources[i].value * consumers[j].value) / total : 0;
      if (value <= 0) continue;
      const h = value * scale;
      ribbons.push({ source: i, consumer: j, value, h, sourceY: srcCursor[i], consumerY: conCursor[j] });
      srcCursor[i] += h;
      conCursor[j] += h;
    }
  }

  return { sources, consumers, ribbons, total, scale };
}
