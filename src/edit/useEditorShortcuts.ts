// Overview keyboard shortcuts. One window listener, registered once; it reads
// the store at key-press time, so it never goes stale and never re-binds.
//
//   E                 toggle edit mode
//   /                 open the add-tile palette (enters edit mode)
//   Esc               deselect
//   Ctrl/Cmd+Z        undo                      (edit mode)
//   Ctrl/Cmd+Shift+Z  redo (Ctrl+Y works too)    (edit mode)
//   Delete/Backspace  delete selected tile, with an Undo toast
//   Ctrl/Cmd+D        duplicate selected tile
//   Arrows            move selected tile one cell
//   Shift+Arrows      resize selected tile one cell
//
// Everything is skipped while the user is typing in a field, so native text
// undo and arrow keys keep working there, and for someone who may not change
// the dashboard.

import { useEffect, useRef } from 'react';
import { dashboardSync, getDashboardStore } from '../state';
import { removeTileWithUndo } from './tileCommands';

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

const ARROWS: Record<string, [number, number]> = {
  arrowleft: [-1, 0],
  arrowright: [1, 0],
  arrowup: [0, -1],
  arrowdown: [0, 1],
};

export function useEditorShortcuts({ onOpenPalette }: { onOpenPalette: () => void }): void {
  // Ref so the listener can call the latest callback without re-binding.
  const openPalette = useRef(onOpenPalette);
  useEffect(() => {
    openPalette.current = onOpenPalette;
  }, [onOpenPalette]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || isTypingTarget()) return;
      if (!dashboardSync.engine.getState().canEdit) return;
      const store = getDashboardStore();
      const { isEditing, selectedTileId, actions } = store.getState();
      const k = e.key.toLowerCase();
      const mod = e.metaKey || e.ctrlKey;

      if (mod && !e.altKey) {
        if (!isEditing) return;
        if (k === 'z') {
          e.preventDefault();
          if (e.shiftKey) actions.redo();
          else actions.undo();
        } else if (k === 'y') {
          e.preventDefault();
          actions.redo();
        } else if (k === 'd' && selectedTileId) {
          // Also stops the browser's bookmark shortcut.
          e.preventDefault();
          actions.duplicateTile(selectedTileId);
        }
        return;
      }
      if (e.altKey || e.metaKey || e.ctrlKey) return;

      if (k === 'e' && !e.shiftKey) {
        e.preventDefault();
        actions.setEditing(!isEditing);
        return;
      }
      if (k === '/') {
        e.preventDefault();
        if (!isEditing) actions.setEditing(true);
        openPalette.current();
        return;
      }
      if (k === 'escape' && selectedTileId) {
        actions.selectTile(null);
        return;
      }
      if (!isEditing || !selectedTileId) return;

      if (k === 'delete' || k === 'backspace') {
        e.preventDefault();
        removeTileWithUndo(selectedTileId);
        return;
      }
      const step = ARROWS[k];
      if (step) {
        // Stop the page scrolling while a tile is being nudged.
        e.preventDefault();
        if (e.shiftKey) actions.resizeTileBy(selectedTileId, step[0], step[1]);
        else actions.moveTileBy(selectedTileId, step[0], step[1]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
