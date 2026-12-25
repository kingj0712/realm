import { useCallback, useEffect, useMemo, useRef, useState, type FC, type ReactNode } from 'react';
import { mdiClose, mdiPlus, mdiViewDashboardOutline } from '@mdi/js';
import { Icon } from '../../components/Icon';
import { uid } from '../../hass/uid';
import { resolveIcon } from '../iconLookup';
import {
  isUnsorted,
  layOutHome,
  layOutSection,
  type HomePlan,
  type SectionPlan,
  type TabPlan,
} from '../sections';
import { MenuItem, Popover } from '../ui/Popover';
import {
  NO_CHOICE,
  areFew,
  chosen,
  isOn,
  onOneTab,
  panesOn,
  planWords,
  someOf,
  tickPane,
  tickSections,
  tickedOf,
  usualOf,
} from './choice';
import { createHere, useIsHere, type Here } from './here';
import { hasPlan, planOfHome } from './homePlan';
import { makeTabs, sayMade } from './made';
import { PageView, fitPage, useWidth } from './PageView';
import { StartWindow, useSteps, type Step } from './StartWindow';
import { useCalmHouse } from './useCalmHouse';

const LOOKING = 'Looking through your home';
const NOT_YET: HomePlan = { tabs: [], empty: [] };

type Tick = (sections: readonly SectionPlan[], on: boolean) => void;

// "Build from my home": the floors and rooms at the left, the pages they make at the right.
// Everything is ticked, so somebody in a hurry presses one button.
export const BuildHome: FC<{ onClose: () => void }> = ({ onClose }) => {
  const house = useCalmHouse();
  // The window first, and then what takes a while: a press that shows nothing for a second is
  // pressed again.
  const [isRead, setIsRead] = useState(() => hasPlan(house));
  useEffect(() => {
    if (isRead) return;
    let timer = 0;
    const frame = requestAnimationFrame(() => (timer = window.setTimeout(() => setIsRead(true))));
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [isRead]);
  const plan = useMemo(() => (isRead ? planOfHome(house) : NOT_YET), [house, isRead]);
  const [choice, setChoice] = useState(NO_CHOICE);
  const now = useMemo(() => chosen(plan, choice), [plan, choice]);
  const [step, setStep] = useState<Step>('choose');
  const [open, setOpen] = useState<string | null>(null);
  // The section somebody just asked for. An object, so that it can be asked for twice.
  const [goTo, setGoTo] = useState<{ section: string } | null>(null);
  const isSteps = useSteps();
  const [here] = useState(createHere);

  // Two rooms on two floors are two tabs with a section each, and somebody may want one.
  const [wantsOne, setWantsOne] = useState(false);
  const areTheyFew = areFew(now);
  const made = wantsOne && areTheyFew ? onOneTab(now) : now;
  const pages = made.tabs.filter((tab) => tickedOf(tab) !== 'none');
  const page = pages.find((tab) => tab.id === open) ?? pages[0];

  const tick: Tick = (sections, on) => {
    setChoice((was) => tickSections(was, sections, on));
    // Nobody sees the page now, and later it begins at its beginning.
    if (isSteps) return;
    const [first] = sections;
    setOpen(now.tabs.find((tab) => tab.sections.includes(first))?.id ?? null);
    if (on) setGoTo({ section: first.id });
  };
  // Its name goes to it. One that is not there yet has to come first.
  const show = (section: SectionPlan) => {
    if (!isOn(section)) return tick([section], true);
    setOpen(now.tabs.find((tab) => tab.sections.includes(section))?.id ?? null);
    setGoTo({ section: section.id });
  };
  const sections = now.tabs.flatMap((tab) => tab.sections);

  const create = () => {
    const tabs = layOutHome(made, uid);
    makeTabs(tabs, house);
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
          onShow={isSteps ? undefined : show}
          onNothing={() => setChoice((was) => tickSections(was, sections, false))}
          onUsual={choice === NO_CHOICE ? undefined : () => setChoice(NO_CHOICE)}
          here={here}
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
              here={here}
              foot={
                areTheyFew && (
                  <button type="button" className="ed-link" onClick={() => setWantsOne(!wantsOne)}>
                    {wantsOne ? 'A tab for each floor' : 'All on one tab'}
                  </button>
                )
              }
              onTick={(section, pane, on) => setChoice((was) => tickPane(was, section, pane, on))}
            />
          ) : (
            <p className="start-nothing">{isRead ? 'Nothing is chosen.' : LOOKING}</p>
          )}
        </>
      }
      makes={pages.length > 0 ? planWords(made) : null}
      waits={isRead ? undefined : LOOKING}
      action="Create"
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
  // Left out where the page is not beside the list.
  onShow?: (section: SectionPlan) => void;
  onNothing: () => void;
  // Left out as long as everything is as it was suggested.
  onUsual?: () => void;
  here: Here;
}

