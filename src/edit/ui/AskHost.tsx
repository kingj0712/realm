import { useId, useSyncExternalStore, type FC } from 'react';
import { ignoreHeldKey } from '../../components/pane/heldKey';
import { asking } from './ask';
import { EditorWindow } from './EditorWindow';

// The window for ask(). The focus starts on the answer that changes nothing.
export const AskHost: FC = () => {
  const now = useSyncExternalStore(asking.subscribe, asking.get);
  const textId = useId();
  if (!now) return null;
  return (
    <EditorWindow
      title={now.title}
      size="sm"
      describedBy={textId}
      onClose={() => now.answer(false)}
      foot={
        <>
          <button
            type="button"
            className="btn"
            data-autofocus
            onKeyDown={ignoreHeldKey}
            onClick={() => now.answer(false)}
          >
            {now.no}
          </button>
          <button
            type="button"
            className="btn btn--primary"
            onKeyDown={ignoreHeldKey}
            onClick={() => now.answer(true)}
          >
            {now.yes}
          </button>
        </>
      }
    >
      <p id={textId} className="ed-note">
        {now.text}
      </p>
    </EditorWindow>
  );
};
