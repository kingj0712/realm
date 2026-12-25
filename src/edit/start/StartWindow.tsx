import { useEffect, useMemo, useRef, useState, type FC, type ReactNode } from 'react';
import { useTabs } from '../../state';
import { sameJson } from '../../state/sync/content';
import { EditorWindow } from '../ui/EditorWindow';
import { useMedia } from '../ui/useMedia';

// Where there is no room for two columns (the canvas of edit mode is a list there too).
const NARROW = '(max-width: 899px)';
export const useSteps = (): boolean => useMedia(NARROW);

// What had the focus may be gone when the window closes: the page it was on has panes now.
const AFTERWARDS = ['[data-testid="edit-more"]', '.tab-bar__tab--active .tab-bar__label'];

export type Step = 'choose' | 'look';

// Is the dashboard still the one this window was opened on?
//
// Notes to self: outside edit mode a change from another device is shown at once, and on a
// phone nobody sees that behind the window. Two people who set up a new Realm together both
// pressed Create, and everybody had each tab twice.
function useIsAnother(): boolean {
  const tabs = useTabs();
  const [opened] = useState(tabs);
  return useMemo(() => !sameJson(tabs, opened), [tabs, opened]);
}

interface StartWindowProps {
  title: string;
  // What there is to choose, at the left. On a phone the first step.
  choose: ReactNode;
  // The page it makes. On a phone the second one.
  page: ReactNode;
  // What will be made, in a line. Null: nothing is chosen.
  makes: string | null;
  // It is not known yet what there is to choose.
  waits?: string;
  action: string;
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
  waits,
  action,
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
  const isAnother = useIsAnother();
  const says = isAnother
    ? `This dashboard was changed on another device.${makes ? ` This would add ${makes} to it.` : ''}`
    : (makes ?? waits ?? 'Nothing is chosen');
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
            {says}
          </p>
          {/* Back first, also when there is another dashboard by now: "Show it" closes the
              window, and with it goes what was chosen. It is in the first step. */}
          {isSteps && step === 'look' ? (
            <button type="button" className="btn" onClick={() => onStep('choose')}>
              Back
            </button>
          ) : (
            <button type="button" className="btn" onClick={onClose}>
              {isAnother ? 'Show it' : 'Cancel'}
            </button>
          )}
          <button
            type="button"
            className="btn btn--primary"
            disabled={makes === null}
            onClick={isLast ? onAct : () => onStep('look')}
            data-testid={isLast ? 'start-create' : 'start-next'}
          >
            {isAnother ? (isLast ? 'Add these as well' : 'Go on') : isLast ? action : 'Look at it'}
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
