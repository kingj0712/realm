import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FC,
  type PointerEvent,
  type ReactNode,
} from 'react';
import {
  mdiArrowCollapseUp,
  mdiArrowDown,
  mdiArrowUp,
  mdiContentDuplicate,
  mdiDotsHorizontal,
  mdiPageLayoutHeader,
  mdiTab,
  mdiTrashCanOutline,
  mdiTuneVariant,
} from '@mdi/js';
import { Icon } from '../../components/Icon';
import type { GridTile } from '../../layout/DashboardGrid';
import { CANONICAL_COLS, colsOf, layInOrder } from '../../layout/grid';
import { Pane } from '../../layout/PaneContext';
import { gridPaneBox } from '../../layout/paneSize';
import { narrowBreakpoint, orderOn, type NarrowBreakpoint } from '../../layout/phoneOrder';
import { useActiveTab, useDashboard, useDashboardActions, useTabs } from '../../state';
import type { LayoutItem } from '../types';
import { MenuBack, MenuItem, MenuLine, Popover } from '../ui/Popover';
import { setCanvas, useCanvas } from './canvasStore';
import {
  duplicateSelected,
  moveInOrder,
  moveInOrderTo,
  moveSelectedToTab,
  removeSelected,
  removeTiles,
  steppedOrder,
} from './commands';
import { scrollerOf } from './follow';
import { startRowDrag } from './rowDrag';
import { SpanPicture } from './SpanPicture';
import { isSectionHeader } from '../../layout/sections';
import { spanName } from './sizes';
import { countOf, tileDisplayName, typeName } from './words';

const SAYS: Record<NarrowBreakpoint, string> = {
  xs: 'Phone order only',
  sm: 'Small tablet order only',
};

interface RowProps {
  item: LayoutItem;
  order: readonly LayoutItem[];
  bp: NarrowBreakpoint;
  isOpen: boolean;
  // Of a header: how many panes its section has.
  panes: number;
  onMove: (id: string, by: -1 | 1) => void;
  onHold: (e: PointerEvent<HTMLElement>, id: string) => void;
  // It goes along with the header that is held.
  isAlong: boolean;
  // Something that is held goes before this one, or after the last.
  line?: 'before' | 'after';
  children?: ReactNode;
}

const Row: FC<RowProps> = ({ item, order, isOpen, panes, onMove, onHold, isAlong, line, children }) => {
  const { selectTile } = useDashboardActions();
  const isHeader = isSectionHeader(item, CANONICAL_COLS);
  const name = tileDisplayName(item);
  const step = (by: -1 | 1, icon: string, words: string) => (
    <button
      type="button"
      className="ed-icon-btn list-row__step"
      data-step={by}
      disabled={!steppedOrder(order, item.id, by)}
      onClick={() => onMove(item.id, by)}
      aria-label={`Move ${name} ${words}`}
    >
      <Icon path={icon} size={20} />
    </button>
  );
  return (
    <li
      className={`list-row${isHeader ? ' list-row--header' : ''}${isOpen ? ' is-open' : ''}`}
      data-row={item.id}
      data-along={isAlong || undefined}
      data-line={line}
    >
      <div className="list-row__line">
        <button
          type="button"
          className="list-row__main"
          aria-expanded={isOpen}
          onPointerDown={(e) => onHold(e, item.id)}
          onClick={() => selectTile(isOpen ? null : item.id)}
        >
          {!isHeader && <SpanPicture span={item} />}
          <span className="list-row__text">
            <span className="list-row__name">{name}</span>
            <span className="list-row__type">
              {isHeader ? countOf(panes) : `${typeName(item.type)}, ${spanName(item).toLowerCase()}`}
            </span>
          </span>
        </button>
        {step(-1, mdiArrowUp, 'up')}
        {step(1, mdiArrowDown, 'down')}
      </div>
      {isOpen && <div className="list-row__open">{children}</div>}
    </li>
  );
};

