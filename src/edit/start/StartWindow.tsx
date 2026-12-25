import { useEffect, useId, useRef, type FC, type ReactNode } from 'react';
import { mdiClose } from '@mdi/js';
import { Icon } from '../../components/Icon';
import { ModalPortal } from '../../components/ModalPortal';
import { useDialogFocus } from '../../components/useDialogFocus';
import { useMedia } from '../ui/useMedia';

// Where there is no room for two columns (the canvas of edit mode is a list there too).
const NARROW = '(max-width: 899px)';
export const useSteps = (): boolean => useMedia(NARROW);

// What had the focus may be gone when the window closes: the page it was on has panes now.
const AFTERWARDS = ['[data-testid="edit-more"]', '.tab-bar__tab--active .tab-bar__label'];

export type Step = 'choose' | 'look';

interface StartWindowProps {
  title: string;
  // What there is to choose, at the left. On a phone the first step.
  choose: ReactNode;
  // The page it makes. On a phone the second one.
  page: ReactNode;
  // What will be made, in a line.
  makes: string;
  action: string;
  canAct: boolean;
  step: Step;
  onStep: (step: Step) => void;
  onAct: () => void;
  onClose: () => void;
}

// One window for everything that makes whole pages: what goes in at the left, how it comes
// out at the right, and one button that does it. Nothing is made before that.
export const StartWindow: FC<StartWindowProps> = ({
  title,
  choose,
  page,
  makes,
  action,
  canAct,
  step,
  onStep,
  onAct,
  onClose,
}) => {
  const { ref, onKeyDown } = useDialogFocus(onClose, AFTERWARDS);
  const titleId = useId();
  const isSteps = useSteps();
  const shown = useRef(step);
  // The button that went to the next step is gone with the step it was on.
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    if (isSteps) ref.current?.focus({ preventScroll: true });
  }, [step, isSteps, ref]);

  const isLast = !isSteps || step === 'look';
  return (
    <ModalPortal>
      {/* A press beside it does not close it: it is as large as the screen nearly everywhere,
          and somebody may have been ticking for a minute. */}
      <div className="tile-modal-backdrop start-backdrop">
        <div
          ref={ref}
          className="start-window"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          onKeyDown={onKeyDown}
        >
          <header className="start-window__head">
            <h2 id={titleId} className="start-window__title">
              {title}
            </h2>
            <button type="button" className="ed-icon-btn" onClick={onClose} aria-label="Close" title="Close">
              <Icon path={mdiClose} size={20} />
            </button>
          </header>
          <div className="start-window__body">
            {(!isSteps || step === 'choose') && <div className="start-window__choose">{choose}</div>}
            {isLast && <div className="start-window__page">{page}</div>}
          </div>
          <footer className="start-window__foot">
            <p className="start-window__makes" role="status">
              {makes}
            </p>
            {isSteps && step === 'look' ? (
              <button type="button" className="btn" onClick={() => onStep('choose')}>
                Back
              </button>
            ) : (
              <button type="button" className="btn" onClick={onClose}>
                Cancel
              </button>
            )}
            <button
              type="button"
              className="btn btn--primary"
              disabled={!canAct}
              onClick={isLast ? onAct : () => onStep('look')}
              data-testid={isLast ? 'start-create' : 'start-next'}
            >
              {isLast ? action : 'Look at it'}
            </button>
          </footer>
        </div>
      </div>
    </ModalPortal>
  );
};
