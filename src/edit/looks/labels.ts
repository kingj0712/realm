// Short names for things that stand in one list, and which readings go into one. Pure.
import type { Thing } from '../../house';
import { interestOf } from './about';

const lastWord = (name: string): string => name.slice(name.lastIndexOf(' ') + 1);
const isPlural = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

// Words at the end that say the same in several rows, and what the pane or the unit says
// anyway: "Flow temperature" and "Return temperature" are "Flow" and "Return", three
// windows under Windows are the rooms they are in.
function withoutTail(names: readonly string[], sameKind: (i: number, k: number) => boolean): string[] {
  const out = [...names];
  for (let turn = 0; turn < 3; turn++) {
    const now = [...out];
    let changed = false;
    now.forEach((name, i) => {
      const word = lastWord(name);
      if (word === name || /\d/.test(word)) return;
      const shared = now.some((other, k) => k !== i && sameKind(i, k) && isPlural(lastWord(other), word));
      if (!shared) return;
      const rest = name.slice(0, -word.length).trim();
      if (rest.length < 2) return;
      out[i] = rest;
      changed = true;
    });
    if (!changed) break;
  }
  return out;
}

const isTwice = (names: readonly string[], i: number): boolean =>
  names.some((name, k) => k !== i && name.toLowerCase() === names[i].toLowerCase());

interface Naming {
  nameOf?: (thing: Thing) => string;
  // Figures have a unit that says what they are. In a list of doors and windows the word
  // may only go when all of them have it.
  figures?: boolean;
}

// Never the same name twice: then the longer one, and in the end Home Assistant's own.
export function labelsFor(
  things: readonly Thing[],
  { nameOf = (t) => t.short, figures = false }: Naming = {},
): string[] {
  const full = things.map(nameOf);
  const all = full.every((name) => isPlural(lastWord(name), lastWord(full[0])));
  const short =
    figures || all
      ? withoutTail(full, (i, k) => !figures || things[i].deviceClass === things[k].deviceClass)
      : full;
  return things.map((thing, i) => (!isTwice(short, i) ? short[i] : !isTwice(full, i) ? full[i] : thing.name));
}

// The most interesting ones first, and not four temperatures when there is a pressure as
// well. Two that are as interesting keep the order they had.
export function mixOf(things: readonly Thing[], most: number): Thing[] {
  const left = [...things];
  const out: Thing[] = [];
  while (out.length < most && left.length > 0) {
    let next = left[0];
    let top = -1;
    for (const thing of left) {
      const others = out.filter((other) => other.deviceClass === thing.deviceClass).length;
      const worth = interestOf(thing) * 0.85 ** others;
      if (worth > top) [next, top] = [thing, worth];
    }
    out.push(next);
    left.splice(left.indexOf(next), 1);
  }
  return out.sort((a, b) => interestOf(b) - interestOf(a) || things.indexOf(a) - things.indexOf(b));
}
