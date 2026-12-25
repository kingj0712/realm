import { type FC, type MouseEvent } from 'react';
import { activeTabOf, useDashboard, useDashboardActions } from '../../state';
import { CANONICAL_COLS } from '../../layout/grid';
import type { LayoutItem } from '../types';
import { canvasStore, say, setCanvas, useCanvas, type Busy } from './canvasStore';
import { nameOfPane, swapPanes } from './commands';
import { isSectionHeader, sectionOf, sectionsOf } from '../../layout/sections';
import { spanName } from './sizes';
import { countOf, isStay, landingWords, tileDisplayName, typeName } from './words';

interface PaneOverProps {
  item: LayoutItem;
  isSelected: boolean;
  // The one pane of the canvas that Tab stops at.
  isStop: boolean;
  isPartner: boolean;
}

// What rides on a pane that is held: what happens when it is let go here. On the pane and
// not on the place it goes to, because that place is under it.
const HeldWords: FC<{ busy: Extract<Busy, { kind: 'move' | 'section' }>; item: LayoutItem }> = ({
  busy,
  item,
}) => {
  const words = landingWords(
    busy.landing,
    busy.kind === 'move' && busy.ids.length === 1 ? item : null,
    nameOfPane,
    busy.kind === 'section' ? busy.header : undefined,
  );
  const isHome = busy.kind === 'section' && isStay(busy.landing, busy.header);
  return (
    <span className="pane-says">
      {words}
      {busy.kind === 'section' && !isHome && `, with ${countOf(busy.panes)}`}
    </span>
  );
};

// Edit mode on one pane: a layer that takes every press, the frame of the selection, and
// the grips. It is a button, so a keyboard and a screen reader get to every pane; the pane
// under it is inert.
export const PaneOver: FC<PaneOverProps> = ({ item, isSelected, isStop, isPartner }) => {
  const { selectTile, toggleTile } = useDashboardActions();
  const busy = useCanvas(({ busy: now }) =>
    (now?.kind === 'move' && now.lead === item.id) || (now?.kind === 'section' && now.header === item.id)
      ? now
      : null,
  );
  const refused = useCanvas((s) => (s.refused?.id === item.id ? s.refused.text : null));
  const swapping = useCanvas((s) => s.swapping);
  const adding = useCanvas((s) => s.adding);
  const isHeader = isSectionHeader(item, CANONICAL_COLS);
  const isAlone = useDashboard((s) => s.selectedTileId === item.id);
  // How many it stands over, which is what a title is to somebody who cannot see it.
  const under = useDashboard((s) => {
    if (!isHeader) return 0;
    const { items } = activeTabOf(s.history.present);
    return (sectionOf(sectionsOf(items, CANONICAL_COLS), item.id)?.items.length ?? 1) - 1;
  });

  const press = (e: MouseEvent) => {
    e.stopPropagation();
    if (swapping) {
      if (isPartner) swapPanes(swapping, item.id);
      else say(`${tileDisplayName(item)} does not fit`);
      return;
    }
    if (adding || e.shiftKey || e.ctrlKey || e.metaKey) {
      toggleTile(item.id);
      return;
    }
    // Enter selects it, and once more goes to its settings. With the first one the arrows
    // still have to move the pane.
    // Everybody presses a title twice to rename it.
    const isAgain =
      (e.detail === 0 && isAlone && canvasStore.getState().panel) || (isHeader && e.detail === 2);
    selectTile(item.id);
    setCanvas(isAgain ? { panel: true, enter: {} } : { panel: true });
  };

  const cls = ['pane-over'];
  if (isHeader) cls.push('pane-over--header');
  if (swapping) cls.push(swapping === item.id ? 'is-waiting' : isPartner ? 'is-partner' : 'is-out');
  return (
    <>
      <button
        type="button"
        className={cls.join(' ')}
        data-hold={item.id}
        tabIndex={isStop ? 0 : -1}
        aria-pressed={isSelected}
        aria-label={
          isHeader
            ? `${tileDisplayName(item)}, section, ${countOf(under)}`
            : `${tileDisplayName(item)}, ${typeName(item.type)}, ${spanName(item)}`
        }
        onClick={press}
      />
      {busy && <HeldWords busy={busy} item={item} />}
      {refused && !busy && (
        <span className="pane-says pane-says--no" aria-hidden>
          {refused}
        </span>
      )}
      {!isHeader && !swapping && (
        <>
          {isAlone && (
            <>
              <span className="pane-grip pane-grip--e" data-edge="e" />
              <span className="pane-grip pane-grip--s" data-edge="s" />
            </>
          )}
          <span className="pane-grip pane-grip--se" data-edge="se" />
        </>
      )}
    </>
  );
};
