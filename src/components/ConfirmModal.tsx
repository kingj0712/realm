import { useState, type FC, type FormEvent } from 'react';
import { TileModal } from './tiles/TileModal';

interface ConfirmModalProps {
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  // Style hint: 'caution' uses warn accents (default), 'danger' uses alarm reds.
  tone?: 'caution' | 'danger';
  // It also needs a code (a lock, an alarm panel). The field may stay empty: Home
  // Assistant can have the code saved, and there is no way to tell from here.
  askCode?: boolean;
  onConfirm: (code: string | undefined) => void;
  onCancel: () => void;
}

// Lightweight confirmation modal for consequential actions: garage doors,
// locks, remote start, etc. Avoids `window.confirm` because that pops up
// outside the panel's shadow root and breaks the SCADA aesthetic.
export const ConfirmModal: FC<ConfirmModalProps> = ({
  title = 'Confirm action',
  message,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  tone = 'caution',
  askCode = false,
  onConfirm,
  onCancel,
}) => {
  const [code, setCode] = useState('');
  const confirm = (e: FormEvent) => {
    e.preventDefault();
    onConfirm(code || undefined);
  };
  return (
    <TileModal title={title} onClose={onCancel} size="sm">
      <form className="confirm-modal" onSubmit={confirm}>
        <div className="confirm-modal__msg">{message}</div>
        {askCode && (
          <label className="confirm-modal__code">
            <span>Code</span>
            <input
              type="password"
              autoComplete="off"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              data-autofocus
            />
            <small>Leave it empty when the code is saved in Home Assistant.</small>
          </label>
        )}
        <div className="confirm-modal__actions">
          <button type="button" className="confirm-modal__btn" onClick={onCancel}>
            {cancelText}
          </button>
          <button
            type="submit"
            className={`confirm-modal__btn confirm-modal__btn--${tone}`}
            data-autofocus={askCode ? undefined : true}
          >
            {confirmText}
          </button>
        </div>
      </form>
    </TileModal>
  );
};
