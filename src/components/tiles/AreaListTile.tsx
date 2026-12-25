import { useEffect, useState, type CSSProperties, type FC, type ReactNode } from 'react';
import { BaseTile, type TileStatus } from './BaseTile';
import { rowName } from './rowName';
import { MissingTile } from './MissingTile';
import { TileModal } from './TileModal';
import { useQuestion } from './useQuestion';
import { Figure, TrendCell } from './TableCells';
import {
  COLUMN_PX,
  GAP,
  SWITCH_ROW,
  TREND_PX,
  cardPx,
  cellsThatFit,
  fitTable,
  isSerious,
  planAreas,
  readAreaPlan,
  tableOf,
  tablePx,
  tableRoom,
  type AreaCell,
  type AreaRow,
  type Column,
  type Fit,
  type Table,
  type TableCell,
} from './areaTable';
import { useClassifier, useEntities, useEntity, useHassEnv } from '../../hass';
import { INSET_X } from '../pane/fit';
import { describeMissing } from '../../format/missing';
import { stateText } from '../../format/stateText';
import {
  Annunciator,
  ContextLine,
  ListSlot,
  POWER,
  RequestLine,
  StateWord,
  StatusGlyph,
  Switch,
  asksFirst,
  attrText,
  canSwitch,
  evaluateThresholds,
  isPending,
  isRestState,
  readingOf,
  switchCommand,
  useCommand,
  useLampLead,
  usePaneSize,
  usePaneValue,
  useTouchPx,
  wantsOn,
  type CommandView,
} from '../pane';

export type { AreaCell, AreaRow } from './areaTable';

interface AreaListTileProps {
  label: string;
  icon?: ReactNode;
  pill?: string;
  rows: AreaRow[];
}

const NO_ROWS: AreaRow[] = [];
// A switch and the gap in front of it.
const SWITCH_PX = 44;

function useTable(rows: readonly AreaRow[]): Table {
  const classify = useClassifier();
  const env = useHassEnv();
  const flat = rows.flatMap((r) => r.cells ?? []);
  const entities = useEntities(flat.map((c) => c.entityId));
  const byId = new Map(flat.map((c, i) => [c.entityId, entities[i]]));
  const read = (cell: AreaCell): TableCell => {
    const entity = byId.get(cell.entityId) ?? null;
    const domain = cell.entityId.split('.')[0];
    const { missing } = classify(cell.entityId, entity);
    const base = {
      cell,
      kind: (entity && domain !== 'light' && attrText(entity, 'device_class')) || domain,
      reading: null,
      unit: '',
      active: false,
      status: 'idle' as TileStatus,
    };
    if (missing || !entity) {
      return { ...base, kind: entity ? base.kind : '', word: missing?.pill ?? 'No device', unknown: true };
    }
    const word = stateText(entity, {
      formatEntityState: env.formatEntityState,
      language: env.locale?.language,
    }).text;
    const known = { ...base, word, unknown: false };
    if (cell.type === 'value') {
      const reading = readingOf(entity, env, cell.precision);
      return {
        ...known,
        // A sensor without a class is at least of one unit.
        kind: attrText(entity, 'device_class') ?? (reading?.unit || domain),
        reading,
        unit: cell.unit ?? reading?.unit ?? '',
        status: reading ? evaluateThresholds(reading.value, cell.thresholds) : 'idle',
      };
    }
    if (cell.type === 'binary') {
      const on = !isRestState(entity.state);
      const active = on === ((cell.activeWhen ?? 'on') === 'on');
      return { ...known, active, status: active ? (cell.activeStatus ?? 'info') : 'idle' };
    }
    const on = !isRestState(entity.state);
    return { ...known, active: on, status: on ? 'info' : 'idle', switches: canSwitch(entity, !on) };
  };
  // A row without a name is called after the first thing in it.
  const nameOf = ({ label, cells: [first] = [] }: AreaRow) =>
    first ? rowName(label, byId.get(first.entityId), first.entityId) : (label ?? '');
  return tableOf(rows.map((r) => ({ name: nameOf(r), cells: (r.cells ?? []).map(read) })));
}

