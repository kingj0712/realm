import { useId, type FC, type MouseEvent, type ReactNode } from 'react';
import { mdiClose } from '@mdi/js';
import { Icon } from '../Icon';
import { ModalPortal } from '../ModalPortal';
import { useDialogFocus } from '../useDialogFocus';

interface TileModalProps {
  title: string;
  subtitle?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  pill?: string;
  onClose: () => void;
  children: ReactNode;
}

// Generic modal wrapper used by tiles to show extended detail (history,
// secondary metrics, full forecast, etc.). Close on backdrop click or Esc. The
// keyboard's side of it is in useDialogFocus.
// Rendered via a portal so RGL's grid-item transforms can't trap it.
export const TileModal: FC<TileModalProps> = ({ title, subtitle, size = 'md', pill, onClose, children }) => {
  const { ref, onKeyDown } = useDialogFocus(onClose);
  const titleId = useId();
  const stop = (e: MouseEvent) => e.stopPropagation();

  return (
    <ModalPortal>
      <div className="tile-modal-backdrop" onClick={onClose}>
        <div
          ref={ref}
          className={`tile-modal tile-modal--${size}`}
          onClick={stop}
          onKeyDown={onKeyDown}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
        >
          <div className="tile-modal__head">
            <div className="tile-modal__head-titles">
              <div id={titleId} className="tile-modal__title">
                {title}
              </div>
              {subtitle && <div className="tile-modal__subtitle">{subtitle}</div>}
            </div>
            {pill && <span className="tile-modal__pill">{pill}</span>}
            <button type="button" className="tile-modal__close" onClick={onClose} aria-label="close">
              <Icon path={mdiClose} size={20} />
            </button>
          </div>
          <div className="tile-modal__body">{children}</div>
        </div>
      </div>
    </ModalPortal>
  );
};