// What can be done to the open row.
const RowActions: FC<{ item: LayoutItem; order: readonly LayoutItem[]; bp: NarrowBreakpoint }> = ({
  item,
  order,
  bp,
}) => {
  const tabs = useTabs();
  const active = useActiveTab();
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [isChoosing, setIsChoosing] = useState(false);
  const isHeader = isSectionHeader(item, CANONICAL_COLS);
  const headers = order.filter((it) => isSectionHeader(it, CANONICAL_COLS));
  // Where the section after this one begins.
  const endOf = (header: LayoutItem): number => {
    const next = headers[headers.indexOf(header) + 1];
    return next ? order.indexOf(next) : order.length;
  };
  const close = () => {
    setAnchor(null);
    setIsChoosing(false);
  };
  return (
    <div className="list-row__actions">
      <button type="button" className="btn" onClick={() => setCanvas({ panel: true })}>
        <Icon path={mdiTuneVariant} size={16} />
        Settings
      </button>
      <button type="button" className="btn" onClick={duplicateSelected}>
        <Icon path={mdiContentDuplicate} size={16} />
        Duplicate
      </button>
      <button
        type="button"
        className="ed-icon-btn"
        aria-label="More"
        onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}
      >
        <Icon path={mdiDotsHorizontal} size={20} />
      </button>
      {anchor && (
        <Popover
          label="More"
          anchor={anchor}
          align="end"
          instead={['.list-row__main', '[data-testid="edit-add-tile"]']}
          onClose={close}
        >
          {isChoosing ? (
            <>
              <MenuBack onBack={() => setIsChoosing(false)}>To section</MenuBack>
              {headers.map((header, i) => (
                <MenuItem
                  key={header.id}
                  autoFocus={i === 0}
                  onSelect={() => moveInOrderTo(item.id, endOf(header), bp)}
                >
                  {tileDisplayName(header)}
                </MenuItem>
              ))}
            </>
          ) : (
            <>
              <MenuItem
                icon={mdiArrowCollapseUp}
                disabled={order[0] === item}
                onSelect={() => moveInOrderTo(item.id, 0, bp)}
              >
                To the top
              </MenuItem>
              {!isHeader && headers.length > 0 && (
                <MenuItem icon={mdiPageLayoutHeader} more onSelect={() => setIsChoosing(true)}>
                  To section
                </MenuItem>
              )}
              {tabs.length > 1 && <MenuLine />}
              {tabs
                .filter((t) => t.id !== active.id)
                .map((t) => (
                  <MenuItem key={t.id} icon={mdiTab} onSelect={() => moveSelectedToTab(t.id)}>
                    {`To ${t.name}`}
                  </MenuItem>
                ))}
              <MenuLine />
              {isHeader && (
                <MenuItem
                  icon={mdiTrashCanOutline}
                  note="Its panes stay"
                  onSelect={() => removeTiles([item.id], { headerOnly: true })}
                >
                  Delete the header
                </MenuItem>
              )}
              <MenuItem icon={mdiTrashCanOutline} testId="pane-delete" onSelect={removeSelected}>
                {isHeader ? 'Delete the section' : 'Delete'}
              </MenuItem>
            </>
          )}
        </Popover>
      )}
    </div>
  );
};

