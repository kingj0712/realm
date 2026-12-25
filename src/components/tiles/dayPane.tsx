// The two panes with a figure per day, the bars and the calendar map, are one pane with two
// pictures. This is what they have in common: the number, the line under it, the figures.
//
// Notes to self:
// - The number is that of TODAY for everything that is counted, whatever the entity itself
//   shows: 12,856.41 kWh over fourteen bars was the one figure nobody can do anything with,
//   and the meter next to it, which starts over at midnight, had the same bars and 12.41.
//   What the meter shows is one of the figures.
// - Today is not over, so it is compared with what the other days had by this time and not
//   with whole days. Against the average of a day every heavy day was a light one until
//   the evening.
// - While the days are on their way the number is not there, only its place: the total
//   would turn into today a moment later. After a second it is, and the header says that it
//   is the meter.
import type { ReactNode } from 'react';
import {
  extremesOf,
  addsUp,
  dayFormats,
  hasList,
  summarizeDays,
  useDailyValues,
  usualByNow,
  type DayFormats,
  type DaysSummary,
  type DayValue,
} from './dailyValues';
import { MINUTE_MS, useEntityDisplay, useHassEnv } from '../../hass';
import type { HassEntity } from '../../types';
import { describeMissing, notAvailable, type MissingDescriptor } from '../../format/missing';
import type { FormatLocale } from '../../format/locale';
import { stateText } from '../../format/stateText';
import { formatDate } from '../../format/time';
import { dayStart, floating, houseZone, partsAt } from '../../format/zone';
import { formatNumber, joinUnitText, withMinus } from '../../format/value';
import {
  Hero,
  StateWord,
  readingOf,
  useMinute,
  usePaneSize,
  usePaneValue,
  type Reading,
  type Stat,
} from '../pane';
import { capsWidth, lineWidth } from '../pane/fit';
import { useLate } from './useLate';

interface DayPaneProps {
  entityId: string;
  label?: string;
  count: number;
  // An attribute with one number per day, today last.
  attribute: string | undefined;
  precision?: number;
}

export interface DayPane {
  entityId: string;
  name: string;
  // What to say instead of all of the below.
  missing: MissingDescriptor | null;
  phase: 'waiting' | 'ready' | 'none' | 'error';
  days: readonly DayValue[];
  // Null until there are any.
  sum: DaysSummary | null;
  // They add up: energy, water, rain. If not, a day is an average.
  adds: boolean;
  // Some of them are below zero: a net meter on a sunny day. There is no usual one then,
  // and zero is worth a line.
  signed: boolean;
  unit: string;
  formats: DayFormats;
  // The big number: today so far, or the reading of now. Null while nobody knows.
  value: number | null;
  text: string;
  isToday: boolean;
  hero: ReactNode;
  line: string;
  figures: Stat[];
  // The attribute was used and not the recorder.
  listed: boolean;
}

// Before this the day has hardly begun, and is not compared with anything.
const MORNING = 6;

export function useDayPane(props: DayPaneProps): DayPane {
  const { entityId, label, count, attribute, precision } = props;
  const display = useEntityDisplay(entityId);
  const env = useHassEnv();
  const { locale } = env;
  const { cls, w } = usePaneSize();
  const now = useMinute() - MINUTE_MS;
  const entity = display.missing ? null : display.entity;
  const { phase, data } = useDailyValues(entity, attribute, count);

  const days = data ?? NO_DAYS;
  const sum = summarizeDays(days);
  const reading = entity && readingOf(entity, env, precision);
  const adds = entity != null && addsUp(entity, attribute);
  const listed = entity != null && hasList(entity, attribute);
  const signed = adds && days.some((d) => d.value != null && d.value < 0);
  const formats = dayFormats(days, {
    adds,
    decimals: reading?.decimals ?? 0,
    displayPrecision: env.entities?.[entityId]?.display_precision,
    precision,
    locale,
  });
  const today = days[days.length - 1];
  const early = partsAt(now, houseZone(locale)).hour < MORNING;
  const said = adds
    ? amountLine(days, sum, { listed, signed, early }, formats)
    : readingLine(days, sum, early, formats);
  const line = phase === 'error' ? notAvailable('History') : said;

  // The number. That of a meter that started over at midnight is today, days or no days.
  const own = reading?.value ?? null;
  const counted = today?.value ?? null;
  const isToday = adds && (counted != null || (entity != null && startedToday(entity, now, locale)));
  const late = useLate(phase === 'waiting');
  const value = !adds ? own : (counted ?? (phase === 'waiting' && !isToday && !late ? null : own));
  const printed =
    value == null ? null : heroForms(value, adds && counted == null ? null : formats, props, reading, locale);
  const unit = reading?.unit ?? '';
  // Half a phone has no room for a word in the header, and a low pane none for the line.
  const heroUnit = isToday && w === 'narrow' && (cls === 'S' || !line) ? `${unit} today`.trim() : unit;

  // Nobody reads the cents of 12,856.
  const wholeFrom10 = (v: number) =>
    Math.abs(v) < 10 ? formats.figure(v) : withMinus(formatNumber(v, 0, locale));

  const name = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;
  const missing =
    display.missing ??
    // Not while they are on their way.
    (phase === 'ready' && !sum ? describeMissing('no-data', { line: 'No days recorded yet' }) : null);

  let figures: Stat[] = [];
  if (sum && sum.count > 1) {
    figures = adds
      ? [
          ...amountFigures(days, sum, line, formats.figure),
          ...meterFigure(own, counted, formats.figure, wholeFrom10),
        ]
      : readingFigures(days, sum, formats, locale);
  }

  let hero: ReactNode = <></>;
  if (printed) hero = <Hero value={printed[0]} shorter={printed.slice(1)} unit={heroUnit} />;
  else if (entity && !reading) hero = <StateWord text={stateText(entity).text} />;
  return {
    ...{
      entityId,
      name,
      missing,
      phase,
      days,
      sum,
      adds,
      signed,
      formats,
      value,
      isToday,
      hero,
      line,
      listed,
    },
    unit: heroUnit,
    text: printed?.[0] ?? (entity && !reading ? stateText(entity).text : ''),
    // A second row of them would take a tall pane half of its chart.
    figures: cls === 'T' ? figures.slice(0, 3) : figures,
  };
}

