import type { ReactNode } from 'react';
import { DAY_MS, useHassEnv } from '../../hass';
import type { HassEntity } from '../../types';
import { ContextLine } from './ContextLine';
import { useMicroFitsWord } from './Hero';
import { StateHistory, hasStateHistory, useStateWindow } from './StateHistory';
import { StateStrip, type StripTone } from './StateStrip';
import { Stats } from './Stats';
import { useHeld } from './clock';
import { isKnownState, quietText, stateStats } from './spells';

interface StoryInput {
  // null while there is nothing to read (display.missing).
  entity: HassEntity | null;
  // The word and the tone for any state of this entity, not only the current
  // one: the history needs those of the others. Unavailable is handled here.
  describe: (state: string) => { text: string; tone: StripTone };
  // The word of the state worth counting: "Open, 24 h: 4 times". Without one
  // (an entity that is not a two-state thing) there is no history, only the
  // time in state.
  activeWord?: string;
  // What to say when nothing happened: "No change", "No alarms".
  quiet: string;
  // The words the hero can show and the px in front of them, as for StateWord.
  // They decide whether a strip fits beside it in a short pane. Leave them out
  // when something else stands there.
  words?: readonly string[];
  lead?: number;
  // One more thing for the line under the hero: "at 86%". Given here and not
  // added by the tile, because the strip beside the hero gives way to the line.
  note?: string;
}

interface Story {
  // "35 min", for the header.
  held: string;
  // "Since 4:32 PM", for the line under the hero.
  line: string;
  // The slots of BaseTile, already left out where there is nothing to say.
  micro?: ReactNode;
  flex?: ReactNode;
  attrs?: ReactNode;
}

const NONE: readonly string[] = [];

// The states nobody has to notice: the quiet word, the bare track. Everything
// else (on, open, unlocked, opening, running) is the bright one.
const REST = new Set([
  'off',
  'closed',
  'locked',
  'disarmed',
  'idle',
  'standby',
  'docked',
  'not_home',
  'below_horizon',
  'none',
]);
export const isRestState = (state: string): boolean => REST.has(state);

// Everything a pane can say about a state besides the word itself: how long it
// has held, when it changed, how often. For a door, a light, a lock, a cover.
//   const story = useStateStory({ ... });
//   <BaseTile meta={story.held} context={<ContextLine>{story.line}</ContextLine>}
//     micro={story.micro} flex={story.flex} attrs={story.attrs} />
export function useStateStory(input: StoryInput): Story {
  const { entity, describe, activeWord, quiet, words = NONE, lead = 0, note } = input;
  const { locale } = useHassEnv();
  // Read at every size, also where no strip is drawn: it is what knows how long
  // the state has really held (useHeld).
  const segments = useStateWindow(entity?.entity_id ?? '');
  const { held, line: since } = useHeld(entity, segments, locale);
  const line = [since, note].filter(Boolean).join(', ');
  const roomBeside = useMicroFitsWord(words, lead, line);

  const story: Story = { held, line };
  if (!entity || activeWord == null) return story;

  const tone = (state: string): StripTone => (isKnownState(state) ? describe(state).tone : 'gap');
  const isActive = (state: string) => tone(state) !== 'rest' && tone(state) !== 'gap';
  const stats = stateStats(segments, isActive, activeWord, locale);
  // Nothing happened: one line instead of a blank bar.
  const silence = quietText(segments, isActive, quiet);
  if (silence) return { ...story, attrs: <ContextLine>{silence}</ContextLine> };
  if (stats.length > 0) story.attrs = <Stats items={stats} />;
  if (!hasStateHistory(segments)) return story;
  if (words.length > 0 && roomBeside) {
    story.micro = <StateStrip segments={segments} windowMs={DAY_MS} tone={tone} />;
  }
  story.flex = (
    <StateHistory segments={segments} tone={tone} word={(state) => describe(state).text} stats={stats} />
  );
  return story;
}
