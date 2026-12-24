// The pane primitives. How to build a tile out of them is in CLAUDE.md
// ("Pane primitives") and, by example, in ValueTile, StatusTile and TankTile.
export { Hero, StateWord, useMicroFits, useMicroFitsWord } from './Hero';
export { ContextLine } from './ContextLine';
export { RangeStrip } from './RangeStrip';
export { TrendSlot, hasTrend } from './TrendSlot';
export { StateStrip, type StripTone } from './StateStrip';
export { StatCell, Stats, TagRow } from './Stats';
export { amountStat, type Stat } from './statText';
export { dayRangeLine, dayRangeText, dayStats } from './dayStats';
export { ListSlot } from './ListSlot';
export { Annunciator, Lamp, useLampLead } from './Lamp';
export { StatusGlyph, type GlyphKind } from './StatusGlyph';
export { useHeld, useMinute } from './clock';
export {
  bandOf,
  evaluateThresholds,
  limitsOf,
  type Band,
  type Limit,
  type Thresholds,
  type ThresholdSide,
} from './thresholds';
export { chooseContext, daysLeftText, projectDepletion, type ContextKind, type Projection } from './context';
export { minSpanFor } from './trend';
export { usePaneSize, usePaneValue } from '../../layout/PaneContext';
export { NumberContext } from './NumberContext';
export { StateDays, StateHistory, StateLog, hasStateHistory, useStateWindow } from './StateHistory';
export { isKnownState, lastStretch, quietText, stateStats, tallyStates, uptimeStats } from './spells';
export { WELL_MIN } from './fit';
export { useListsFigures, useRoomFor } from './room';
export { attrText, readingOf, type Reading } from './reading';
export { HeroParts, type HeroPart } from './HeroParts';
export { MirrorTrend } from './MirrorTrend';
export { Dial } from './Dial';
export { dialSizeFor } from './dialGeometry';
export { Vessel } from './Vessel';