// What a room's switch has to say: that it is being turned off, or why it was not. It
// stands in the row that was pressed, in place of the readings, for as long as it is
// news. A refused lamp used to leave a row that looked as if nobody had touched it.
type News = CommandView | null;
type OnNews = (news: News) => void;

// A switch with a command of its own, so two rooms can be pressed one after the
// other and each answers for itself.
const CellSwitch: FC<{ cell: TableCell; room: string; onNews: OnNews }> = ({ cell, room, onNews }) => {
  const { entityId } = cell.cell;
  const entity = useEntity(entityId);
  const command = useCommand(entityId);
  const { ask, question } = useQuestion();
  const { says, reason } = command;
  useEffect(() => {
    onNews(says == null && reason == null ? null : { phase: 'asked', says, reason });
  }, [onNews, says, reason]);
  const toggle = () => {
    const spec = switchCommand(entityId, !wantsOn(command, cell.active));
    if (!asksFirst(spec, entity)) return command.send(spec);
    ask({ verb: spec.service === 'unlock' ? 'Unlock' : 'Open', name: room, onYes: () => command.send(spec) });
  };
  return (
    <>
      <Switch
        on={cell.active}
        requested={wantsOn(command, cell.active)}
        label={`${room}, ${entityId.split('.')[0]}`}
        pending={isPending(command, POWER)}
        onChange={toggle}
      />
      {question}
    </>
  );
};

interface CellProps {
  cell: TableCell | null;
  room: string;
  // Print the state beside its dot.
  word?: boolean;
  // The row is high enough to press something in it. Then its switch reports here.
  onNews?: OnNews;
}

const Cell: FC<CellProps> = ({ cell, room, word = false, onNews }) => {
  if (!cell) return <span />;
  const { type, icon } = cell.cell;
  const base = `area-cell area-cell--${type}`;
  // A reading says it in a word. A dot or a switch has the width of its mark.
  if (cell.unknown) {
    return type === 'value' ? (
      <span className={`${base} area-cell__word is-unknown`}>{cell.word}</span>
    ) : (
      <span className={base} title={cell.word}>
        <StatusGlyph kind="offline" size={14} />
      </span>
    );
  }
  if (type === 'value') {
    return (
      <span className={base}>
        {cell.reading ? (
          <Figure text={cell.reading.text} unit={cell.unit} status={cell.status} />
        ) : (
          <span className="area-cell__word is-active">{cell.word}</span>
        )}
      </span>
    );
  }
  if (type === 'toggle' && onNews && cell.switches) {
    return (
      <span className={base}>
        <CellSwitch cell={cell} room={room} onNews={onNews} />
      </span>
    );
  }
  return (
    <span className={`${base}${cell.active ? ' is-active' : ''}`}>
      {isSerious(cell) ? (
        <Figure text="" status={cell.status} />
      ) : icon ? (
        <span className="area-cell__icon">{icon}</span>
      ) : (
        <span className="area-cell__dot" />
      )}
      <span className={word ? 'area-cell__word' : 'sr-only'}>{cell.word}</span>
    </span>
  );
};

// The names, a trend where there is width for one, and the columns.
const gridOf = (fit: Fit, trend: boolean): CSSProperties =>
  ({
    '--area-cols': [
      trend ? `${fit.names}px minmax(0, 1fr)` : 'minmax(0, 1fr)',
      ...fit.widths.map((w) => `${w}px`),
    ].join(' '),
    '--area-gap': `${fit.gap}px`,
  }) as CSSProperties;

