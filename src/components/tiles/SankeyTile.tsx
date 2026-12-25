import { useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { MixBar, PowerRow, type PowerRowData } from './PowerMix';
import { TileModal } from './TileModal';
import { knowsMix, mixOf, mixText, powerFormat, roleOf, silentText, type PowerFormat } from './powerRoles';
import { readSankey, type SankeyInput, type SankeyNodeSpec, type SankeyReading } from './sankeyInput';
import { LINE_PX, PAIR_PX, foldSmall, spreadLabels } from './sankeyLabels';
import { layoutSankey, type SankeyNodeBox, type SankeyRibbon } from './sankeyLayout';
import { useEntities, useHassEnv } from '../../hass';
import { describeMissing } from '../../format/missing';
import { sentenceCase } from '../../format/stateText';
import { parseNumber } from '../../format/value';
import { paneSizeFor } from '../../layout/paneSize';
import { ContextLine, Hero, ListSlot, Row, fitLine, usePaneSize, usePaneValue } from '../pane';
import { INSET_X } from '../pane/fit';

interface SankeyTileProps {
  label?: string;
  icon?: ReactNode;
  sources: SankeyNodeSpec[];
  consumers: SankeyNodeSpec[];
}

// Reading the entities (signs, units) lives in sankeyInput.ts, the geometry in
// sankeyLayout.ts and the labels in sankeyLabels.ts, all pure and unit tested.
// This file only subscribes and draws what those return.
// The split between consumers is proportional (src_i * con_j / total), not
// measured: real per-device allocation would need submetering from HA.
function useSankey(
  sources: SankeyNodeSpec[],
  consumers: SankeyNodeSpec[],
): { input: SankeyInput; known: boolean } {
  // One hook call for all nodes: useEntity inside .map() breaks hook order
  // when the node list changes length.
  const entities = useEntities([...sources, ...consumers].map((n) => n.entityId));
  // The columns are not always the props: a node with a negative reading has moved
  // to the other one (see sankeyInput.ts).
  const input = readSankey(sources, consumers, entities);
  // Nothing runs through a node at zero, and its name would stand beside nothing.
  const flowing = (nodes: SankeyReading[]) => nodes.filter((n) => n.value > 0);
  return {
    input: { ...input, sources: flowing(input.sources), consumers: flowing(input.consumers) },
    // Six dead sensors are not a house that uses nothing.
    known: entities.some((e) => parseNumber(e?.state) != null),
  };
}

const heading = (label: string): PowerRowData => ({ key: label, label, value: 0, paint: [] });
const byValue = (a: { value: number }, b: { value: number }) => b.value - a.value;

// Biggest first. A load is painted with the mix that feeds the house, the same as
// its end of the ribbons, or with nothing while that mix is not known. What no listed
// load accounts for is a row too.
function loadRows(input: SankeyInput, paint: PowerRowData['paint']): PowerRowData[] {
  const total = totalOf(input.consumers);
  const rows = [...input.consumers].sort(byValue).map((n) => ({
    key: n.entityId,
    label: n.label,
    value: n.value,
    unit: n.unit,
    paint,
  }));
  const box = { top: 0, height: 1, gap: 0 };
  const rest = layoutSankey(input.sources, input.consumers, box).consumers.find((n) => n.unmetered);
  const all: PowerRowData[] = rest
    ? [...rows, { key: 'rest', label: rest.label, value: rest.value, unit: input.unit, paint: UNPAINTED }]
    : rows;
  const whole = total + (rest?.value ?? 0);
  return all.map((r) => ({ ...r, share: whole > 0 ? r.value / whole : 0 }));
}
const UNPAINTED = [{ role: 'none' as const, share: 1 }];

function sourceRows(input: SankeyInput): PowerRowData[] {
  const total = totalOf(input.sources);
  return [...input.sources].sort(byValue).map((n) => ({
    key: n.entityId,
    label: n.label,
    value: n.value,
    unit: n.unit,
    paint: [{ role: roleOf(n), share: 1 }],
    share: total > 0 ? n.value / total : 0,
  }));
}

const totalOf = (nodes: readonly SankeyReading[]) => nodes.reduce((sum, n) => sum + n.value, 0);

// Where the power comes from and where it goes. Ribbons where there is room for
// them and their names; a total, the mix and the biggest loads where there is not.
export const SankeyTile: FC<SankeyTileProps> = ({
  label = 'Power flow',
  icon,
  sources = [],
  consumers = [],
}) => {
  const [open, setOpen] = useState(false);
  const { locale } = useHassEnv();
  const { cls, w } = usePaneSize();
  const { input, known } = useSankey(sources, consumers);
  const total = Math.max(totalOf(input.sources), totalOf(input.consumers));
  const format = powerFormat(sources[0]?.entityId ?? label, input.unit, total, locale);
  const parts = mixOf(input.sources);
  const silent = silentText(input.silent.map((n) => n.label));
  // With a source that does not answer, what the others give is not all there is.
  const mixed = knowsMix(
    parts,
    total,
    input.silent.some((n) => n.asSource),
  );
  const pieces = [mixed ? mixText(parts, w === 'narrow' ? 2 : 3) : '', silent].filter(Boolean);
  const line = usePaneValue((box) => fitLine(pieces, box.w - 2 * INSET_X));

  if (sources.length + consumers.length === 0) {
    const state = describeMissing('needs-setup', { line: 'No sources or loads chosen' });
    return <MissingTile label={label} icon={icon} state={state} />;
  }

  if (!known) {
    const state = describeMissing('no-data', { line: 'No reading from any of its sensors' });
    return <MissingTile label={label} icon={icon} state={state} />;
  }

  const frame = { label, icon, onClick: () => setOpen(true) };
  const modal = open && (
    <SankeyModal
      title={label}
      input={input}
      paint={mixed ? parts : UNPAINTED}
      format={format}
      onClose={() => setOpen(false)}
    />
  );
  if (total <= 0) {
    return (
      <>
        <BaseTile
          {...frame}
          primary={<Hero value={format.num(0)} unit={input.unit} />}
          context={<ContextLine>{silent ? sentenceCase(silent) : 'No power flowing'}</ContextLine>}
        />
        {modal}
      </>
    );
  }

  const ribbons = cls === 'L' || cls === 'XL' || (cls === 'T' && w !== 'narrow');
  const rows = loadRows(input, mixed ? parts : UNPAINTED);
  const most = Math.max(...rows.map((r) => r.value));
  // Two short lists fill a tall phone pane, and one leaves it two thirds empty.
  const both = cls === 'T' && !ribbons;
  const listed = both ? [heading('From'), ...sourceRows(input), heading('To'), ...rows] : rows;
  // The ribbons name every source, so the line under the total is only for the sizes
  // without them.
  return (
    <>
      <BaseTile
        {...frame}
        meta={
          ribbons
            ? [`${format.num(total)} ${input.unit} in all`, silent].filter(Boolean).join(', ')
            : undefined
        }
        visual={ribbons ? <SankeyDiagram input={input} format={format} /> : undefined}
        primary={<Hero value={format.num(total)} unit={input.unit} />}
        context={
          <>
            <ContextLine>{line.charAt(0).toUpperCase() + line.slice(1)}</ContextLine>
            {cls === 'S' && mixed && parts.length > 0 && <MixBar parts={parts} />}
          </>
        }
        flex={
          ribbons || rows.length === 0 ? undefined : cls === 'W' ? (
            <SankeyDiagram input={input} format={format} />
          ) : (
            <ListSlot
              rowPx={LINE_PX}
              rows={listed}
              render={(row: PowerRowData) =>
                row.paint.length === 0 ? (
                  <div key={row.key} className="power-head">
                    {row.label}
                  </div>
                ) : (
                  <PowerRow key={row.key} row={{ ...row, share: undefined }} most={most} format={format} />
                )
              }
            />
          )
        }
      />
      {modal}
    </>
  );
};

// The box the ribbons get, as "w|h": the same arithmetic as the slots of pane.css.
function diagramBox(box: { w: number; h: number }): string {
  const { cls } = paneSizeFor(box.w, box.h);
  return cls === 'W' ? `${box.w - 240}|${box.h - 40}` : `${box.w - 24}|${box.h - 48}`;
}

const NODE_W = 6;
const LABEL_GAP = 12; // room for a leader line between a node and its name
const NAME_PX = 7.8; // one tracked capital of the label face at 12px, on average
const DIGIT_PX = 8.4; // one digit of the readout face at 14px
const UNIT_PX = 7;
const SHARE_PX = 36; // 100% and the gap in front of it
const STRAY_PX = 12; // a name further from its node than this belongs to the next one

const middles = (nodes: readonly SankeyNodeBox[]) => nodes.map((n) => n.y + n.h / 2);

const SankeyDiagram: FC<{ input: SankeyInput; format: PowerFormat }> = ({ input, format }) => {
  const { cls } = usePaneSize();
  const [w, h] = usePaneValue(diagramBox).split('|').map(Number);
  // One line per name at least, and one kept free for Unmetered. A short pane sets
  // them closer: four names in 64px.
  const line = h < 80 ? 16 : LINE_PX;
  const most = Math.max(2, Math.floor(h / line) - 1);
  const sources = foldSmall(input.sources, most);
  const consumers = foldSmall(input.consumers, most);
  const layout = layoutSankey(sources, consumers, { top: 0, height: h, gap: h < 80 ? 4 : 8 });

  // Name over value where every name of the column has the height for it, and still
  // stands beside its node. A wide pane has room for both on one line instead,
  // which keeps small loads apart.
  const fits = (nodes: readonly SankeyNodeBox[]) => {
    if (h < 100 || nodes.length * PAIR_PX > h) return false;
    const at = middles(nodes);
    return w < 480 || spreadLabels(at, PAIR_PX, h).every((y, i) => Math.abs(y - at[i]) <= STRAY_PX);
  };
  const pairs = fits(layout.sources) && fits(layout.consumers);
  // The share of the whole, where a pane is big enough to study.
  const shares = cls === 'XL';

  const column = (boxes: readonly SankeyNodeBox[], readings: readonly SankeyReading[]) => {
    const at = spreadLabels(middles(boxes), pairs ? PAIR_PX : line, h);
    const nodes = boxes.map((box, i) => {
      // The layout keeps the order it was given and puts the Unmetered node last,
      // so a real node's unit is at the same index. Unmetered has no entity: it
      // gets the shared unit, which is '' when the nodes do not agree on one.
      const unit = readings[i]?.unit ?? input.unit;
      const num = format.num(box.value);
      const valueW = num.length * DIGIT_PX + (unit ? unit.length * UNIT_PX + 4 : 0) + (shares ? SHARE_PX : 0);
      const share = shares ? `${Math.round((box.value / layout.total) * 100)}%` : '';
      return { box, at: at[i], num, unit, share, valueW };
    });
    const widths = nodes.map(({ box, valueW }) => {
      const name = box.label.length * NAME_PX;
      return pairs ? Math.max(name, valueW) : name + 8 + valueW;
    });
    return { nodes, gutter: Math.min(w * 0.34, Math.max(...widths)) };
  };
  const left = column(layout.sources, sources);
  const right = column(layout.consumers, consumers);
  const x1 = Math.round(left.gutter + LABEL_GAP) + NODE_W;
  const x2 = Math.round(w - right.gutter - LABEL_GAP) - NODE_W;
  const cx = (x1 + x2) / 2;

  const sourceTone = (i: number) => `power--${layout.sources[i].unmetered ? 'none' : roleOf(sources[i])}`;
  // Anything that touches the Unmetered node is neutral: it is not a real meter.
  const ribbonTone = (r: SankeyRibbon) =>
    layout.consumers[r.consumer].unmetered ? 'power--none' : sourceTone(r.source);

  return (
    <svg className="sankey-tile__svg" width={w} height={h}>
      {layout.ribbons.map((r) => {
        // Same thickness (r.h) at both ends: top edge left to right, then the
        // bottom edge back.
        const d =
          `M ${x1},${r.sourceY} C ${cx},${r.sourceY} ${cx},${r.consumerY} ${x2},${r.consumerY} ` +
          `L ${x2},${r.consumerY + r.h} C ${cx},${r.consumerY + r.h} ${cx},${r.sourceY + r.h} ${x1},${r.sourceY + r.h} Z`;
        const names = `${layout.sources[r.source].label} to ${layout.consumers[r.consumer].label}`;
        return (
          <path key={`${r.source}-${r.consumer}`} className={`sankey-tile__ribbon ${ribbonTone(r)}`} d={d}>
            <title>{`${names}: ${format.text(r.value)}`}</title>
          </path>
        );
      })}
      {/* Which way it runs, where a ribbon arrives and is wide enough for a mark. In
          the middle they would pile up where the ribbons cross. */}
      {layout.ribbons
        .filter((r) => r.h >= 12)
        .map((r) => (
          <path
            key={`${r.source}-${r.consumer}`}
            className={`sankey-tile__arrow ${ribbonTone(r)}`}
            d="M-3,-4L2,0L-3,4"
            transform={`translate(${x2 - 10} ${r.consumerY + r.h / 2})`}
          />
        ))}
      {left.nodes.map((node, i) => (
        <SankeyNode
          key={`s${i}`}
          {...node}
          edge={x1 - NODE_W}
          side="source"
          pairs={pairs}
          gutter={left.gutter}
          bars={[{ y: node.box.y, h: node.box.h, tone: sourceTone(i) }]}
        />
      ))}
      {right.nodes.map((node, i) => (
        <SankeyNode
          key={`c${i}`}
          {...node}
          edge={x2 + NODE_W}
          side="consumer"
          pairs={pairs}
          gutter={right.gutter}
          // A load is painted with what feeds it, ribbon by ribbon.
          bars={layout.ribbons
            .filter((r) => r.consumer === i)
            .map((r) => ({ y: r.consumerY, h: r.h, tone: ribbonTone(r) }))}
        />
      ))}
    </svg>
  );
};

interface SankeyNodeProps {
  box: SankeyNodeBox;
  // Middle of the label.
  at: number;
  num: string;
  unit: string;
  share: string;
  valueW: number;
  side: 'source' | 'consumer';
  // Outer edge of the node, on the side its label is on.
  edge: number;
  gutter: number;
  // Name over value, or both on one line.
  pairs: boolean;
  bars: readonly { y: number; h: number; tone: string }[];
}

const SankeyNode: FC<SankeyNodeProps> = ({
  box,
  at,
  num,
  unit,
  share,
  valueW,
  side,
  edge,
  gutter,
  pairs,
  bars,
}) => {
  const consumer = side === 'consumer';
  const out = consumer ? 1 : -1;
  const near = edge + out * LABEL_GAP;
  const anchor = consumer ? 'start' : 'end';
  const letters = Math.max(3, Math.floor((pairs ? gutter : gutter - valueW - 8) / NAME_PX));
  const name = box.label.length > letters ? `${box.label.slice(0, letters - 1)}\u2026` : box.label;
  const middle = box.y + box.h / 2;
  const value = (
    <tspan className="sankey-tile__value">
      {num}
      {unit && (
        <tspan className="sankey-tile__unit" dx={1.5}>
          {' '}
          {unit}
        </tspan>
      )}
    </tspan>
  );
  // One line: the values end on one edge, and so do the shares after them.
  const last = consumer ? near + gutter : near;
  return (
    <g className={box.unmetered ? 'sankey-tile__group--unmetered' : undefined}>
      {bars.map((b) => (
        <rect
          key={b.y}
          className={`sankey-tile__node${consumer ? ' sankey-tile__node--con' : ''} ${b.tone}`}
          x={consumer ? edge - NODE_W : edge}
          y={b.y}
          width={NODE_W}
          height={Math.max(1, b.h)}
        />
      ))}
      {/* A name that had to move away from its node is tied to it. */}
      {Math.abs(at - middle) > box.h / 2 && (
        <path className="sankey-tile__leader" d={`M${edge + out * 2},${middle}L${near - out * 3},${at}`} />
      )}
      {pairs ? (
        <>
          <text className="sankey-tile__label" x={near} y={at - 5} textAnchor={anchor}>
            {name}
          </text>
          <text x={near} y={at + 13} textAnchor={anchor}>
            {value}
            {share && (
              <tspan className="sankey-tile__share" dx={8}>
                {share}
              </tspan>
            )}
          </text>
        </>
      ) : (
        <>
          <text
            className="sankey-tile__label"
            x={consumer ? near : near - valueW - 8}
            y={at + 4}
            textAnchor={anchor}
          >
            {name}
          </text>
          <text x={share ? last - SHARE_PX : last} y={at + 5} textAnchor="end">
            {value}
          </text>
          {share && (
            <text className="sankey-tile__share" x={last} y={at + 5} textAnchor="end">
              {share}
            </text>
          )}
        </>
      )}
    </g>
  );
};

interface SankeyModalProps {
  title: string;
  input: SankeyInput;
  // What the loads are painted with.
  paint: PowerRowData['paint'];
  format: PowerFormat;
  onClose: () => void;
}

// Both columns as lists, biggest first. No ribbons: the pane already shows them,
// and a list is easier to read and to compare.
const SankeyModal: FC<SankeyModalProps> = ({ title, input, paint, format, onClose }) => {
  const columns = [
    { head: 'Sources', source: true, nodes: input.sources, list: sourceRows(input) },
    { head: 'Loads', source: false, nodes: input.consumers, list: loadRows(input, paint) },
  ];
  return (
    <TileModal title={title} subtitle="Where the power comes from and goes" onClose={onClose} size="lg">
      <div className="sankey-modal">
        {columns.map(({ head, source, nodes, list }) => (
          <section key={head}>
            <h3 className="sankey-modal__head">
              {head}
              <span className="sankey-modal__total">
                {format.num(totalOf(nodes))}
                <span className="unit">{format.unit}</span>
              </span>
            </h3>
            {list.map((row) => (
              <PowerRow
                key={row.key}
                row={row}
                most={Math.max(...list.map((r) => r.value))}
                format={format}
              />
            ))}
            {input.silent
              .filter((n) => n.asSource === source)
              .map((n) => (
                <Row key={n.entityId} name={n.label} word="Offline" glyph="offline" />
              ))}
            {list.length === 0 && <div className="sankey-modal__empty">Nothing flowing</div>}
          </section>
        ))}
      </div>
    </TileModal>
  );
};
