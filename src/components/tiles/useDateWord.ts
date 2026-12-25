import { MINUTE_MS, useHassEnv } from '../../hass';
import { dateStateOf } from '../../format/entityDate';
import { formatWhen } from '../../format/time';
import type { HassEntity } from '../../types';
import { useMinute } from '../pane';

// The word of an entity whose state is a date, as short as it can be said: "8:19 AM",
// "Tomorrow 1:34 AM", "Jan 1, 2020". Null for every other. For the panes that print
// words: Home Assistant writes "January 1, 2020 at 7:00 AM", and half of it was cut off.
export function useDateWord(entity: HassEntity | null | undefined): string | null {
  const { locale } = useHassEnv();
  const now = useMinute() - MINUTE_MS;
  const date = entity ? dateStateOf(entity) : null;
  return date ? formatWhen(date, { locale, now }) : null;
}
