import { useContext, type FC } from 'react';
import { usePaneSize, usePaneValue } from '../../layout/PaneContext';
import { isTightUnit } from '../../format/value';
import { Digits } from './Digits';
import { paneSizeFor } from '../../layout/paneSize';
import {
  fitForms,
  fitVocabulary,
  fitsBeside,
  heroRoom,
  microFits,
  numeralWidth,
  wordWidth,
  type Rung,
} from './fit';
import { LeadContext } from './leadContext';

const DEGREES = new Set(['\u00b0', '\u00b0F', '\u00b0C']);

// How the unit sits: percent touches the number, degrees hang from its cap
// line the way a thermostat prints them, everything else is on the baseline.
function unitClasses(unit: string): string {
  if (DEGREES.has(unit)) return 'unit unit--deg';
  return isTightUnit(unit) ? 'unit unit--tight' : 'unit';
}

interface HeroProps {
  // Already formatted (format/value.ts). Digits only: a word is a <StateWord>.
  value: string;
  // The same number written shorter, for a pane it does not fit in even at the
  // smallest step (Reading.shorter).
  shorter?: readonly string[];
  unit?: string;
  // The value is the last one known, not a live one.
  muted?: boolean;
  // The value is what the operator asks for: under a finger on a slider, or on
  // its way to the device. In the operator's color until the device agrees.
  requested?: boolean;
  // Px in front of the number in the same row: a lamp and its gap.
  lead?: number;
}

// The pane's one big number. Goes in BaseTile's `primary` slot, which gives it
// the shared baseline. It takes the step of the pane's height (32, 44 or 56)
// and drops whole steps when it does not fit.
export const Hero: FC<HeroProps> = ({
  value,
  shorter = [],
  unit = '',
  muted = false,
  requested = false,
  lead = 0,
}) => {
  const place = useContext(LeadContext);
  const { h } = usePaneSize();
  const forms = [value, ...shorter];
  // One string, so a resize re-renders the number only when the answer changes.
  const answer = usePaneValue((box) => {
    const { form, rung } = fitForms(forms, unit, heroRoom(box, place) - lead, h);
    return `${form}|${rung}`;
  });
  const [form, rung] = answer.split('|') as [string, Rung];
  const text = forms[Number(form)];
  return (
    <span
      className={`hero hero--${rung}${muted ? ' hero--muted' : ''}${requested ? ' is-requested' : ''}`}
      title={text === value ? undefined : value}
    >
      <span className="hero__num">
        <Digits>{text}</Digits>
      </span>
      {unit && <span className={unitClasses(unit)}>{unit}</span>}
    </span>
  );
};

// Is there room for a trend beside this number, and beside the text of the line
// under it, in a short pane? The tile asks before it passes `micro`. Leave `line`
// out when that is a range strip, which takes any width.
export function useMicroFits(value: string, unit: string = '', line: string = ''): boolean {
  return usePaneValue((box) => microFits(box, numeralWidth(value.length, unit, 'short', 'short'), line));
}

// The px of a small dial or ring beside a short pane's number, and whether it fits there.
// One rule for both: at one width of the screen the battery kept its ring while the
// gauge next to it lost its dial.
export const SMALL_DIAL = 62;
export function useDialFits(value: string, unit: string = '', line: string = ''): boolean {
  return usePaneValue((box) => {
    const { cls, w } = paneSizeFor(box.w, box.h);
    const hero = numeralWidth(value.length, unit, 'short', 'short');
    return cls === 'S' && w !== 'narrow' && fitsBeside(box, hero, SMALL_DIAL, line);
  });
}

interface StateWordProps {
  // Natural case; the capitals are CSS.
  text: string;
  // Every word this pane can show (Open and Closed). The size is chosen once,
  // from the longest, so the word does not change size when the state does.
  words?: readonly string[];
  // The state worth noticing: on, open, running. Rest is a step quieter.
  active?: boolean;
  // A second, shorter vocabulary (Leak for Leak detected), used when it gets to
  // be bigger than the first one.
  short?: { text: string; words?: readonly string[] };
  // Px in front of the word in the same row: a lamp and its gap.
  lead?: number;
}

// The pane's one big word: OPEN, CLEAR, RUNNING.
export const StateWord: FC<StateWordProps> = ({ text, words, active = false, short, lead = 0 }) => {
  const place = useContext(LeadContext);
  const { h, w } = usePaneSize();
  // Short panes in the halves of a phone have one size of word, the one HIGH WATER
  // fits in. Each fitted by itself, a garage that is CLOSED stood in 24px over a LEAK
  // in 20.
  const from = h === 'short' && w === 'narrow' ? 'min' : h;
  const set = [text, ...(words ?? [])];
  const shortSet = short ? [short.text, ...(short.words ?? [])] : [];
  // One string, so a resize re-renders the word only when the answer changes.
  const answer = usePaneValue((box) => {
    const { rung, form } = fitVocabulary(set, shortSet, heroRoom(box, place) - lead, from);
    return `${rung}|${form}`;
  });
  const [rung, form] = answer.split('|');
  return (
    <span className={`hero-word hero-word--${rung}${active ? ' is-active' : ''}`} title={text}>
      {form === 'short' && short ? short.text : text}
    </span>
  );
};

// Is there room for a history strip beside this word in a short pane?
// Give it every word of the pane, like StateWord, or the strip comes and goes (and
// takes a step of type with it) as the door opens and closes.
export function useMicroFitsWord(words: readonly string[], lead: number = 0, line: string = ''): boolean {
  const widest = Math.max(0, ...words.map((word) => wordWidth(word, 'short')));
  return usePaneValue((box) => microFits(box, widest + lead, line));
}
