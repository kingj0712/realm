import { useEffect, useMemo, useRef, useState, type FC } from 'react';
import { mdiClose, mdiPlus, mdiViewDashboardOutline } from '@mdi/js';
import { Icon } from '../../components/Icon';
import { useHouse } from '../../house';
import { uid } from '../../hass/uid';
import { useDashboardActions } from '../../state';
import { resolveIcon } from '../iconLookup';
import {
  buildHome,
  isUnsorted,
  layOutHome,
  layOutSection,
  type SectionPlan,
  type TabPlan,
} from '../sections';
import { MenuItem, Popover } from '../ui/Popover';
import {
  NO_CHOICE,
  chosen,
  isOn,
  panesOn,
  planWords,
  someOf,
  tickPane,
  tickSections,
  tickedOf,
} from './choice';
import { sayMade } from './made';
import { PageView, fitPage, useWidth } from './PageView';
import { StartWindow, useSteps, type Step } from './StartWindow';

type Tick = (sections: readonly SectionPlan[], on: boolean) => void;

// "Build from my home": the floors and rooms at the left, the pages they make at the right.
// Everything is ticked, so somebody in a hurry presses one button.
export const BuildHome: FC<{ onClose: () => void }> = ({ onClose }) => {
  const house = useHouse();
  const { addTabs } = useDashboardActions();
  const plan = useMemo(() => buildHome(house), [house]);
  const [choice, setChoice] = useState(NO_CHOICE);
  const now = useMemo(() => chosen(plan, choice), [plan, choice]);
  const [step, setStep] = useState<Step>('choose');
  const [open, setOpen] = useState<string | null>(null);
  // The section somebody just asked for. An object, so that it can be asked for twice.
  const [goTo, setGoTo] = useState<{ section: string } | null>(null);
  const isSteps = useSteps();

  const pages = now.tabs.filter((tab) => tickedOf(tab) !== 'none');
  const page = pages.find((tab) => tab.id === open) ?? pages[0];

  const tick: Tick = (sections, on) => {
    setChoice((was) => tickSections(was, sections, on));
    // Nobody sees the page now, and later it begins at its beginning.
    if (isSteps) return;
    const [first] = sections;
    setOpen(now.tabs.find((tab) => tab.sections.includes(first))?.id ?? null);
    if (on) setGoTo({ section: first.id });
  };

  const create = () => {
    const tabs = layOutHome(now, uid);
    addTabs(tabs);
    onClose();
    sayMade(tabs.length === 1 ? `the tab ${tabs[0].name}` : `${tabs.length} tabs`);
  };

  return (
    <StartWindow
      title="Build from my home"
      choose={
        <Rooms
          tabs={now.tabs}
          empty={now.empty.map((area) => area.name)}
          onTick={tick}
          rooms={house.areas.length === 0 ? 'none' : isUnsorted(house) ? 'few' : 'most'}
        />
      }
      page={
        <>
          <div className="ed-tabs start-tabs" role="tablist" aria-label="The tabs it makes">
            {pages.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={tab === page}
                className="ed-tab"
                onClick={() => {
                  setOpen(tab.id);
                  setGoTo(null);
                }}
              >
                {tab.name}
              </button>
            ))}
          </div>
          {page ? (
            <Page
              key={page.id}
              sections={page.sections.filter(isOn)}
              goTo={goTo}
              onTick={(section, pane, on) => setChoice((was) => tickPane(was, section, pane, on))}
            />
          ) : (
            <p className="start-nothing">Nothing is chosen.</p>
          )}
        </>
      }
      makes={pages.length > 0 ? planWords(now) : 'Nothing is chosen'}
      action="Create"
      canAct={pages.length > 0}
      step={step}
      onStep={setStep}
      onAct={create}
      onClose={onClose}
    />
  );
};

// ---- what goes in ----

interface RoomsProps {
  tabs: readonly TabPlan[];
  empty: readonly string[];
  // How much of the house somebody has put in rooms.
  rooms: 'none' | 'few' | 'most';
  onTick: Tick;
}

const Rooms: FC<RoomsProps> = ({ tabs, empty, rooms, onTick }) => (
  <>
    {rooms !== 'most' && (
      <p className="start-note">
        {rooms === 'none' ? 'Home Assistant knows no rooms yet' : 'Most of your devices are in no room yet'},
        so this is sorted by kind. In Home Assistant you make rooms under Settings, Areas, and put the devices
        in them.
      </p>
    )}
    {tabs.map((tab) => (
      <div key={tab.id} className="start-floor" role="group" aria-label={tab.name}>
        <TickRow
          name={tab.name}
          isHead
          ticked={tickedOf(tab)}
          count={tab.sections.filter(isOn).reduce((sum, section) => sum + panesOn(section).length, 0)}
          onTick={(on) => onTick(tab.sections, on)}
        />
        {tab.sections.map((section) => (
          <TickRow
            key={section.id}
            name={section.title}
            ticked={isOn(section) ? 'all' : 'none'}
            count={panesOn(section).length}
            onTick={(on) => onTick([section], on)}
          />
        ))}
      </div>
    ))}
    {empty.length > 0 && <p className="start-note">Nothing to show in {someOf(empty)}.</p>}
  </>
);

