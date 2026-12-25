import { useRef, useState, type FC, type KeyboardEvent, type ReactNode } from 'react';
import {
  mdiArrowDown,
  mdiArrowLeft,
  mdiArrowRight,
  mdiArrowUp,
  mdiCheckboxMultipleMarkedOutline,
  mdiContentCopy,
  mdiContentDuplicate,
  mdiCursorMove,
  mdiDotsHorizontal,
  mdiPageLayoutHeader,
  mdiResize,
  mdiSwapHorizontal,
  mdiTab,
  mdiTrashCanOutline,
} from '@mdi/js';
import { Icon } from '../../components/Icon';
import { useActiveTab, useTabs } from '../../state';
import { SIZE, type LayoutItem, type SizeClass } from '../types';
import { MenuBack, MenuItem, MenuLine, Popover, type Subject } from '../ui/Popover';
import { setCanvas, useCanvas } from './canvasStore';
import {
  copySelected,
  duplicateSelected,
  moveSelected,
  moveSelectedToSection,
  moveSelectedToTab,
  removeSelected,
  removeTiles,
  resizeSelected,
} from './commands';
import { around, boxOf, type Metrics } from './geometry';
import { STEPS, swapPartners, type Direction } from './moves';
import { isSectionHeader, sectionsOf } from '../../layout/sections';
import { classOf, sizeName, sizesFor } from './sizes';
import { SpanPicture } from './SpanPicture';
import { countOf, tileDisplayName, typeName } from './words';

// What the bar needs above a pane: its own height and the gap under it.
const ROOM_ABOVE = 48;
const HEADER_PX = 32;

const ARROWS: ReadonlyArray<[Direction, string]> = [
  ['up', mdiArrowUp],
  ['left', mdiArrowLeft],
  ['right', mdiArrowRight],
  ['down', mdiArrowDown],
];

// Where the focus goes when the pane a menu belonged to is gone.
const INSTEAD = ['.pane-over[tabindex="0"]', '[data-testid="edit-add-tile"]'];

const MoveMenu: FC<{ selected: readonly LayoutItem[]; cols: number }> = ({ selected, cols }) => {
  const items = useActiveTab().items;
  const active = useActiveTab();
  const tabs = useTabs();
  const [list, setList] = useState<'section' | 'tab' | null>(null);
  const [first] = selected;
  const isSection = selected.length === 1 && isSectionHeader(first, cols);
  const sections = sectionsOf(items, cols).filter((s) => s.header);
  const partners = selected.length === 1 && !isSection ? swapPartners(items, first.id) : [];

  if (list === 'section') {
    return (
      <>
        <MenuBack onBack={() => setList(null)}>To section</MenuBack>
        {sections.map(({ header }, i) => (
          <MenuItem key={header!.id} autoFocus={i === 0} onSelect={() => moveSelectedToSection(header!.id)}>
            {tileDisplayName(header!)}
          </MenuItem>
        ))}
      </>
    );
  }
  if (list === 'tab') {
    return (
      <>
        <MenuBack onBack={() => setList(null)}>To tab</MenuBack>
        {tabs
          .filter((t) => t.id !== active.id)
          .map((t, i) => (
            <MenuItem key={t.id} autoFocus={i === 0} onSelect={() => moveSelectedToTab(t.id)}>
              {t.name}
            </MenuItem>
          ))}
      </>
    );
  }
  // The arrows of the keyboard do here what they do on the canvas.
  const onKey = (e: KeyboardEvent) => {
    const direction = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[e.key];
    if (!direction) return;
    e.preventDefault();
    e.stopPropagation();
    moveSelected(direction as Direction);
  };
  return (
    <>
      <div className={`move-pad${isSection ? ' move-pad--rows' : ''}`} onKeyDown={onKey}>
        {ARROWS.filter(([direction]) => !isSection || STEPS[direction].x === 0).map(([direction, icon]) => (
          <button
            key={direction}
            type="button"
            className="ed-icon-btn move-pad__btn"
            style={{ gridArea: direction }}
            data-autofocus={direction === 'up' || undefined}
            onClick={() => moveSelected(direction)}
            aria-label={`Move ${direction}`}
            title={`Move ${direction}`}
          >
            <Icon path={icon} size={20} />
          </button>
        ))}
      </div>
      <MenuLine />
      {!isSection && (
        <>
          <MenuItem
            icon={mdiSwapHorizontal}
            disabled={partners.length === 0}
            note={partners.length === 0 ? 'No pane here fits its place' : undefined}
            onSelect={() => setCanvas({ swapping: first.id, panel: false })}
          >
            Swap with...
          </MenuItem>
          <MenuItem
            icon={mdiPageLayoutHeader}
            more
            disabled={sections.length === 0}
            onSelect={() => setList('section')}
          >
            To section
          </MenuItem>
        </>
      )}
      <MenuItem icon={mdiTab} more disabled={tabs.length < 2} onSelect={() => setList('tab')}>
        To tab
      </MenuItem>
    </>
  );
};

