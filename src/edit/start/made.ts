import type { House } from '../../house';
import { isSampled } from '../../house';
import { getDashboardStore, isUntouchedShowcase } from '../../state';
import { offerUndo } from '../canvas/commands';
import type { LayoutItem } from '../types';

// The pages somebody chose, as one step. In a real house they take the place of the page
// of samples as well, if nobody has done anything with that.
export const makeTabs = (tabs: ReadonlyArray<{ name: string; items: LayoutItem[] }>, house: House): void =>
  getDashboardStore()
    .getState()
    .actions.addTabs(tabs, isSampled(house) ? undefined : isUntouchedShowcase);

// Pages were made. The one hint there is stands here, where it is of use: outside edit mode
// a press on a pane opens its details, inside it selects the pane.
export function sayMade(what: string): void {
  const { isEditing } = getDashboardStore().getState();
  offerUndo(`Made ${what}`, isEditing ? undefined : 'Press a pane for its details.');
}