const Heads: FC<{ columns: readonly Column[]; trend: boolean }> = ({ columns, trend }) => (
  <div className="area__row area__heads">
    <span />
    {trend && <span className="area__head area__head--trend">24 h</span>}
    {columns.map((c) => (
      <span key={c.id} className={`area__head area__head--${c.type}`}>
        {c.head}
      </span>
    ))}
  </div>
);

interface TableRowProps extends TableProps {
  row: Table['rows'][number];
  first: number;
}

const TableRow: FC<TableRowProps> = ({ table, fit, rowPx, trend, words, row, first }) => {
  const [news, setNews] = useState<News>(null);
  const lead = first < 0 ? null : row.cells[first];
  // While there is news the row is a name, the news and the switches.
  const columns = fit.columns
    .map((i, at) => ({ i, width: fit.widths[at], type: table.columns[i].type }))
    .filter((c) => !news || c.type === 'toggle');
  const style = news
    ? {
        gridTemplateColumns: `minmax(0, max-content) minmax(0, 1fr) ${columns.map((c) => `${c.width}px`).join(' ')}`,
      }
    : undefined;
  return (
    <div className="area__row" style={style}>
      <span className="area__name">{row.name}</span>
      {news ? (
        <RequestLine command={news} />
      ) : (
        trend && (
          <span className="area__trend">
            {lead?.reading && lead.cell.type === 'value' && (
              <TrendCell
                entityId={lead.cell.entityId}
                reading={lead.reading}
                thresholds={lead.cell.thresholds}
              />
            )}
          </span>
        )
      )}
      {columns.map(({ i }) => (
        <Cell
          key={table.columns[i].id}
          cell={row.cells[i]}
          room={row.name}
          word={words}
          onNews={rowPx >= SWITCH_ROW ? setNews : undefined}
        />
      ))}
    </div>
  );
};

interface TableProps {
  table: Table;
  fit: Fit;
  rowPx: number;
  trend: boolean;
  words: boolean;
  columnPx?: number;
}

const AreaTable: FC<TableProps> = (props) => {
  const { table, fit, rowPx, trend, columnPx } = props;
  const first = table.columns.findIndex((c) => c.type === 'value');
  return (
    <div
      className={`area${rowPx >= 40 ? ' area--high' : ''}${trend ? ' has-trend' : ''}`}
      style={gridOf(fit, trend)}
    >
      {fit.heads && <Heads columns={fit.columns.map((i) => table.columns[i])} trend={trend} />}
      <ListSlot
        rows={table.rows}
        rowPx={rowPx}
        first={(r) => r.cells.some(isSerious)}
        columnPx={columnPx}
        render={(r) => <TableRow key={r.id} {...props} row={r} first={first} />}
      />
    </div>
  );
};

// A room as a block: its name, and under it what is in it. For a short wide pane,
// where the rooms stand beside each other, and for a phone, where they do not fit on
// one line.
interface RoomBlockProps {
  name: string;
  cells: readonly (TableCell | null)[];
  // Px for the whole block. Left out, every cell is shown.
  room?: number;
  // Size of the numbers in px.
  px?: number;
}

const RoomBlock: FC<RoomBlockProps> = ({ name, cells, room = Infinity, px = 14 }) => {
  const [news, setNews] = useState<News>(null);
  const shown = cells.filter((c) => c != null);
  const switches = shown.filter((c) => c.cell.type === 'toggle');
  const rest = shown.filter((c) => c.cell.type !== 'toggle');
  return (
    <div className="room">
      <span className="room__main">
        <span className="area__name">{name}</span>
        <span className="room__cells">
          {news ? (
            <RequestLine command={news} />
          ) : (
            cellsThatFit(rest, room - switches.length * SWITCH_PX, px).map((c) => (
              <Cell key={c.cell.entityId} cell={c} room={name} />
            ))
          )}
        </span>
      </span>
      {switches.map((c) => (
        <Cell key={c.cell.entityId} cell={c} room={name} onNews={setNews} />
      ))}
    </div>
  );
};

