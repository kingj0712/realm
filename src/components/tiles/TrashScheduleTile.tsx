import type { FC, ReactNode } from 'react';
import {
  mdiBottleWineOutline,
  mdiFoodAppleOutline,
  mdiLeaf,
  mdiNewspaperVariantOutline,
  mdiRecycle,
  mdiSofaOutline,
  mdiTrashCanOutline,
} from '@mdi/js';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { MINUTE_MS, useEntityDisplay, useHassEnv } from '../../hass';
import { sentenceCase, stateText } from '../../format/stateText';
import { calendarDaysBetween, formatDate, parseHaDate } from '../../format/time';
import { dateStateOf } from '../../format/entityDate';
import { parseNumber } from '../../format/value';
import { calendarDate } from '../../format/zone';
import { Icon } from '../Icon';
import { ContextLine, Hero, StateWord, attrText, useMinute, usePaneSize, usePaneValue } from '../pane';
import { numeralWidth, wordWidth } from '../pane/fit';
import { HeroNote, useNoteFits } from './HeroNote';
import { NOTE_MIN } from './heroNoteFit';
import { WeekGrid } from './WeekGrid';
import { weeksThatFit } from './weekRoom';
import { firstWeekday, weeksAround } from './weeks';

interface TrashScheduleTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
}

// Which bin, by the words the waste integrations use.
const BINS: ReadonlyArray<[words: RegExp, icon: string]> = [
  [/recycl|plastic|pmd|packag/i, mdiRecycle],
  [/yard|garden|green|leaf|leaves|brush/i, mdiLeaf],
  [/compost|organic|food|bio|gft/i, mdiFoodAppleOutline],
  [/paper|cardboard/i, mdiNewspaperVariantOutline],
  [/glass/i, mdiBottleWineOutline],
  [/bulk|furniture/i, mdiSofaOutline],
];
// A pickup is never far off. Three weeks in a regular pane, five where there is
// height for them.
const MAX_WEEKS = { S: 0, M: 3, W: 2, L: 5, T: 5, XL: 5 } as const;
const binIcon = (type: string) => BINS.find(([words]) => words.test(type))?.[1] ?? mdiTrashCanOutline;

export const TrashScheduleTile: FC<TrashScheduleTileProps> = ({ entityId, label, icon }) => {
  const display = useEntityDisplay(entityId);
  const { locale } = useHassEnv();
  const { cls } = usePaneSize();
  const weeks = usePaneValue(weeksThatFit);
  const now = useMinute() - MINUTE_MS;
  const entity = display.missing ? null : display.entity;

  // The date decides, counted here: a days_until that the integration works out
  // once a night is a day off until it does. Without a date its own count.
  // parseHaDate keeps '2026-05-16' on that day (new Date() reads it as UTC and
  // showed the day before in any zone west of it).
  const iso = entity && (attrText(entity, 'next_date') ?? dateStateOf(entity));
  const date = iso ? parseHaDate(iso, locale) : null;
  const known = date != null && !Number.isNaN(date.getTime());
  const days = known
    ? calendarDaysBetween(now, date, locale)
    : (parseNumber(entity?.attributes.days_until) ?? parseNumber(entity?.state));
  const type = sentenceCase((entity && attrText(entity, 'next_type')) ?? 'Trash');
  const word = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : null;
  const text = days == null ? '--' : String(days);
  const named = useNoteFits(
    (h) => (word ? wordWidth('Tomorrow', h) : numeralWidth(text.length, 'days', h, h)),
    type,
    weeks > 0,
  );

  // In a phone pane TOMORROW needs the room of the mark as well. The line under it
  // names the bin.
  const marked = usePaneValue((box) => !word || box.w - 24 >= wordWidth('Tomorrow', 'short') + NOTE_MIN);
  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;
  if (display.missing || !entity)
    return <MissingTile label={friendly} icon={icon} state={display.missing!} />;

  const line = [named ? null : type, known ? formatDate(date, { locale, weekday: true, year: false }) : null]
    .filter(Boolean)
    .join(', ');
  // Worth a mark the evening before and on the day, and never more than that:
  // nothing in the house is wrong because the truck is coming.
  const soon = days === 0 || days === 1;

  return (
    <BaseTile
      label={friendly}
      advisory={soon}
      icon={icon}
      primary={
        days == null ? (
          <StateWord text={stateText(entity).text} />
        ) : (
          <>
            {word ? <StateWord text={word} words={['Tomorrow']} active /> : <Hero value={text} unit="days" />}
            {marked && (
              <HeroNote
                icon={(size) => <Icon path={binIcon(type)} size={Math.round(size * 0.8)} />}
                text={named ? type : undefined}
              />
            )}
          </>
        )
      }
      context={line ? <ContextLine>{line}</ContextLine> : undefined}
      flex={
        weeks > 0 && known ? (
          <WeekGrid
            weeks={weeksAround(
              calendarDate(now, locale),
              calendarDate(date.getTime(), locale),
              Math.min(MAX_WEEKS[cls], weeks),
              firstWeekday(locale),
            )}
            now={now}
            mark={date}
            locale={locale}
          />
        ) : undefined
      }
    />
  );
};