// Of several panes the sizes that all of them have.
const SizeMenu: FC<{ selected: readonly LayoutItem[] }> = ({ selected }) => {
  const [first, ...others] = selected;
  const now = others.every((item) => classOf(item) === classOf(first)) ? classOf(first) : null;
  const order: SizeClass[] = ['S', 'M', 'T', 'W', 'L', 'XL', 'BAND', 'BANNER'];
  const sizes = sizesFor(first).filter((size) => others.every((item) => sizesFor(item).includes(size)));
  return order
    .filter((size) => sizes.includes(size))
    .map((size) => (
      <MenuItem
        key={size}
        picture={<SpanPicture span={SIZE[size]} />}
        checked={size === now}
        autoFocus={size === now}
        stay
        onSelect={() => resizeSelected(size)}
      >
        {sizeName(size)}
      </MenuItem>
    ));
};

const MoreMenu: FC<{ selected: readonly LayoutItem[]; isSection: boolean }> = ({ selected, isSection }) => (
  <>
    <MenuItem icon={mdiContentCopy} keys="Ctrl C" autoFocus onSelect={copySelected}>
      Copy
    </MenuItem>
    {!isSection && (
      <MenuItem
        icon={mdiCheckboxMultipleMarkedOutline}
        onSelect={() => setCanvas({ adding: true, panel: false })}
      >
        Select more
      </MenuItem>
    )}
    <MenuLine />
    {isSection && (
      <MenuItem
        icon={mdiPageLayoutHeader}
        note="Its panes stay"
        onSelect={() => removeTiles([selected[0].id], { headerOnly: true })}
      >
        Delete the header
      </MenuItem>
    )}
    <MenuItem icon={mdiTrashCanOutline} keys="Del" testId="pane-delete" onSelect={removeSelected}>
      {isSection
        ? 'Delete the section'
        : selected.length === 1
          ? 'Delete'
          : `Delete ${countOf(selected.length)}`}
    </MenuItem>
  </>
);

type Open = 'move' | 'size' | 'more';

// What can be done to the selected panes, outside the corner of the pane and never over
// its header. It stays on screen while the pane is, also when its top is scrolled away.
export const PaneBar: FC<{ selected: readonly LayoutItem[]; m: Metrics }> = ({ selected, m }) => {
  const [open, setOpen] = useState<{ what: Open; anchor: DOMRect } | null>(null);
  const root = useRef<HTMLDivElement | null>(null);
  const [first] = selected;
  const isSection = selected.length === 1 && isSectionHeader(first, m.cols);
  const box = boxOf(around(selected), m);
  const hasRoom = box.top >= ROOM_ABOVE;
  const place = isSection
    ? { top: box.top, height: box.height }
    : hasRoom
      ? { top: box.top - ROOM_ABOVE, height: box.height + ROOM_ABOVE }
      : { top: box.top + HEADER_PX, height: box.height - HEADER_PX };
  // Of a title, or a pane as wide as the page, the right end is under the panel.
  const seenTo = useCanvas((s) => s.seenTo);
  const width = Math.min(box.width, Math.max(0, (seenTo ?? Infinity) - box.left));

  // Somebody presses again and looks, so the menu may not lie over what it changes.
  const beside = (): Subject | undefined => {
    const layer = root.current?.closest('.canvas-layer')?.getBoundingClientRect();
    if (!layer) return undefined;
    const page = root.current!.getRootNode() as ShadowRoot;
    const panel = page.querySelector('.panel-place:not(.is-shut) .panel')?.getBoundingClientRect();
    const left = layer.left + box.left;
    return {
      left,
      top: layer.top + box.top,
      right: left + box.width,
      until: panel && panel.top < 100 ? panel.left : window.innerWidth,
    };
  };

  const button = (what: Open, label: string, icon: string): ReactNode => (
    <button
      type="button"
      className="ed-icon-btn"
      aria-label={label}
      title={label}
      aria-haspopup="dialog"
      aria-expanded={open?.what === what}
      data-testid={`pane-${what}`}
      onClick={(e) => setOpen({ what, anchor: e.currentTarget.getBoundingClientRect() })}
    >
      <Icon path={icon} size={18} />
    </button>
  );
  const what = selected.length > 1 ? countOf(selected.length) : isSection ? 'Section' : typeName(first.type);

  return (
    <div
      ref={root}
      className={`pane-bar-place${isSection ? ' pane-bar-place--header' : hasRoom ? '' : ' pane-bar-place--inside'}${box.left === 0 ? ' pane-bar-place--first' : ''}`}
      style={{ ...place, left: box.left, width }}
    >
      <div className="pane-bar" role="toolbar" aria-label="Selected pane" data-testid="pane-bar">
        <span className="pane-bar__what">{what}</span>
        {button('move', 'Move', mdiCursorMove)}
        {!selected.some((item) => isSectionHeader(item, m.cols)) && button('size', 'Size', mdiResize)}
        <button
          type="button"
          className="ed-icon-btn"
          aria-label="Duplicate"
          title="Duplicate"
          onClick={duplicateSelected}
        >
          <Icon path={mdiContentDuplicate} size={18} />
        </button>
        {button('more', 'More', mdiDotsHorizontal)}
      </div>
      {open && (
        <Popover
          label={{ move: 'Move', size: 'Size', more: 'More' }[open.what]}
          anchor={open.anchor}
          beside={open.what === 'more' ? undefined : beside}
          align="end"
          instead={INSTEAD}
          onClose={() => setOpen(null)}
        >
          {open.what === 'move' && <MoveMenu selected={selected} cols={m.cols} />}
          {open.what === 'size' && <SizeMenu selected={selected} />}
          {open.what === 'more' && <MoreMenu selected={selected} isSection={isSection} />}
        </Popover>
      )}
    </div>
  );
};