// A room and the one thing about it: what is past its limit, or the first reading.
const RoomLine: FC<{ name: string; cells: readonly (TableCell | null)[] }> = ({ name, cells }) => {
  const shown = cells.filter((c) => c != null);
  const main = shown.find(isSerious) ?? shown[0];
  const light = shown.find((c) => c.cell.type === 'toggle' && !c.unknown);
  return (
    <div className="room">
      <span className="room__main">
        <span className="area__name">{name}</span>
      </span>
      {main && <Cell cell={main} room={name} />}
      {light && light !== main && <Cell cell={light} room={name} />}
    </div>
  );
};

// Rooms, one row each: how warm, how humid, who is in there, is the light on.
export const AreaListTile: FC<AreaListTileProps> = ({ label, icon, pill, rows = NO_ROWS }) => {
  const { cls } = usePaneSize();
  const lead = useLampLead();
  const touch = useTouchPx();
  const [open, setOpen] = useState(false);
  const table = useTable(rows);
  const all = table.rows.flatMap((r) => r.cells.filter((c) => c != null));
  const toggles = all.filter((c) => c.cell.type === 'toggle');
  const summary = summaryOf(all);
  const { look, hero, context, heads, rowPx } = readAreaPlan(
    usePaneValue((box) =>
      planAreas(
        box,
        table.rows.length,
        {
          switches: toggles.length > 0,
          summary: summary?.text ?? null,
          cardPx: cardPx(table),
          tablePx: tablePx(table),
        },
        touch,
      ),
    ),
  );
  // Bigger numbers where the rows are high enough for them.
  const px = rowPx >= 40 ? 20 : 14;
  const words = cls === 'XL';
  const press = rowPx >= SWITCH_ROW;
  const fitted = usePaneValue((box) =>
    JSON.stringify(
      fitTable(table, tableRoom(box, hero && summary ? summary.text : null), { px, heads, words, press }),
    ),
  );
  const fit = JSON.parse(fitted) as Fit;
  const first = table.columns.findIndex((c) => c.type === 'value');
  const spare = usePaneValue((box) => {
    const taken = fit.widths.reduce((sum, w) => sum + w + fit.gap, 0);
    return Math.floor((tableRoom(box, hero && summary ? summary.text : null) - taken) / 10) * 10;
  });
  const trend = look === 'table' && press && first >= 0 && spare - fit.names - GAP >= TREND_PX;

  // What one room has, as a card or as two lines.
  const blockPx = usePaneValue((box) => {
    const width = box.w - 2 * INSET_X;
    if (look !== 'cards') return width;
    const across = Math.max(1, table.rows.length);
    return Math.min(312, Math.floor((width - (across - 1) * 32) / across));
  });

  if (rows.length === 0) {
    return (
      <MissingTile
        label={label}
        icon={icon}
        state={describeMissing('empty-collection', { line: 'No rooms yet', action: 'Add a row' })}
        ghost="rows"
      />
    );
  }

  const worst = all.find((c) => c.status === 'alarm') ?? all.find(isSerious);
  const status: TileStatus =
    worst != null ? worst.status : all.some((c) => c.status === 'info') ? 'info' : 'idle';
  const line = lineOf(table, all);

  const block =
    look === 'table' ? (
      <AreaTable
        table={table}
        fit={fit}
        rowPx={rowPx}
        trend={trend}
        words={words}
        columnPx={cls === 'W' ? COLUMN_PX : undefined}
      />
    ) : look === 'lines' ? (
      <ListSlot
        rows={table.rows}
        rowPx={rowPx}
        first={(r) => r.cells.some(isSerious)}
        render={(r) => <RoomLine key={r.id} name={r.name} cells={r.cells} />}
      />
    ) : (
      <ListSlot
        rows={table.rows}
        rowPx={rowPx}
        columnPx={look === 'cards' ? cardPx(table) : undefined}
        first={(r) => r.cells.some(isSerious)}
        render={(r) => (
          <RoomBlock
            key={r.id}
            name={r.name}
            cells={r.cells}
            room={blockPx}
            px={look === 'cards' ? 20 : 14}
          />
        )}
      />
    );

  return (
    <>
      <BaseTile
        entityId={worst?.cell.entityId}
        label={label}
        status={status}
        icon={hero ? undefined : icon}
        // The mark goes in the header: the word under it is about the lights, and what
        // is past its limit is some room's temperature.
        word={pill ?? (hero ? undefined : summary?.text)}
        meta={!pill && !summary ? line : undefined}
        operable={toggles.length > 0}
        onClick={() => setOpen(true)}
        primary={
          hero && summary ? (
            <>
              <Annunciator status={summary.active ? 'active' : 'rest'} icon={icon} />
              <StateWord
                text={summary.text}
                words={summary.words}
                short={summary.short}
                active={summary.active}
                lead={lead}
              />
            </>
          ) : null
        }
        context={hero && summary && context && line ? <ContextLine>{line}</ContextLine> : undefined}
        flex={block}
      />
      {open && (
        <TileModal title={label} subtitle={line} size="sm" onClose={() => setOpen(false)}>
          <div className="list-window">
            {table.rows.map((r) => (
              <RoomBlock key={r.id} name={r.name} cells={r.cells} />
            ))}
          </div>
        </TileModal>
      )}
    </>
  );
};

