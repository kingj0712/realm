// Who is home, for the pane of one person and the list of all of them. Pure but
// for the hook at the end.
import type { PaneBox } from '../../layout/paneSize';
import { paneSizeFor } from '../../layout/paneSize';
import {
  DAY_MS,
  HOUR_MS,
  useEntities,
  useClassifier,
  useHassEnv,
  useStateHistories,
  type HassEnv,
  type StateSegment,
} from '../../hass';
import type { FormatLocale } from '../../format/locale';
import { stateText } from '../../format/stateText';
import { formatAge, formatElapsed, formatSince } from '../../format/time';
import type { HassEntity } from '../../types';
import {
  amountStat,
  heldSince,
  isKnownState,
  lastStretch,
  tallyStates,
  useAges,
  type Stat,
  type StripTone,
} from '../pane';
import { FRAME, GROUP_GAP, INSET_X, NUMERAL_PX, roomUnderLead, columnsAtL, stripsFit } from '../pane/fit';
import { columnsThatFit } from '../pane/rows';
import type { ListItem } from './statusList';

export const HOME = 'home';

// Home, Away, or the name of the zone the way its owner wrote it. Some trackers
// write "away" where Home Assistant writes not_home.
export function placeWord(entity: HassEntity, state: string, env: HassEnv): string {
  const said = state === 'away' ? 'not_home' : state;
  return stateText(
    { ...entity, state: said },
    { formatEntityState: env.formatEntityState, language: env.locale?.language },
  ).text;
}

export const pictureOf = (entity: HassEntity | null): string | undefined => {
  const picture = entity?.attributes.entity_picture;
  return typeof picture === 'string' && picture !== '' ? picture : undefined;
};

// Time at home is what gets drawn. Everywhere else is the bare track.
export const placeTone = (state: string): StripTone =>
  state === HOME ? 'active' : isKnownState(state) ? 'rest' : 'gap';

// A sum of hours or days, rounded and not cut off: five days less a minute is 5.
// Give it to formatElapsed.
export function roundSpan(ms: number): number {
  const unit = ms < HOUR_MS ? 1 : ms < 23.5 * HOUR_MS ? HOUR_MS : DAY_MS;
  return Math.round(ms / unit) * unit;
}

// "Home, 24 h: 19 h" and "Went out: 2 times", from the last `days` of the history.
// Empty when part of that is unknown, and when the person never moved: the line
// under the hero says since when.
export function homeStats(
  segments: readonly StateSegment[],
  locale?: FormatLocale,
  days: number = 1,
): Stat[] {
  const span = lastStretch(segments, days * DAY_MS);
  const tally = tallyStates(span, (s) => s === HOME);
  if (tally.knownMs < days * DAY_MS * 0.9) return [];
  if (tally.activeMs === 0 || tally.activeMs === tally.knownMs) return [];
  const known = span.filter((s) => isKnownState(s.state));
  const outings = known.filter((s, i) => i > 0 && s.state !== HOME && known[i - 1].state === HOME).length;
  const window = days === 1 ? '24 h' : `${days} d`;
  // Out for half an hour is 23 h at home, not "1 d" of 24 h.
  const spent = days === 1 ? Math.min(tally.activeMs, 23 * HOUR_MS) : tally.activeMs;
  const stats = [amountStat(`Home, ${window}`, formatElapsed(roundSpan(spent), { locale }))];
  if (outings > 0) stats.push(amountStat('Went out', `${outings} ${outings === 1 ? 'time' : 'times'}`));
  return stats;
}

// Has this person been in one place for the whole last day?
export const stayedPut = (segments: readonly StateSegment[]): boolean =>
  new Set(
    lastStretch(segments, DAY_MS)
      .map((s) => s.state)
      .filter(isKnownState),
  ).size < 2;

export interface Person extends ListItem {
  home: boolean;
  picture?: string;
  segments: readonly StateSegment[];
  // "since 4:32 PM", or "for over 24 h" when nobody knows. Empty for no reading.
  when: string;
}

// The last thing that happened, as a person would say it: "User 1 came home 5:20
// PM". Empty when it is not known who that was. `short` for a narrow pane and
// something that was not today: "User 1 came home 14 h ago".
export function lastMove(
  people: readonly Person[],
  locale?: FormatLocale,
  { short = false }: { short?: boolean } = {},
): string {
  const moved = people.filter((p) => p.since != null && !p.unknown);
  if (moved.length === 0) return '';
  const last = moved.reduce((a, b) => (b.since! > a.since! ? b : a));
  const when = short ? formatAge(last.since!, { locale }) : formatSince(last.since!, { locale });
  if (last.home) return `${last.name} came home ${when}`;
  if (last.word === last.words.rest) return `${last.name} left ${when}`;
  return `${last.name} at ${last.word} ${
    short ? `for ${formatElapsed(Date.now() - last.since!, { locale })}` : `since ${when}`
  }`;
}

