import type { House, Thing } from '../../house';
import type { LayoutItem, SizeClass } from '../types';

export type Props = Record<string, unknown>;

// How well a thing fits, 0 when it does not. Of several, the highest is taken. A place
// beside the main entity is told what that is.
export type Match = (thing: Thing, house: House, main?: Thing) => number;

// A place for one more entity beside the main one.
export interface Slot {
  // Which prop of the pane it is.
  prop: string;
  // What it is there, the same word in every look: battery, humidity, download, lock.
  // Switching looks carries an entity over by its role.
  role: string;
  // For the inspector: "Download speed".
  name: string;
  match: Match;
  // Where it may come from. The device always goes first.
  from: 'device' | 'area' | 'house';
}

// A list of entities in one prop: the rows of a status list, the figures of a metric pane.
export interface Members {
  prop: string;
  // As many as the pane is good for. More can be added by hand.
  most: number;
  // One entry of the prop for a thing, under this name.
  entry: (thing: Thing, label: string, house: House) => unknown;
  // Which things belong in such a list at all.
  match: Match;
}

// What a pane is for, for the gallery.
export type Purpose = 'section' | 'readings' | 'states' | 'controls' | 'devices' | 'lists' | 'house' | 'page';

export interface Look {
  id: string;
  // Of the registry. One look per type, so the look of a saved pane is found by its type.
  type: string;
  name: string;
  purpose: Purpose;
  // What it is about, and the prop that takes it. Without a main entity it is a list or
  // about the whole house.
  main?: Match;
  mainProp?: string;
  // Of the main entity, when it is something others share: the battery of a robot is also
  // the main entity of a ring.
  mainRole?: string;
  slots: readonly Slot[];
  // The props of slots it makes no sense without.
  needs?: readonly string[];
  members?: Members;
  // The classes it is good at, best first. Every look has one that is 12 columns wide, so
  // that a section can always be closed.
  sizes: readonly SizeClass[];
  // A pane about several things at once finds them by itself: in what was dropped, or in
  // the whole house. Null when there is nothing to show.
  compose?: (things: readonly Thing[], house: House) => Props | null;
  // Some have to grow with what is in them. Left out, `sizes`.
  sizesFor?: (props: Props) => readonly SizeClass[];
  // Of the look, where the main entity has the wrong one: a car is not a battery. Left
  // out, the icon of the main entity.
  icon?: string;
  // Which of the settings that several looks share it has: `thresholds`, the same as
  // `warnBelow` and `alarmBelow`, `min` and `max`, `precision`. They move along when
  // somebody switches the look.
  takes?: ReadonlyArray<'limits' | 'low' | 'scale' | 'precision'>;
  // What goes with the entity: a scale, the limits everybody agrees on.
  props?: (thing: Thing, house: House) => Props;
  // The pane has a name of its own as long as nobody says otherwise ("HA server"), so it
  // always gets the name of its device.
  named?: boolean;
  // How good a first guess it is for this thing with `filled` slots, 0 when it should not
  // be offered. `whole` when somebody dropped the device and not one of its entities.
  fits: (thing: Thing, filled: number, whole: boolean, house: House) => number;
}

// An entity in its place.
export interface Part {
  slot: Slot;
  thing: Thing;
}

export interface Filled {
  props: Props;
  main?: Thing;
  parts: Part[];
}

// A look, ready to be put on the page.
export interface Offer extends Filled {
  look: Look;
  size: SizeClass;
  score: number;
  // About the whole house: it found what it needs by itself.
  isWhole?: boolean;
}

export type Pane = Pick<LayoutItem, 'type' | 'props'>;
