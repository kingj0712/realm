import { useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { TileModal } from './TileModal';
import { useEntities } from '../../hass';
import { layoutSankey } from './sankeyLayout';
import { readSankey, type SankeyNodeSpec, type SankeyReading } from './sankeyInput';

interface SankeyTileProps {
  label?: string;
  icon?: ReactNode;
  sources: SankeyNodeSpec[];
  consumers: SankeyNodeSpec[];
}

// Hand-rolled Sankey. Reading the entities (signs, units) lives in
// sankeyInput.ts and the geometry in sankeyLayout.ts, both pure and unit
// tested. This file only subscribes and draws what those two return.
// The split between consumers is proportional (src_i * con_j / total), not
// measured: real per-device allocation would need submetering from HA.
export const SankeyTile: FC<SankeyTileProps> = ({ label = 'POWER FLOW', icon, sources, consumers }) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <BaseTile label={label} icon={icon} onClick={() => setOpen(true)}>
        <div className="sankey-tile">
          <svg
            className="sankey-tile__svg"
            viewBox="0 0 300 160"
            preserveAspectRatio="xMidYMid meet"
            aria-hidden
          >
            <SankeyContent sources={sources} consumers={consumers} />
          </svg>
        </div>
      </BaseTile>
      {open && (
        <SankeyModal title={label} sources={sources} consumers={consumers} onClose={() => setOpen(false)} />
      )}
    </>
  );
};

interface SankeyContentProps {
  sources: SankeyNodeSpec[];
  consumers: SankeyNodeSpec[];
}

// Drawing constants for the 300 x 160 viewBox. Labels sit in the gutters
// outside the two node columns; ribbons run between the columns.
// Both gutters are 72 units (SRC_X - LABEL_PAD on the left, the mirror of it
// on the right). They were 52, which fit "UNMETERED" in Barlow Condensed (51
// units) with one to spare. Before the web font arrives, or on a tablet with
// no internet, the fallback font is wider (67 units measured on Windows): the
// first two letters fell outside the svg and the label read "METERED".
// If you change the label font or its letter-spacing, measure again.
const BOX = { top: 10, height: 140, gap: 2 };
const NODE_W = 8;
const SRC_X = 76;
const CON_X = 216;
const LABEL_PAD = 4;

// Ribbon color still follows source order. Role-based colors are a later
// change; the only rule added here is that anything touching the Unmetered
// node is neutral, because it is not a real meter.
const RIBBON_TONES = ['info', 'warn', 'ok'];

// Units are printed as HA reports them (kW stays kW).
const fmt = (value: number, unit: string) => (unit ? `${value.toFixed(1)} ${unit}` : value.toFixed(1));

const SankeyContent: FC<SankeyContentProps> = ({ sources, consumers }) => {
  // One hook call for all nodes: useEntity inside .map() breaks hook order
  // when the node list changes length.
  const ents = useEntities([...sources, ...consumers].map((n) => n.entityId));
  // input.sources is not always the `sources` prop: a node with a negative
  // reading has moved to the other column (see sankeyInput.ts).
  const input = readSankey(sources, consumers, ents);
  const layout = layoutSankey(input.sources, input.consumers, BOX);
  // The layout keeps the order it was given and puts the Unmetered node last,
  // so a real node's unit is at the same index. Unmetered has no entity: it
  // gets the shared unit, which is '' when the nodes do not agree on one.
  const unitOf = (side: SankeyReading[], i: number) => side[i]?.unit ?? input.unit;

  if (layout.total <= 0) {
    return (
      <text x="150" y="84" textAnchor="middle" className="sankey-tile__empty">
        No power flowing
      </text>
    );
  }

  const x1 = SRC_X + NODE_W;
  const x2 = CON_X;
  const cx = (x1 + x2) / 2;

  return (
    <>
      {layout.ribbons.map((r) => {
        const unmetered = layout.sources[r.source].unmetered || layout.consumers[r.consumer].unmetered;
        const tone = unmetered ? 'unmetered' : RIBBON_TONES[r.source % RIBBON_TONES.length];
        // Same thickness (r.h) at both ends: top edge left to right, then the
        // bottom edge back.
        const d =
          `M ${x1},${r.sourceY} C ${cx},${r.sourceY} ${cx},${r.consumerY} ${x2},${r.consumerY} ` +
          `L ${x2},${r.consumerY + r.h} C ${cx},${r.consumerY + r.h} ${cx},${r.sourceY + r.h} ${x1},${r.sourceY + r.h} Z`;
        return (
          <path
            key={`${r.source}-${r.consumer}`}
            className={`sankey-tile__ribbon sankey-tile__ribbon--${tone}`}
            d={d}
          />
        );
      })}
      {layout.sources.map((s, i) => (
        <g key={`s-${i}`} className={s.unmetered ? 'sankey-tile__group--unmetered' : undefined}>
          <rect x={SRC_X} y={s.y} width={NODE_W} height={s.h} className="sankey-tile__node" />
          <text x={SRC_X - LABEL_PAD} y={s.y + s.h / 2 + 3} textAnchor="end" className="sankey-tile__label">
            {s.label}
          </text>
          <text x={SRC_X - LABEL_PAD} y={s.y + s.h / 2 + 12} textAnchor="end" className="sankey-tile__value">
            {fmt(s.value, unitOf(input.sources, i))}
          </text>
        </g>
      ))}
      {layout.consumers.map((c, i) => (
        <g key={`c-${i}`} className={c.unmetered ? 'sankey-tile__group--unmetered' : undefined}>
          <rect
            x={CON_X}
            y={c.y}
            width={NODE_W}
            height={c.h}
            className="sankey-tile__node sankey-tile__node--con"
          />
          <text
            x={CON_X + NODE_W + LABEL_PAD}
            y={c.y + c.h / 2 + 3}
            textAnchor="start"
            className="sankey-tile__label"
          >
            {c.label}
          </text>
          <text
            x={CON_X + NODE_W + LABEL_PAD}
            y={c.y + c.h / 2 + 12}
            textAnchor="start"
            className="sankey-tile__value"
          >
            {fmt(c.value, unitOf(input.consumers, i))}
          </text>
        </g>
      ))}
    </>
  );
};