const Rooms: FC<RoomsProps> = ({ tabs, empty, rooms, onTick, onShow, onNothing, onUsual, here }) => (
  <>
    {/* Somebody who wants three rooms of eleven does not take out eight. */}
    <div className="start-all">
      <button type="button" className="ed-link" disabled={!onUsual} onClick={onUsual}>
        As suggested
      </button>
      <button
        type="button"
        className="ed-link"
        disabled={tabs.every((tab) => tickedOf(tab) === 'none')}
        onClick={onNothing}
      >
        Nothing
      </button>
    </div>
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
          onTick={(on) => onTick(on ? usualOf(tab) : tab.sections, on)}
          onShow={onShow && (() => onShow(tab.sections.find(isOn) ?? tab.sections[0]))}
          here={here}
        />
        {tab.sections.map((section) => (
          <TickRow
            key={section.id}
            name={section.title}
            ticked={isOn(section) ? 'all' : 'none'}
            count={panesOn(section).length}
            onTick={(on) => onTick([section], on)}
            onShow={onShow && (() => onShow(section))}
            section={section.id}
            here={here}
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
  // A press on the name goes there. Without one all of the row is the box.
  onShow?: () => void;
  section?: string;
  here: Here;
}

const TickRow: FC<TickRowProps> = ({ name, ticked, count, isHead, onTick, onShow, section, here }) => {
  const isHere = useIsHere(here, section);
  const box = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (box.current) box.current.indeterminate = ticked === 'some';
  }, [ticked]);
  const cls = ['start-tick'];
  if (isHead) cls.push('start-tick--head');
  if (ticked === 'none') cls.push('is-off');
  if (isHere) cls.push('is-here');
  const input = (
    // Some of a floor are ticked: the press means the rest as well.
    <input
      ref={box}
      className="ed-box"
      type="checkbox"
      aria-label={onShow && name}
      checked={ticked === 'all'}
      onChange={() => onTick(ticked !== 'all')}
    />
  );
  const amount = count > 0 && (
    <span className="start-tick__count">
      {count}
      <span className="sr-only"> panes</span>
    </span>
  );
  if (!onShow) {
    return (
      <label className={cls.join(' ')}>
        {input}
        <span className="start-tick__name">{name}</span>
        {amount}
      </label>
    );
  }
  return (
    <div className={cls.join(' ')}>
      <label className="start-tick__box">{input}</label>
      <button
        type="button"
        className="start-tick__go"
        aria-current={isHere || undefined}
        title={`Show ${name}`}
        onClick={onShow}
      >
        <span className="start-tick__name">{name}</span>
        {amount}
      </button>
    </div>
  );
};

// ---- how it comes out ----

interface PageProps {
  sections: readonly SectionPlan[];
  goTo: { section: string } | null;
  here: Here;
  // Under the last section.
  foot: ReactNode;
  onTick: (sectionId: string, paneId: string, on: boolean) => void;
}

// How far down the page a section has to have come to be the one that is looked at.
const READ_PX = 120;

const Page: FC<PageProps> = ({ sections, goTo, here, foot, onTick }) => {
  const [ref, box] = useWidth();
  // On a phone the page of the phone, in 12 columns nobody could read a word.
  const { width, scale } = fitPage(box, useSteps() ? Math.max(box, 360) : undefined);

  // Also when the page has just been opened for it: then there is nothing on it before its
  // width is known.
  const isDrawn = box > 0;
  // The one that was asked for is the one that is looked at, also where the page ends before
  // it gets to the top. Until somebody scrolls.
  const asked = useRef<string | null>(null);
  const letGo = () => {
    asked.current = null;
  };
  useEffect(() => {
    if (!goTo || !isDrawn) return;
    asked.current = goTo.section;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    ref.current
      ?.querySelector(`[data-section="${CSS.escape(goTo.section)}"]`)
      ?.scrollIntoView({ block: 'start', behavior: calm ? 'instant' : 'smooth' });
  }, [goTo, isDrawn, ref]);

  const look = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const all = [...el.querySelectorAll<HTMLElement>('[data-section]')];
    const top = el.getBoundingClientRect().top + READ_PX;
    const isAtEnd = el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 2;
    const read = all.filter((one) => one.getBoundingClientRect().top <= top).at(-1) ?? all[0];
    const own = all.find((one) => one.dataset.section === asked.current);
    here.set((own ?? (isAtEnd ? all.at(-1) : read))?.dataset.section ?? null);
  }, [here, ref]);
  useEffect(look);
  useEffect(() => () => here.set(null), [here]);

  return (
    <div
      ref={ref}
      className="start-page"
      onScroll={look}
      onWheel={letGo}
      onTouchMove={letGo}
      onPointerDown={letGo}
    >
      <p className="start-hint">Press a pane to leave it out.</p>
      {isDrawn &&
        sections.map((section) => (
          <Section key={section.id} section={section} width={width} scale={scale} onTick={onTick} />
        ))}
      {foot && <p className="start-foot">{foot}</p>}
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
