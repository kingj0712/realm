// What is going on in edit mode that is nobody's document: what is held and where it
// would land, what waits for a second press, what was just said. Gone after a reload.
//
// Notes to self: it changes only when the answer does and not with every px, so what
// reads it can be plain React. What follows the pointer is moved by hand (lift.ts).

import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import type { Rect } from '../../layout/grid';
import type { NarrowBreakpoint } from '../../layout/phoneOrder';
import type { Box } from './geometry';
import type { Landing } from './landing';

// Something from outside the grid that is held over it. See externalDrag.ts.
export interface Brought {
  label: string;
  icon?: string;
  w: number;
  h: number;
}

export type Busy =
  | { kind: 'move'; ids: readonly string[]; lead: string; landing: Landing | null }
  | { kind: 'section'; header: string; panes: number; landing: Landing | null }
  | { kind: 'bring'; what: Brought; landing: Landing | null }
  | { kind: 'resize'; id: string; rect: Rect; sizes: readonly Rect[]; says: string }
  | { kind: 'mark'; box: Box }
  // In the list of a narrow screen: before which row it goes, or how many there are for the
  // end.
  | { kind: 'row'; id: string; edge: number | null };

interface CanvasState {
  busy: Busy | null;
  // This pane waits for the one it trades places with.
  swapping: string | null;
  // Every press adds a pane, for a screen without a Shift key.
  adding: boolean;
  // Edit mode is a list here, for this kind of screen. Null: the canvas.
  list: NarrowBreakpoint | null;
  // The fields of the selected pane are wanted on screen.
  panel: boolean;
  // The other face of the panel is open: the house, or the gallery of looks. The fields of
  // a pane lie over it. A new object asks for the keyboard to go there (again).
  add: { from: 'house' | 'gallery' } | null;
  // The keyboard goes into the settings of the selected pane. An object, like goTo.
  enter: object | null;
  // What was just added out of the settings of the selected pane, which stays selected. The
  // page steps aside far enough to show both.
  beside: string | null;
  // There is room for the panel beside the canvas, so nothing has to step aside.
  isDocked: boolean;
  // Up to where the page is seen beside the panel, in px of the grid. Null: all of it.
  seenTo: number | null;
  // A pane to bring into view and to give the keyboard. An object, so that the same pane
  // can be asked for twice. `stay`: only into view, the keyboard stays where it is.
  goTo: { id: string; stay?: boolean } | null;
  // Why a key did nothing, on this pane and for a moment.
  refused: { id: string; text: string } | null;
  // Read out by a screen reader. A new object every time, so the same words are said again.
  said: { text: string } | null;
}

const IDLE: CanvasState = {
  busy: null,
  swapping: null,
  adding: false,
  list: null,
  panel: false,
  add: null,
  enter: null,
  beside: null,
  isDocked: false,
  seenTo: null,
  goTo: null,
  refused: null,
  said: null,
};

export const canvasStore = createStore<CanvasState>()(() => IDLE);
export const useCanvas = <T>(select: (state: CanvasState) => T): T => useStore(canvasStore, select);

export const setCanvas = (next: Partial<CanvasState>): void => canvasStore.setState(next);
export const say = (text: string): void => setCanvas({ said: { text } });
export const leaveCanvas = (): void => canvasStore.setState(IDLE);

// Something is held: everything that lies over the canvas makes way.
export const useCanvasBusy = (): boolean => useCanvas((s) => s.busy !== null && s.busy.kind !== 'mark');
