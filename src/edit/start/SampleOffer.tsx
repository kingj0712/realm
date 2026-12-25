import { useSyncExternalStore, type FC } from 'react';
import { useHass } from '../../hass';
import { houseOf } from '../../house';
import { useActiveTab, useCanEdit, useDashboardActions } from '../../state';
import { offerUndo } from '../canvas/commands';
import { fitTemplate } from '../sections';
import { isStillSamples } from './fitted';

// The Showcase in a real house: a page of panes that each say they are a sample. One offer
// over all of them, instead of forty times the same request.
export const SampleOffer: FC = () => {
  const store = useHass();
  const { items } = useActiveTab();
  const canEdit = useCanEdit();
  const { changeItems } = useDashboardActions();
  const isSamples = useSyncExternalStore(
    store.subscribeHouse,
    () => canEdit && store.isLive() && isStillSamples(items, (id) => store.isHiddenSample(id)),
  );
  if (!isSamples) return null;

  const fill = () => {
    const { items: fitted, found, total } = fitTemplate(items, houseOf(store));
    changeItems(() => fitted);
    offerUndo(`${found} of ${total} panes found a device`, 'The others are left out.');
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