export interface PeoplePlan {
  // Faces with a name under them, cards side by side, or one row each.
  look: 'faces' | 'cards' | 'rows';
  // The summary as the hero, and a line under it. Without them the header says it.
  hero: boolean;
  context: boolean;
  rowPx: number;
  // The last day of everybody: in the row, under it, or not at all.
  strip: 'middle' | 'below' | 'none';
}

const AXIS = 16;
export const CARD_PX = 140;

// The same order as a status list: everybody first, then the summary, then the
// strips. A row of 40 has the time under the name, one of 32 beside it.
export function planPeople(box: PaneBox, count: number, known: boolean): string {
  const history = known && stripsFit(box);
  const { cls, h, w } = paneSizeFor(box.w, box.h);
  const plan = (
    look: PeoplePlan['look'],
    head: 'full' | 'hero' | 'none',
    rowPx: number,
    strip: PeoplePlan['strip'] = 'none',
  ) => `${look}|${head}|${rowPx}|${strip}`;
  const across = columnsThatFit(box.w - 2 * INSET_X, CARD_PX, 32);
  if (cls === 'S') return plan(w !== 'narrow' && count <= across ? 'cards' : 'faces', 'none', 64);
  if (cls === 'W') return count <= across ? plan('cards', 'none', 64) : plan('rows', 'none', 32);

  const body = box.h - FRAME;
  if (cls === 'L') {
    if (history && count * 40 + AXIS <= body) return plan('rows', 'full', 40, 'middle');
    if (history && count * 32 + AXIS <= body) return plan('rows', 'full', 32, 'middle');
    return plan('rows', 'full', Math.ceil(count / columnsAtL(box)) * 40 <= body ? 40 : 32);
  }
  const under = roomUnderLead(box);
  const bare = body - NUMERAL_PX[h] - GROUP_GAP;
  if (cls === 'T' && history && count * 48 + AXIS <= under) return plan('rows', 'full', 48, 'below');
  if (cls === 'XL' && history && count * 40 + AXIS <= under) return plan('rows', 'full', 40, 'middle');
  if (cls === 'XL' && history && count * 32 + AXIS <= bare) return plan('rows', 'hero', 32, 'middle');
  if (count * 40 <= under) return plan('rows', 'full', 40);
  if (count * 32 <= under) return plan('rows', 'full', 32);
  if (count * 32 <= bare) return plan('rows', 'hero', 32);
  return plan('rows', 'none', count * 40 <= body ? 40 : 32);
}

export function readPeoplePlan(text: string): PeoplePlan {
  const [look, head, rowPx, strip] = text.split('|');
  return {
    look: look as PeoplePlan['look'],
    hero: head !== 'none',
    context: head === 'full',
    rowPx: Number(rowPx),
    strip: strip as PeoplePlan['strip'],
  };
}

export function usePeople(ids: readonly string[]): Person[] {
  const classify = useClassifier();
  const env = useHassEnv();
  const entities = useEntities(ids);
  // The history is also what tells a homecoming from Home Assistant starting up.
  const histories = useStateHistories(ids, DAY_MS);
  const held = entities.map((entity, i) => {
    const changed = entity ? Date.parse(entity.last_changed) : NaN;
    return Number.isFinite(changed) ? heldSince(entity!.state, changed, histories[i]) : null;
  });
  const ages = useAges(held, env.locale);

  return ids.map((entityId, i): Person => {
    const entity = entities[i];
    const { missing } = classify(entityId, entity);
    const friendly = entity?.attributes.friendly_name;
    const known = !missing && entity != null;
    const since = known && held[i] && !held[i].atLeast ? held[i].since : null;
    return {
      id: `${i}|${entityId}`,
      name: typeof friendly === 'string' && friendly ? friendly : entityId.replace(/^person\./, ''),
      word: known ? placeWord(entity, entity.state, env) : (missing?.pill ?? 'Unknown'),
      words: entity
        ? { active: placeWord(entity, HOME, env), rest: placeWord(entity, 'not_home', env) }
        : { active: 'Home', rest: 'Away' },
      active: known && entity.state === HOME,
      home: known && entity.state === HOME,
      unknown: !known,
      glyph: known ? undefined : missing?.kind === 'no-data' ? 'stale' : 'offline',
      since,
      held: (known && ages[i]) || undefined,
      when: !known
        ? ''
        : since != null
          ? `since ${formatSince(since, { locale: env.locale })}`
          : ages[i]
            ? `for ${ages[i]}`
            : '',
      picture: pictureOf(entity),
      segments: histories[i],
    };
  });
}
