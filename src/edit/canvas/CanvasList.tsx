import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FC, type ReactNode } from 'react';
import {
  mdiArrowDown,
  mdiArrowUp,
  mdiContentDuplicate,
  mdiDotsHorizontal,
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
import { MenuItem, MenuLine, Popover } from '../ui/Popover';
import { setCanvas, useCanvas } from './canvasStore';
import {
  duplicateSelected,
  moveInOrder,
  moveSelectedToTab,
  removeSelected,
  removeTiles,
  steppedOrder,
} from './commands';
import { scrollerOf } from './follow';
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
  children?: ReactNode;
}

const Row: FC<RowProps> = ({ item, order, isOpen, panes, onMove, children }) => {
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
    >
      <div className="list-row__line">
        <button
          type="button"
          className="list-row__main"
          aria-expanded={isOpen}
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
const RowActions: FC<{ item: LayoutItem }> = ({ item }) => {
  const tabs = useTabs();
  const active = useActiveTab();
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const isHeader = isSectionHeader(item, CANONICAL_COLS);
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
          onClose={() => setAnchor(null)}
        >
          {tabs
            .filter((t) => t.id !== active.id)
            .map((t) => (
              <MenuItem key={t.id} icon={mdiTab} onSelect={() => moveSelectedToTab(t.id)}>
                {`To ${t.name}`}
              </MenuItem>
            ))}
          {tabs.length > 1 && <MenuLine />}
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

  useLayoutEffect(() => {
    if (!goTo) return;
    const row = rowOf(goTo.id);
    row?.scrollIntoView({ block: 'nearest' });
    if (!goTo.stay) row?.querySelector<HTMLElement>('.list-row__main')?.focus({ preventScroll: true });
  }, [goTo]);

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
      <p className="canvas-list__head">
        <span className="canvas-list__says">{SAYS[bp]}</span>
        <span>The layout on a larger screen stays as it is.</span>
      </p>
      <ol ref={ref} className="canvas-list__rows">
        {order.map((item) => {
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
            >
              {box && !isSectionHeader(item, CANONICAL_COLS) && (
                <div className="list-row__pane" style={{ width: box.w }}>
                  <Pane height={box.h} inert>
                    {renderTile(item)}
                  </Pane>
                </div>
              )}
              <RowActions item={item} />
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
