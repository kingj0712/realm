import { getDashboardStore } from '../../state';
import { offerUndo } from '../canvas/commands';

// Pages were made. The one hint there is stands here, where it is of use: outside edit mode
// a press on a pane opens its details, inside it selects the pane.
export function sayMade(what: string): void {
  const { isEditing } = getDashboardStore().getState();
  offerUndo(`Made ${what}`, isEditing ? undefined : 'Press a pane for its details.');
}
