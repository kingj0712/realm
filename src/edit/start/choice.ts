// What somebody ticked in "Build from my home", kept apart from the plan it is about. The
// plan is made again whenever something in the house gets another name, and the ticks have
// to survive that. Pure.
import type { HomePlan, SectionPlan, TabPlan } from '../sections';

export interface Choice {
  // By section and by section and pane. What is not in here is as the plan has it.
  sections: Readonly<Record<string, boolean>>;
  panes: Readonly<Record<string, boolean>>;
}

export const NO_CHOICE: Choice = { sections: {}, panes: {} };

const keyOf = (sectionId: string, paneId: string): string => `${sectionId} / ${paneId}`;

export const chosen = (plan: HomePlan, choice: Choice): HomePlan => ({
  ...plan,
  tabs: plan.tabs.map((tab) => ({
    ...tab,
    sections: tab.sections.map((section) => ({
      ...section,
      checked: choice.sections[section.id] ?? section.checked,
      panes: section.panes.map((pane) => ({
        ...pane,
        checked: choice.panes[keyOf(section.id, pane.id)] ?? pane.checked,
      })),
    })),
  })),
});

export const panesOn = (section: SectionPlan) => section.panes.filter((pane) => pane.checked);

// On the page: ticked, and with something left in it.
export const isOn = (section: SectionPlan): boolean => section.checked && panesOn(section).length > 0;

export const tickPane = (choice: Choice, sectionId: string, paneId: string, on: boolean): Choice => ({
  ...choice,
  panes: { ...choice.panes, [keyOf(sectionId, paneId)]: on },
});

// One section or a whole floor. `sections` as they are now, with the choice in them.
export function tickSections(choice: Choice, sections: readonly SectionPlan[], on: boolean): Choice {
  const panes = { ...choice.panes };
  for (const section of sections) {
    // Every pane was taken out one by one. Ticking the room again means all of it, and
    // not an empty header.
    if (on && panesOn(section).length === 0)
      for (const pane of section.panes) delete panes[keyOf(section.id, pane.id)];
  }
  return {
    sections: { ...choice.sections, ...Object.fromEntries(sections.map(({ id }) => [id, on])) },
    panes,
  };
}

export type Ticked = 'all' | 'some' | 'none';

// The ones a tick for the whole tab is about. What is only offered beside them is not
// missing.
export const usualOf = ({ sections }: TabPlan): SectionPlan[] => {
  const usual = sections.filter((section) => !section.isExtra);
  return usual.length > 0 ? usual : sections;
};

export function tickedOf(tab: TabPlan): Ticked {
  if (!tab.sections.some(isOn)) return 'none';
  return usualOf(tab).every(isOn) ? 'all' : 'some';
}

// ---- few sections ----

// The living room, the kitchen and the heating are one page and not two tabs, when that is
// all somebody wants. From four on a tab each is what they are for.
const FEW = 4;
const tabsOn = ({ tabs }: Pick<HomePlan, 'tabs'>) => tabs.filter((tab) => tab.sections.some(isOn));
export function areFew(plan: HomePlan): boolean {
  const tabs = tabsOn(plan);
  return tabs.length > 1 && tabs.reduce((sum, tab) => sum + tab.sections.filter(isOn).length, 0) < FEW;
}
export function onOneTab(plan: HomePlan): HomePlan {
  const tabs = tabsOn(plan);
  const [first] = tabs;
  if (!first) return plan;
  return { ...plan, tabs: [{ ...first, name: 'Home', sections: tabs.flatMap((tab) => tab.sections) }] };
}

const counted = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

// "3 tabs, 9 sections, 64 panes"
export const madeWords = (tabs: number, sections: number, panes: number): string =>
  [counted(tabs, 'tab'), counted(sections, 'section'), counted(panes, 'pane')].join(', ');

export function planWords({ tabs }: Pick<HomePlan, 'tabs'>): string {
  const on = tabs.map((tab) => tab.sections.filter(isOn));
  const sections = on.flat();
  return madeWords(
    on.filter((of) => of.length > 0).length,
    sections.length,
    sections.reduce((sum, section) => sum + panesOn(section).length, 0),
  );
}

// "Attic", "Attic and Loft", "Attic, Loft and 3 more". For a line, not for a list.
export function someOf(names: readonly string[], most = 4): string {
  if (names.length <= 1) return names.join('');
  const shown = names.length > most ? names.slice(0, most) : names.slice(0, -1);
  const last = names.length > most ? `${names.length - most} more` : names.at(-1);
  return `${shown.join(', ')} and ${last}`;
}