// Edit mode where twelve columns do not fit: the panes as a list, in the order this kind
// of screen shows them. Moving one here changes that order and nothing else
// (visual-language.md 9.3); the open row shows the pane as it looks on this screen.
export const CanvasList: FC<{ width: number; renderTile: (item: GridTile) => ReactNode }> = ({
  width,
  renderTile,
}) => {
  const items = useActiveTab().items;
  const openId = useDashboard((s) => s.selectedTileId);
  const goTo = useCanvas((s) => s.goTo);
  const said = useCanvas((s) => s.said);
  const bp = narrowBreakpoint(width);
  const cols = colsOf(bp);
  const order = useMemo(() => orderOn(items, bp), [items, bp]);
  const boxes = useMemo(
    () => new Map(layInOrder(order, cols).map((it) => [it.id, gridPaneBox(it, cols, width)])),
    [order, cols, width],
  );
  const ref = useRef<HTMLOListElement | null>(null);
  const rowOf = (id: string) => ref.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(id)}"]`);

  // The row that was moved stays under the finger, and the list moves past it. So the same
  // button can be pressed again. It also keeps the focus: the browser takes that away from
  // an element that gets another place in the page.
  const moved = useRef<{ id: string; by: number; top: number } | null>(null);
  const move = (id: string, by: -1 | 1) => {
    moved.current = { id, by, top: rowOf(id)?.getBoundingClientRect().top ?? 0 };
    moveInOrder(id, by, bp);
  };
  useLayoutEffect(() => {
    const was = moved.current;
    moved.current = null;
    const row = was && rowOf(was.id);
    if (!row) return;
    scrollerOf(row).scrollBy({ top: row.getBoundingClientRect().top - was.top, behavior: 'instant' });
    const button = row.querySelector<HTMLButtonElement>(`[data-step="${was.by}"]`);
    (button?.disabled ? row.querySelector<HTMLElement>('.list-row__main') : button)?.focus({
      preventScroll: true,
    });
  }, [order]);

  // After the paint: a menu this was chosen from is closing in the same moment, and until it
  // is gone nothing on the page can have the keyboard.
  useEffect(() => {
    if (!goTo) return;
    const row = rowOf(goTo.id);
    row?.scrollIntoView({ block: 'nearest' });
    if (!goTo.stay) row?.querySelector<HTMLElement>('.list-row__main')?.focus({ preventScroll: true });
  }, [goTo]);

  const hold = (e: PointerEvent<HTMLElement>, id: string) => {
    if (ref.current) startRowDrag(e.nativeEvent, id, ref.current, order, bp);
  };
  const held = useCanvas((s) => (s.busy?.kind === 'row' ? s.busy : null));
  const heldHeader = order.find((it) => it.id === held?.id && isSectionHeader(it, CANONICAL_COLS));

  // The settings come from below and take the larger part of the screen. The pane they are
  // about goes to the top of what is left of it.
  const hasPanel = useCanvas((s) => s.panel);
  useLayoutEffect(() => {
    if (hasPanel && openId) rowOf(openId)?.scrollIntoView({ block: 'start' });
  }, [hasPanel, openId]);

  // The arrow keys change the order here.
  useEffect(() => {
    setCanvas({ list: bp });
    return () => setCanvas({ list: null });
  }, [bp]);

  // The panes under the header that is held.
  const along = new Set<string>();
  if (heldHeader) {
    for (let i = order.indexOf(heldHeader) + 1; i < order.length; i++) {
      if (isSectionHeader(order[i], CANONICAL_COLS)) break;
      along.add(order[i].id);
    }
  }

  const sizes = useMemo(() => {
    const count = new Map<string, number>();
    let header: string | null = null;
    for (const it of order) {
      if (isSectionHeader(it, CANONICAL_COLS)) count.set((header = it.id), 0);
      else if (header) count.set(header, count.get(header)! + 1);
    }
    return count;
  }, [order]);

  return (
    <div className={`canvas-list${hasPanel ? ' has-sheet' : ''}`}>
      {order.length > 0 && (
        <p className="canvas-list__head">
          <span className="canvas-list__says">{SAYS[bp]}</span>
          <span>The layout on a larger screen stays as it is.</span>
        </p>
      )}
      <ol ref={ref} className="canvas-list__rows">
        {order.map((item, i) => {
          const isOpen = item.id === openId;
          const box = boxes.get(item.id);
          return (
            <Row
              key={item.id}
              item={item}
              order={order}
              bp={bp}
              isOpen={isOpen}
              panes={sizes.get(item.id) ?? 0}
              onMove={move}
              onHold={hold}
              isAlong={heldHeader !== undefined && along.has(item.id)}
              line={
                held?.edge === i
                  ? 'before'
                  : held?.edge === order.length && i === order.length - 1
                    ? 'after'
                    : undefined
              }
            >
              {box && !isSectionHeader(item, CANONICAL_COLS) && (
                <div className="list-row__pane" style={{ width: box.w }}>
                  <Pane height={box.h} inert>
                    {renderTile(item)}
                  </Pane>
                </div>
              )}
              <RowActions item={item} order={order} bp={bp} />
            </Row>
          );
        })}
      </ol>
      <span className="sr-only" role="status" data-testid="canvas-says">
        {said?.text}
      </span>
    </div>
  );
};