const NO_DAYS: readonly DayValue[] = [];

// A utility meter says when it started over. Of any other one only its days tell.
function startedToday({ attributes }: HassEntity, now: number, locale: FormatLocale | undefined): boolean {
  const at = Date.parse(String(attributes.last_reset ?? ''));
  const house = locale && { ...locale, time_zone: 'server' as const };
  return Number.isFinite(at) && at >= dayStart(now, 0, house);
}

// The number, and shorter ways to write it. A meter whose days are not there has as many
// digits as they will probably have, so it does not lose one when they come.
function heroForms(
  value: number,
  formats: DayFormats | null,
  { precision }: DayPaneProps,
  reading: Reading | null,
  locale: FormatLocale | undefined,
): string[] {
  const size = Math.abs(value);
  const digits = precision ?? (Number.isInteger(value) || size >= 100 ? 0 : size >= 10 ? 1 : 2);
  const text = formats ? formats.figure(value) : formatNumber(value, digits, locale);
  return [text, ...(reading?.shorter ?? [formatNumber(value, 0, locale)])].map(withMinus);
}

const saysSomething = (text: string) => /[1-9]/.test(text);

// "Usually 9.1 by now". No color and no arrow: nobody has said what is too much.
function amountLine(
  days: readonly DayValue[],
  sum: DaysSummary | null,
  { listed, signed, early }: { listed: boolean; signed: boolean; early: boolean },
  { figure }: DayFormats,
): string {
  if (!sum) return '';
  // A list has no hours.
  if (listed && !signed) return sum.averaged > 1 ? `Average ${figure(sum.average)} a day` : '';
  const usual = signed || early ? null : usualByNow(days);
  if (usual != null && saysSomething(figure(usual))) return `Usually ${figure(usual)} by now`;
  const yesterday = days[days.length - 2]?.value;
  return yesterday == null ? '' : `Yesterday ${figure(yesterday)}`;
}

// "H 17.6 L 2.1 today". From an hour of it that would be thin, so until the morning it is
// the day before.
function readingLine(
  days: readonly DayValue[],
  sum: DaysSummary | null,
  early: boolean,
  { figure }: DayFormats,
): string {
  const day = days[days.length - (early ? 2 : 1)];
  if (day?.lo != null && day.hi != null) {
    const [hi, lo] = [figure(day.hi), figure(day.lo)];
    return hi === lo ? '' : `H ${hi} L ${lo} ${early ? 'yesterday' : 'today'}`;
  }
  return sum && sum.averaged > 1 ? `Average ${figure(sum.average)} in ${sum.averaged} d` : '';
}

const WEEK = 7;

// What a day is compared with. No highest and no average: the one stands on its bar, the
// other at its line.
export function amountFigures(
  days: readonly DayValue[],
  sum: DaysSummary,
  // What stands under the number already.
  line: string,
  figure: (value: number) => string,
): Stat[] {
  const yesterday = days[days.length - 2]?.value;
  const week = days.slice(-WEEK).map((d) => d.value);
  const figures: Stat[] = [];
  if (yesterday != null && !line.startsWith('Yesterday')) {
    figures.push({ label: 'Yesterday', value: figure(yesterday) });
  }
  if (days.length > WEEK && !week.includes(null)) {
    figures.push({ label: `Last ${WEEK} d`, value: figure(week.reduce<number>((a, v) => a + v!, 0)) });
  }
  figures.push({ label: `Total, ${sum.count} d`, value: figure(sum.total) });
  return figures;
}

// What the meter itself shows, when that is something else than today.
export function meterFigure(
  own: number | null,
  today: number | null,
  figure: (value: number) => string,
  print: (value: number) => string = figure,
): Stat[] {
  return own == null || (today != null && figure(own) === figure(today))
    ? []
    : [{ label: 'Meter', value: print(own) }];
}

function readingFigures(
  days: readonly DayValue[],
  sum: DaysSummary,
  { figure }: DayFormats,
  locale: FormatLocale | undefined,
): Stat[] {
  const { hi, lo } = extremesOf(days)!;
  const [high, low, average] = [hi.value, lo.value, sum.average].map(figure);
  // "High 34.5, low 34.5, average 34.5" is one fact.
  if (high === low) return [];
  const date = (ms: number) => formatDate(ms, { locale: floating(locale), year: false });
  return [
    { label: 'High', value: high, unit: date(hi.from) },
    { label: 'Low', value: low, unit: date(lo.from) },
    { label: 'Average', value: average },
  ];
}

// The right end of the header: whose number that is. Refused, or with nothing from today,
// it is what the meter shows.
export const whoseText = ({ adds, isToday, value }: DayPane): string =>
  !adds || value == null ? '' : isToday ? 'Today' : 'Meter';

// Is there room for that behind the name of the pane?
export const useFitsInHeader = (name: string, hasIcon: boolean, text: string): boolean =>
  usePaneValue((box) => lineWidth(text) <= box.w - 24 - (hasIcon ? 22 : 0) - capsWidth(name) - 12);

// "12.4 kWh today", for the window.
export const dayPill = ({ text, unit, isToday }: DayPane): string =>
  joinUnitText(text, unit) + (isToday && !unit.endsWith('today') ? ' today' : '');
