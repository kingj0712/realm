import { useEffect, useRef, type FC, type KeyboardEvent } from 'react';
import { useTouchPx } from '../../components/pane';
import { isWindowOpen } from '../../components/useDialogFocus';
import { useActiveTab, useDashboard, useIsEditing } from '../../state';
import { setCanvas, useCanvas, useCanvasBusy } from '../canvas/canvasStore';
import { useMedia } from '../ui/useMedia';
import { stepBack } from '../useEditorShortcuts';
import { AddFace } from './AddFace';
import { PaneFace } from './PaneFace';

const FIRST_IN_PANE = '.panel--pane .panel__body :is(button, input, select)';
const OUTSIDE = [
  '.pane-over[aria-pressed="true"]',
  '.list-row.is-open .list-row__main',
  '[data-testid="edit-add-tile"]',
];
const IN_HOUSE = ['[data-testid="open-settings"]', '.panel--add [role="searchbox"]'];
// Keys that mean something on the canvas and something else on a button in here.
const CANVAS_KEYS = /^(Arrow|Delete$|Backspace$)/;

// The panel at the right with its two faces: something new, and the pane that is selected
// (visual-language.md 9.5). The second lies over the first, so going back finds the house
// as it was left.
//
// Notes to self:
// - It is no window: the canvas goes on working beside it, and nothing behind it is inert.
// - While something is held it steps aside with a transform and stays in the page. A finger's
//   events belong to the row it came down on.
export const Panel: FC = () => {
  const isEditing = useIsEditing();
  const items = useActiveTab().items;
  const selectedId = useDashboard((s) => s.selectedTileId);
  const wantsPane = useCanvas((s) => s.panel);
  const add = useCanvas((s) => s.add);
  const enter = useCanvas((s) => s.enter);
  const isDocked = useCanvas((s) => s.isDocked);
  const isBusy = useCanvasBusy();
  const root = useRef<HTMLElement | null>(null);
  const selected = items.find((item) => item.id === selectedId);
  const showsPane = isEditing && wantsPane && selected !== undefined;
  const isOpen = isEditing && (showsPane || add !== null);

  // Where the keyboard goes when a face comes or goes with it in the panel: into the new
  // one, back to the card it came from, or out to the pane it was about. A mouse on the
  // canvas has the keyboard there, and it stays there.
  const hadFocus = useRef(false);
  const before = useRef({ isOpen: false, showsPane: false });
  // Below 900px the house covers the page (panel.css). A screen reader read on behind it.
  const isNarrow = useMedia('(max-width: 899px)');
  const covers = isOpen && !showsPane && isNarrow;
  useEffect(() => {
    const own = root.current;
    if (!covers || !own?.parentElement) return;
    const behind = [...own.parentElement.children].filter((el) => el !== own && !el.hasAttribute('inert'));
    behind.forEach((el) => el.toggleAttribute('inert', true));
    return () => behind.forEach((el) => el.toggleAttribute('inert', false));
  }, [covers]);

  const isFinger = useTouchPx() > 32;
  useEffect(() => {
    const was = before.current;
    before.current = { isOpen, showsPane };
    // With a finger the focus goes to the panel and not into a field, which would bring up
    // the keyboard of the screen. Its name is what is read out.
    if (isFinger && isOpen && (was.isOpen !== isOpen || was.showsPane !== showsPane)) {
      hadFocus.current = true;
      root.current
        ?.querySelector<HTMLElement>(showsPane ? '.panel--pane' : '.panel--add')
        ?.focus({ preventScroll: true });
      return;
    }
    if (!hadFocus.current || (was.isOpen === isOpen && was.showsPane === showsPane)) return;
    const page = root.current?.getRootNode() as Document | ShadowRoot | undefined;
    const to = !isOpen ? OUTSIDE : showsPane ? [FIRST_IN_PANE] : IN_HOUSE;
    hadFocus.current = isOpen;
    // One after the other: a list in one selector gives the first on the page, and that is
    // the search field, which brings up the keyboard of a tablet.
    to.map((selector) => page?.querySelector<HTMLElement>(selector))
      .find((el) => el != null)
      ?.focus({ preventScroll: true });
  }, [isOpen, showsPane, isFinger]);
  useEffect(() => {
    if (!enter) return;
    const first = root.current?.querySelector<HTMLElement>(FIRST_IN_PANE);
    first?.focus({ preventScroll: true });
    // The title of a section: what somebody types takes its place.
    if (first instanceof HTMLInputElement) first.select();
  }, [enter]);

  const onKeyDown = (e: KeyboardEvent) => {
    // To React a window that was opened in here is still in here. Its keys are its own.
    if (isWindowOpen()) return;
    if (e.key === 'Escape') {
      if (stepBack()) e.stopPropagation();
      return;
    }
    if (CANVAS_KEYS.test(e.key)) e.stopPropagation();
  };

  return (
    <aside
      ref={root}
      className={`panel-place${isOpen ? '' : ' is-shut'}${isBusy && !isDocked ? ' is-away' : ''}`}
      onKeyDown={onKeyDown}
      onFocus={() => {
        hadFocus.current = true;
      }}
      onBlur={(e) => {
        if (isOpen && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) {
          hadFocus.current = false;
        }
      }}
    >
      {isEditing && add && (
        <section className="panel panel--add" aria-label="Add to the page" tabIndex={-1} inert={showsPane}>
          <AddFace onClose={() => setCanvas({ add: null })} />
        </section>
      )}
      {showsPane && (
        <section
          className="panel panel--pane"
          aria-label="Settings of the pane"
          tabIndex={-1}
          data-testid="pane-panel"
        >
          <PaneFace
            key={selected.id}
            item={selected}
            onBack={add ? () => setCanvas({ panel: false }) : undefined}
            onClose={() => setCanvas({ panel: false, add: null })}
          />
        </section>
      )}
    </aside>
  );
};
