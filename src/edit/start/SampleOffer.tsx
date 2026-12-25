import { useSyncExternalStore, type FC } from 'react';
import { useHass } from '../../hass';
import { houseOf } from '../../house';
import { getDashboardStore, useActiveTab, useCanEdit } from '../../state';
import { offerUndo } from '../canvas/commands';
import { fitTemplate } from '../sections';
import type { LayoutItem } from '../types';
import { isSomebodys, isStillSamples } from './fitted';

const LEFT_OUT = 'The other samples are left out.';

// The Showcase in a real house: a page of panes that each say they are a sample. One offer
// over all of them, instead of forty times the same request.
export const SampleOffer: FC = () => {
  const store = useHass();
  const { items } = useActiveTab();
  const canEdit = useCanEdit();
  const isSamples = useSyncExternalStore(
    store.subscribeHouse,
    () => canEdit && store.isLive() && isStillSamples(items, (id) => store.isHiddenSample(id)),
  );
  if (!isSamples) return null;

  const fill = () => {
    const isSample = (id: string) => store.isHiddenSample(id);
    const { actions, history, isEditing } = getDashboardStore().getState();
    // What somebody has made here in the meantime is not a sample, and is left alone.
    const isMine = (item: LayoutItem) => isSomebodys(item, isSample);
    const { items: fitted, found, total } = fitTemplate(items, houseOf(store), { isMine });
    actions.changeItems(() => fitted);
    // Edit mode keeps one by itself. Here a message of six seconds would be the only way
    // back.
    if (!isEditing) actions.saveSnapshot('Before filling', history.present);
    offerUndo(`${found} of ${total} panes found a device`, found < total ? LEFT_OUT : undefined);
  };
  return (
    <div className="start-offer">
      <p className="start-offer__text">
        This page is an example with sample devices.
        <span> Realm can look for yours and leave out what you do not have.</span>
      </p>
      <button type="button" className="btn btn--primary" onClick={fill}>
        Fill with my devices
      </button>
    </div>
  );
};