interface SankeyModalProps {
  title: string;
  sources: SankeyNodeSpec[];
  consumers: SankeyNodeSpec[];
  onClose: () => void;
}

// Pulls live values for every node, totals each side, and renders two ordered
// tables: sources (descending by current value) and consumers (same). Skips
// the proportional ribbon view here; the tile already shows that and a table
// is easier to read in a modal.
const SankeyModal: FC<SankeyModalProps> = ({ title, sources, consumers, onClose }) => {
  const ents = useEntities([...sources, ...consumers].map((n) => n.entityId));
  // Same reader as the pane, so the table and the ribbons cannot disagree
  // about which column a node is in or what unit it is in.
  const { sources: srcVals, consumers: conVals, unit } = readSankey(sources, consumers, ents);
  const srcTotal = srcVals.reduce((a, b) => a + b.value, 0);
  const conTotal = conVals.reduce((a, b) => a + b.value, 0);
  const srcSorted = [...srcVals].sort((a, b) => b.value - a.value);
  const conSorted = [...conVals].sort((a, b) => b.value - a.value);

  return (
    <TileModal title={title} subtitle="Power flow breakdown" onClose={onClose} size="lg">
      <div className="sankey-modal">
        <div className="sankey-modal__totals">
          <div className="sankey-modal__total">
            <span className="sankey-modal__total-label">SOURCES TOTAL</span>
            <span className="sankey-modal__total-value">{fmt(srcTotal, unit)}</span>
          </div>
          <div className="sankey-modal__total">
            <span className="sankey-modal__total-label">LOADS TOTAL</span>
            <span className="sankey-modal__total-value">{fmt(conTotal, unit)}</span>
          </div>
        </div>

        <div className="sankey-modal__columns">
          <div className="sankey-modal__column">
            <div className="sankey-modal__column-head">SOURCES</div>
            <SankeyRows rows={srcSorted} total={srcTotal} accent="info" />
          </div>
          <div className="sankey-modal__column">
            <div className="sankey-modal__column-head">CONSUMERS</div>
            <SankeyRows rows={conSorted} total={conTotal} accent="ok" />
          </div>
        </div>
      </div>
    </TileModal>
  );
};

const SankeyRows: FC<{ rows: SankeyReading[]; total: number; accent: 'ok' | 'info' }> = ({
  rows,
  total,
  accent,
}) => (
  <div className="sankey-modal__rows">
    {rows.map((r) => {
      const pct = total > 0 ? (r.value / total) * 100 : 0;
      return (
        <div key={r.entityId} className="sankey-modal__row">
          <div className="sankey-modal__row-head">
            <span className="sankey-modal__row-label">{r.label}</span>
            <span className="sankey-modal__row-value">{fmt(r.value, r.unit)}</span>
          </div>
          <div className="sankey-modal__bar">
            <div
              className={`sankey-modal__bar-fill sankey-modal__bar-fill--${accent}`}
              style={{ width: `${Math.min(100, pct)}%` }}
            />
          </div>
          <div className="sankey-modal__row-pct">{pct.toFixed(1)}%</div>
        </div>
      );
    })}
    {rows.length === 0 && <div className="sankey-modal__empty">No nodes configured.</div>}
  </div>
);
