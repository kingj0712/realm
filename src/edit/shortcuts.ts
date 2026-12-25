// The keys of edit mode, as the sheet behind "?" shows them, and the switch for the ones
// that are a single letter. What they do is in useEditorShortcuts.ts and in the canvas.

export interface Shortcut {
  keys: readonly string[];
  does: string;
}
export interface ShortcutGroup {
  name: string;
  rows: readonly Shortcut[];
}

// The ones the switch turns off: a letter or a sign, pressed alone.
export const SINGLE_KEYS: readonly Shortcut[] = [
  { keys: ['E'], does: 'Start editing, and stop when nothing is selected' },
  { keys: ['/'], does: 'Add a pane' },
  { keys: ['?'], does: 'Show this list' },
];

export const SHORTCUTS: readonly ShortcutGroup[] = [
  {
    name: 'Selected panes',
    rows: [
      { keys: ['Arrows'], does: 'Move, or trade places' },
      { keys: ['Shift', 'Arrows'], does: 'Next size' },
      { keys: ['Shift', 'Alt', 'Arrows'], does: 'Any size, a cell at a time' },
      { keys: ['Ctrl', 'D'], does: 'Duplicate' },
      { keys: ['Ctrl', 'C'], does: 'Copy' },
      { keys: ['Ctrl', 'V'], does: 'Paste, also in another tab' },
      { keys: ['Del'], does: 'Delete' },
      { keys: ['Esc'], does: 'Let go of the selection' },
    ],
  },
  {
    name: 'Everything',
    rows: [
      { keys: ['Ctrl', 'Z'], does: 'Undo' },
      { keys: ['Ctrl', 'Shift', 'Z'], does: 'Redo' },
      { keys: ['Tab'], does: 'Next pane' },
      { keys: ['Enter'], does: 'Select, and again for its settings' },
    ],
  },
  {
    name: 'With the mouse',
    rows: [
      { keys: ['Shift', 'Click'], does: 'Select one more' },
      { keys: ['Drag beside the panes'], does: 'Select all in the box' },
      { keys: ['Alt', 'Resize'], does: 'Any size' },
      { keys: ['Esc'], does: 'Put it back while dragging' },
    ],
  },
];

// Kept per device: it belongs to the keyboard and to the person who sits at it. Speech
// input types letters (WCAG 2.1.4).
const KEY = 'realm:single-keys';
const listeners = new Set<() => void>();

export const singleKeys = {
  get: (): boolean => {
    try {
      return window.localStorage.getItem(KEY) !== 'off';
    } catch {
      return true;
    }
  },
  set: (on: boolean): void => {
    try {
      if (on) window.localStorage.removeItem(KEY);
      else window.localStorage.setItem(KEY, 'off');
    } catch {
      // Without storage it is on, as it always was.
    }
    listeners.forEach((run) => run());
  },
  subscribe: (run: () => void) => {
    listeners.add(run);
    return () => void listeners.delete(run);
  },
};
