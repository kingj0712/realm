import { useId, type FC, type MouseEvent, type ReactNode } from 'react';
import { mdiClose } from '@mdi/js';
import { Icon } from '../../components/Icon';
import { ModalPortal } from '../../components/ModalPortal';
import { ignoreHeldKey } from '../../components/pane/heldKey';
import { useDialogFocus } from '../../components/useDialogFocus';

interface EditorWindowProps {
  title: string;
  subtitle?: string;
  // 'page' is as large as the screen allows, and its content brings its own columns.
  size?: 'sm' | 'md' | 'lg' | 'page';
  // The buttons at the bottom, the one that does it last. A line before them says what
  // that will be.
  foot?: ReactNode;
  // A press beside it does not close it: somebody has been choosing in it for a minute, or
  // has to choose.
  staysOpen?: boolean;
  // The id of the text that says what it is about.
  describedBy?: string;
  // Where the focus goes when what opened it is gone by then. Left out, the button of the
  // menu that most of them are opened from.
  instead?: readonly string[];
  onClose: () => void;
  children: ReactNode;
}

const FROM_MENU = ['[data-testid="edit-more"]', '.shell__edit-toggle'];

// The frame of every window of edit mode: the title and a cross, what it is about, the
// buttons. On the overlay tone, where the details of a pane (TileModal) have the tone of
// the pane they grew out of.
export const EditorWindow: FC<EditorWindowProps> = ({
  title,
  subtitle,
  size = 'md',
  foot,
  staysOpen = false,
  describedBy,
  instead = FROM_MENU,
  onClose,
  children,
}) => {
  const { ref, onKeyDown } = useDialogFocus(onClose, instead, true);
  const titleId = useId();
  const stop = (e: MouseEvent) => e.stopPropagation();
  return (
    <ModalPortal>
      <div
        className={`tile-modal-backdrop ed-window-place--${size}`}
        onClick={staysOpen ? undefined : onClose}
      >
        <div
          ref={ref}
          className={`ed-window ed-window--${size}`}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={describedBy}
          tabIndex={-1}
          onClick={stop}
          // One press is one press: the next row comes under a key that is still held.
          onKeyDownCapture={(e) => (e.target as Element).closest('button') && ignoreHeldKey(e)}
          onKeyDown={onKeyDown}
        >
          <header className="ed-window__head">
            <div className="ed-window__titles">
              <h2 id={titleId} className="ed-window__title">
                {title}
              </h2>
              {subtitle && <p className="ed-window__subtitle">{subtitle}</p>}
            </div>
            <button type="button" className="ed-icon-btn" onClick={onClose} aria-label="Close" title="Close">
              <Icon path={mdiClose} size={20} />
            </button>
          </header>
          <div className="ed-window__body">{children}</div>
          {foot && <footer className="ed-window__foot">{foot}</footer>}
        </div>
      </div>
    </ModalPortal>
  );
};
