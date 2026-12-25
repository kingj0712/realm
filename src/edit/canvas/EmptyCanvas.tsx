import type { FC } from 'react';
import { mdiPlus } from '@mdi/js';
import { Icon } from '../../components/Icon';
import { setCanvas, useCanvasBusy } from './canvasStore';

const PLACES = 12;

// A tab with nothing on it, in edit mode: the grid with the place of the first pane, the
// same picture as on the card somebody came from. A sentence at the top and the button it
// was about at the bottom of a black page looked like something had gone wrong.
export const EmptyCanvas: FC = () => {
  // The columns are there while something is held, and where it goes.
  const isBusy = useCanvasBusy();
  return (
    <div className={`empty-page${isBusy ? ' is-away' : ''}`}>
      <button
        type="button"
        className="empty-page__first"
        onClick={() => setCanvas({ add: { from: 'house' }, panel: false })}
      >
        <Icon path={mdiPlus} size={20} />
        Add the first pane
      </button>
      {Array.from({ length: PLACES - 1 }, (_, i) => (
        <span key={i} className="empty-page__place" aria-hidden />
      ))}
    </div>
  );
};