interface TickRowProps {
  name: string;
  ticked: 'all' | 'some' | 'none';
  count: number;
  isHead?: boolean;
  onTick: (on: boolean) => void;
}

const TickRow: FC<TickRowProps> = ({ name, ticked, count, isHead, onTick }) => {
  const box = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (box.current) box.current.indeterminate = ticked === 'some';
  }, [ticked]);
  return (
    <label className={`start-tick${isHead ? ' start-tick--head' : ''}${ticked === 'none' ? ' is-off' : ''}`}>
      {/* Some of a floor are ticked: the press means the rest as well. */}
      <input
        ref={box}
        className="ed-box"
        type="checkbox"
        checked={ticked === 'all'}
        onChange={() => onTick(ticked !== 'all')}
      />
      <span className="start-tick__name">{name}</span>
      {count > 0 && (
        <span className="start-tick__count">
          {count}
          <span className="sr-only"> panes</span>
        </span>
      )}
    </label>
  );
};

// ---- how it comes out ----

interface PageProps {
  sections: readonly SectionPlan[];
  goTo: { section: string } | null;
  onTick: (sectionId: string, paneId: string, on: boolean) => void;
}

const Page: FC<PageProps> = ({ sections, goTo, onTick }) => {
  const [ref, box] = useWidth();
  // On a phone the page of the phone, in 12 columns nobody could read a word.
  const { width, scale } = fitPage(box, useSteps() ? Math.max(box, 360) : undefined);

  // Also when the page has just been opened for it: then there is nothing on it before its
  // width is known.
  const isDrawn = box > 0;
  useEffect(() => {
    if (!goTo || !isDrawn) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    ref.current
      ?.querySelector(`[data-section="${CSS.escape(goTo.section)}"]`)
      ?.scrollIntoView({ block: 'nearest', behavior: calm ? 'instant' : 'smooth' });
  }, [goTo, isDrawn, ref]);

  return (
    <div ref={ref} className="start-page">
      <p className="start-hint">Press a pane to leave it out.</p>
      {isDrawn &&
        sections.map((section) => (
          <Section key={section.id} section={section} width={width} scale={scale} onTick={onTick} />
        ))}
    </div>
  );
};

interface SectionProps {
  section: SectionPlan;
  width: number;
  scale: number;
  onTick: PageProps['onTick'];
}

const Section: FC<SectionProps> = ({ section, width, scale, onTick }) => {
  const { id, title, panes } = section;
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const more = useRef<HTMLButtonElement | null>(null);
  const on = panesOn(section);
  const left = panes.length - on.length;
  // Without the header, which stands here at its true size: smaller than this nobody
  // reads it. The same ids every time, so a pane that stays glides to its new place.
  const ids = ['header', ...on.map((pane) => pane.id)];
  const [{ h }, ...items] = layOutSection(section, () => ids.shift()!);
  const placed = items.map((item) => ({ ...item, y: item.y - h }));
  const nameOf = (paneId: string) => panes.find((pane) => pane.id === paneId)?.name ?? '';

  return (
    <section className="start-section" data-section={id} aria-label={title}>
      <div className="start-section__head">
        <h3 className="start-section__title">{title}</h3>
        {(left > 0 || anchor) && (
          <button
            ref={more}
            type="button"
            className="start-more"
            aria-haspopup="dialog"
            aria-expanded={anchor !== null}
            aria-label={`${left} more for ${title}`}
            onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}
          >
            <Icon path={mdiPlus} size={16} />
            {left} more
          </button>
        )}
      </div>
      <PageView
        items={placed}
        width={width}
        scale={scale}
        over={(item) => (
          <button
            type="button"
            className="start-pane"
            aria-label={`Leave out ${nameOf(item.id)}`}
            onClick={() => {
              onTick(id, item.id, false);
              // This one is gone in a moment, and there is the way back.
              requestAnimationFrame(() => more.current?.focus({ preventScroll: true }));
            }}
          >
            <span className="start-pane__mark">
              <Icon path={mdiClose} size={16} />
              Leave out
            </span>
          </button>
        )}
      />
      {anchor && (
        <Popover label={`Panes of ${title}`} anchor={anchor} align="end" onClose={() => setAnchor(null)}>
          {panes.map((pane) => (
            <MenuItem
              key={pane.id}
              stay
              checked={pane.checked}
              icon={resolveIcon(pane.props.icon as string) ?? mdiViewDashboardOutline}
              note={pane.look.name === pane.name ? undefined : pane.look.name}
              onSelect={() => onTick(id, pane.id, !pane.checked)}
            >
              {pane.name}
            </MenuItem>
          ))}
        </Popover>
      )}
    </section>
  );
};
