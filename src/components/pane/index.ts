// The pane primitives. How to build a tile out of them is in CLAUDE.md
// ("Pane primitives") and, by example, in ValueTile, StatusTile and TankTile.
export { Hero, SMALL_DIAL, StateWord, useDialFits, useMicroFits, useMicroFitsWord } from './Hero';
export { ContextLine, NumberText } from './ContextLine';
export { RangeStrip } from './RangeStrip';
export { TrendSlot, hasTrend } from './TrendSlot';
export { StateStrip, type StripTone } from './StateStrip';
export { Stats, TagRow } from './Stats';
export { amountStat, type Stat } from './statText';
export { dayRangeLine, dayRangeText, dayStats, rangeOf } from './dayStats';
export { ListSlot } from './ListSlot';
export { Row, rowWords } from './Row';
export { Meter } from './Meter';
export { Annunciator, Lamp, useLampLead } from './Lamp';
export { entityIcons } from './entityIcons';
export { lampIcons } from './lampIcons';
export { Button } from './Button';
export { Switch } from './Switch';
export { Segmented } from './Segmented';
export type { Option } from './Menu';
export { Stepper } from './Stepper';
export { useSetpoint, type Setpoint } from './setpoint';
export { Slider } from './Slider';
export { RequestLine } from './RequestLine';
export { useCommand, type Command } from './useCommand';
export { askedNumber, askedText, isAsked, isPending, type CommandSpec, type CommandView } from './command';
export {
  COVER_ACTIONS,
  LEVEL,
  LOCK,
  MOVE,
  POWER,
  TILT,
  brightnessOf,
  canSwitch,
  coverCan,
  coverCommand,
  coverIdle,
  coverPositionCommand,
  dimCommand,
  isOn,
  isTiltOnly,
  lockCommand,
  needsCode,
  positionOf,
  slatsOpen,
  supports,
  switchCommand,
  switchStates,
  takesPosition,
  takesTilt,
  tiltCommand,
  tiltOf,
  wantsOn,
  type CoverAction,
} from './commands';
export { asksFirst, type Ask } from './guard';
export { isRestState, useStateStory } from './stateStory';
export { StatusGlyph, type GlyphKind } from './StatusGlyph';
export { useAges, useHeld, useMinute } from './clock';
export {
  bandOf,
  evaluateThresholds,
  limitsOf,
  LOW_MARKS,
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
export {
  heldSince,
  heldText,
  isKnownState,
  lastStretch,
  quietText,
  stateStats,
  tallyStates,
  uptimeStats,
} from './spells';
export { DAYS_MIN, PLOT_MIN, SLIDER_MIN, TREND_MIN, WELL_MIN } from './fit';
export {
  useSliderBesideLamp,
  buttonsWidth,
  useListsFigures,
  useRoomAfter,
  useRoomBeside,
  useRoomFor,
  useRoomInRow,
  useRoomOver,
  useTouchPx,
} from './room';
export { attrText, readingOf, type Reading } from './reading';
export { HeroParts, type HeroPart } from './HeroParts';
export { MirrorTrend } from './MirrorTrend';
export { Dial } from './Dial';
export { Ring } from './Ring';
export { dialGeometry, dialPoint, dialSizeFor, fractionOf } from './dialGeometry';
export { Digits } from './Digits';
export { Unit } from './Unit';
export { Headline } from './Headline';
export { fitLine } from './fitLine';
export { Vessel } from './Vessel';
