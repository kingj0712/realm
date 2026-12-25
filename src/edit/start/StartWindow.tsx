import { useEffect, useRef, type FC, type ReactNode } from 'react';
import { EditorWindow } from '../ui/EditorWindow';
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
  const isSteps = useSteps();
  const shown = useRef(step);
  const body = useRef<HTMLDivElement>(null);
  // The button that went to the next step is gone with the step it was on.
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    if (isSteps) body.current?.closest<HTMLElement>('[role="dialog"]')?.focus({ preventScroll: true });
  }, [step, isSteps]);

  const isLast = !isSteps || step === 'look';
  return (
    <EditorWindow
      title={title}
      size="page"
      staysOpen
      instead={AFTERWARDS}
      onClose={onClose}
      foot={
        <>
          <p className="ed-window__says" role="status">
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
        </>
      }
    >
      <div ref={body} className="start-steps">
        {(!isSteps || step === 'choose') && <div className="start-steps__choose">{choose}</div>}
        {isLast && <div className="start-steps__page">{page}</div>}
      </div>
    </EditorWindow>
  );
};
