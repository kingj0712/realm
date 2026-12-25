import { useEffect, useRef, type FC } from 'react';
import { mdiClose } from '@mdi/js';
import { Icon } from '../../components/Icon';
import { useTouchPx } from '../../components/pane';
import { setCanvas, useCanvas } from '../canvas/canvasStore';
import { Gallery } from './Gallery';
import { HouseTree, type HouseTreeHandle } from './HouseTree';
import { SelectedCard } from './SelectedCard';

const TABS = [
  { from: 'house', label: 'My home' },
  { from: 'gallery', label: 'Gallery' },
] as const;

// Something new for the page: out of the house, or by what it should look like.
export const AddFace: FC<{ onClose: () => void }> = ({ onClose }) => {
  const add = useCanvas((s) => s.add);
  const isCoarse = useTouchPx() > 32;
  const tree = useRef<HouseTreeHandle | null>(null);
  const from = add?.from ?? 'house';

  // Whoever opened it wants to type, except with a finger: then the keyboard of the screen
  // would cover the half of the list.
  useEffect(() => {
    if (add?.from === 'house' && !isCoarse) tree.current?.focusSearch();
  }, [add, isCoarse]);

  return (
    <>
      <header className="panel__head">
        <div className="ed-tabs panel__tabs" role="tablist" aria-label="Add from">
          {TABS.map((tab) => (
            <button
              key={tab.from}
              type="button"
              role="tab"
              aria-selected={tab.from === from}
              className="ed-tab"
              onClick={() => setCanvas({ add: { from: tab.from } })}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <button type="button" className="ed-icon-btn" onClick={onClose} aria-label="Close">
          <Icon path={mdiClose} size={20} />
        </button>
      </header>
      {from === 'house' ? <HouseTree ref={tree} /> : <Gallery />}
      <SelectedCard />
    </>
  );
};
