import { useSyncExternalStore, type FC } from 'react';
import { TileModal } from '../../components/tiles/TileModal';
import { ignoreHeldKey } from '../../components/pane/heldKey';
import { asking } from './ask';

// The window for ask(). The focus starts on the answer that changes nothing.
export const AskHost: FC = () => {
  const now = useSyncExternalStore(asking.subscribe, asking.get);
  if (!now) return null;
  return (
    <TileModal title={now.title} size="sm" onClose={() => now.answer(false)}>
      <div className="ed-ask" onKeyDown={ignoreHeldKey}>
        <p className="ed-ask__text">{now.text}</p>
        <div className="ed-actions">
          <button type="button" className="btn" data-autofocus onClick={() => now.answer(false)}>
            {now.no}
          </button>
          <button type="button" className="btn btn--primary" onClick={() => now.answer(true)}>
            {now.yes}
          </button>
        </div>
      </div>
    </TileModal>
  );
};