interface Summary {
  text: string;
  active: boolean;
  words: string[];
  short: { text: string; words: string[] };
}

// "1 light on", "Lights off": what a hand can change about these rooms. Null for a
// list of readings only, which has no one word for itself.
function summaryOf(cells: readonly TableCell[]): Summary | null {
  const toggles = cells.filter((c) => c.cell.type === 'toggle' && !c.unknown);
  if (toggles.length === 0) return null;
  const lights = toggles.every((c) => c.kind === 'light');
  const on = toggles.filter((c) => c.active).length;
  const rest = lights ? 'Lights off' : 'All off';
  const some = (n: number) => (lights ? `${n} ${n === 1 ? 'light' : 'lights'} on` : `${n} on`);
  return {
    text: on > 0 ? some(on) : rest,
    active: on > 0,
    words: [rest, some(toggles.length)],
    short: { text: on > 0 ? `${on} on` : 'Off', words: ['Off', `${toggles.length} on`] },
  };
}

// "Detected" is what a sensor does. Of a room it is said like this.
const NOTED: Record<string, string> = { occupancy: 'occupied', presence: 'occupied', motion: 'with motion' };

// "67 to 72 °F, 1 occupied": the spread of the first reading, and what is not at
// rest. Nothing the rows say themselves.
function lineOf(table: Table, all: readonly TableCell[]): string {
  const first = table.columns.findIndex((c) => c.type === 'value');
  const readings = first < 0 ? [] : table.rows.flatMap((r) => r.cells[first]?.reading ?? []);
  const parts: string[] = [];
  if (readings.length > 1) {
    const sorted = [...readings].sort((a, b) => a.value - b.value);
    const [lo, hi] = [sorted[0], sorted[sorted.length - 1]];
    const unit = table.rows.find((r) => r.cells[first]?.reading)?.cells[first]?.unit ?? '';
    const tail = unit === '%' ? '%' : unit && ` ${unit}`;
    parts.push(lo.text === hi.text ? `All at ${lo.text}${tail}` : `${lo.text} to ${hi.text}${tail}`);
  }
  const noted = all.filter((c) => c.cell.type === 'binary' && c.active);
  if (noted.length > 0 && noted.every((c) => c.kind === noted[0].kind)) {
    parts.push(`${noted.length} ${NOTED[noted[0].kind] ?? noted[0].word.toLowerCase()}`);
  }
  return parts.join(', ');
}
