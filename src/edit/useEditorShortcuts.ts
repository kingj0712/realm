// The keys of the dashboard page. One listener, registered once; it reads the
// store at key-press time, so it never goes stale and never re-binds. The list
// that people see is in shortcuts.ts.
//
// Everything is skipped while the user is typing in a field, so native text
// undo and arrow keys keep working there, while a window is open, and for
// someone who may not change the dashboard.
//
// Note to self: Home Assistant has shortcuts of its own, on window, and E is one
// of them (it searches for an entity). It was there first, so on window it also
// hears a key first. On document Realm does, and a key that Realm uses stops
// there. The others still reach Home Assistant, and so does E for someone who
// cannot edit.

import { useEffect, useRef } from 'react';
import { isWindowOpen } from '../components/useDialogFocus';
import { dashboardSync, getDashboardStore } from '../state';
import { canvasStore, setCanvas } from './canvas/canvasStore';
import { fromText, toText } from './canvas/clipboard';
import {
  copySelected,
  duplicateSelected,
  moveInOrder,
  moveSelected,
  pastePanes,
  redoLast,
  removeSelected,
  stepSize,
  undoLast,
} from './canvas/commands';
import type { Direction } from './canvas/moves';
import { singleKeys } from './shortcuts';

// True when the focused element takes text. Walks down through shadow roots
// so it works standalone (dev server) and inside the panel_custom shadow root.
export function isTypingTarget(): boolean {
  let el: Element | null = document.activeElement;
  while (el && (el as HTMLElement).shadowRoot?.activeElement) {
    el = (el as HTMLElement).shadowRoot!.activeElement;
  }
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

const ARROWS: Record<string, Direction> = {
  arrowleft: 'left',
  arrowright: 'right',
  arrowup: 'up',
  arrowdown: 'down',
};

// Something of Home Assistant's is open on top. Realm has no <dialog>.
const isUnderDialog = (e: Event) => e.composedPath().some((node) => node instanceof HTMLDialogElement);

const isElsewhere = (e: Event): boolean =>
  e.defaultPrevented ||
  isTypingTarget() ||
  isWindowOpen() ||
  isUnderDialog(e) ||
  !dashboardSync.engine.getState().canEdit;

// Escape goes back one step at a time: what waits for a press, the settings of a pane, the
// house under them, the selection.
export function stepBack(): boolean {
  const { swapping, adding, panel, add } = canvasStore.getState();
  const { selectedIds, actions } = getDashboardStore().getState();
  if (swapping || adding) setCanvas({ swapping: null, adding: false });
  else if (panel && selectedIds.length === 1) setCanvas({ panel: false });
  else if (add) setCanvas({ add: null });
  else if (selectedIds.length > 0) actions.selectTile(null);
  else return false;
  return true;
}

// Edit mode with nothing selected and nothing open. Only then a bare E ends it: somebody
// who types "Heating" and has lost the field lands on the page, and at the second letter
// all of it would be gone.
function isAtRest(): boolean {
  const { swapping, adding, panel, add } = canvasStore.getState();
  const { selectedIds } = getDashboardStore().getState();
  return selectedIds.length === 0 && !swapping && !adding && !panel && !add;
}

interface Opens {
  help: () => void;
}

export function useEditorShortcuts(opens: Opens): void {
  // Ref so the listener can call the latest callback without re-binding.
  const open = useRef(opens);
  useEffect(() => {
    open.current = opens;
  }, [opens]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isElsewhere(e)) return;
      const { isEditing, selectedIds, selectedTileId, actions } = getDashboardStore().getState();
      const k = e.key.toLowerCase();
      const mod = e.metaKey || e.ctrlKey;
      const take = () => {
        e.preventDefault();
        e.stopPropagation();
      };

      if (mod && !e.altKey) {
        if (!isEditing) return;
        if (k === 'z') {
          take();
          if (e.shiftKey) redoLast();
          else undoLast();
        } else if (k === 'y') {
          take();
          redoLast();
        } else if (k === 'd' && selectedIds.length > 0) {
          // Also stops the browser's bookmark shortcut.
          take();
          duplicateSelected();
        }
        return;
      }
      if (e.metaKey || e.ctrlKey) return;

      if (!e.altKey && singleKeys.get()) {
        if (k === 'e' && !e.shiftKey) {
          // Home Assistant would search for an entity.
          take();
          if (!isEditing) actions.setEditing(true);
          else if (isAtRest()) actions.setEditing(false);
          return;
        }
        if (k === '/') {
          take();
          if (!isEditing) actions.setEditing(true);
          setCanvas({ add: { from: 'house' }, panel: false });
          return;
        }
        if (k === '?' && isEditing) {
          take();
          open.current.help();
          return;
        }
      }
      if (!isEditing) return;
      if (k === 'escape') {
        if (stepBack()) take();
        return;
      }
      if (selectedIds.length === 0) return;

      if ((k === 'delete' || k === 'backspace') && !e.altKey) {
        take();
        removeSelected();
        return;
      }
      const direction = ARROWS[k];
      if (!direction || (e.altKey && !e.shiftKey)) return;
      // Stop the page scrolling while a pane is being nudged.
      take();
      const { list } = canvasStore.getState();
      if (list) {
        // A list has an order and no sizes.
        const by = { up: -1, down: 1, left: 0, right: 0 }[direction];
        if (by !== 0 && !e.shiftKey && selectedTileId) moveInOrder(selectedTileId, by as -1 | 1, list);
      } else if (e.shiftKey) stepSize(direction, e.altKey);
      else moveSelected(direction);
    };

    // The clipboard has events of its own, and only in them can it be used without asking
    // for permission, or on a page without https, which most Home Assistants are.
    const onCopy = (e: ClipboardEvent) => {
      const { isEditing, selectedIds } = getDashboardStore().getState();
      if (!isEditing || selectedIds.length === 0 || isElsewhere(e)) return;
      if (getSelection()?.toString()) return;
      e.clipboardData?.setData('text/plain', toText(copySelected()));
      e.preventDefault();
    };
    const onPaste = (e: ClipboardEvent) => {
      if (!getDashboardStore().getState().isEditing || isElsewhere(e)) return;
      const panes = fromText(e.clipboardData?.getData('text/plain') ?? '');
      if (!panes) return;
      e.preventDefault();
      pastePanes(panes);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('copy', onCopy);
    document.addEventListener('paste', onPaste);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('paste', onPaste);
    };
  }, []);
}
