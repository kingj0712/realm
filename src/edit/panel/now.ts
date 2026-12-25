// What a thing says right now, as short as it can be said: for the right edge of a row.
import { readingOf } from '../../components/pane/reading';
import { useHassEnv, useEntity, type HassEnv } from '../../hass';
import { dateStateOf } from '../../format/entityDate';
import { stateText } from '../../format/stateText';
import { formatWhen } from '../../format/time';
import type { HassEntity } from '../../types';

export interface Now {
  text: string;
  unit?: string;
  // It says nothing: offline, or it has never reported.
  isSilent: boolean;
}

export function nowOf(entity: HassEntity | null, env: HassEnv): Now {
  if (!entity) return { text: 'Not found', isSilent: true };
  const { state } = entity;
  if (state === 'unavailable') return { text: 'Offline', isSilent: true };
  // A button that nobody has pressed, a scene that has never run: nothing is wrong.
  if (state === 'unknown' || state === '') {
    const isPressed = /^(button|input_button|scene|event)\./.test(entity.entity_id);
    return { text: isPressed ? 'Never' : 'No data', isSilent: true };
  }
  // A count is a count: three things to do and not 3.0.
  const written = /^-?\d+$/.test(state) ? 0 : undefined;
  const reading = readingOf(entity, env, written);
  if (reading) return { text: reading.text, unit: reading.unit, isSilent: false };
  const date =
    dateStateOf(entity) ?? (/^(scene|button|input_button)\./.test(entity.entity_id) ? state : null);
  if (date) return { text: formatWhen(date, { locale: env.locale }), isSilent: false };
  const { text } = stateText(entity, {
    formatEntityState: env.formatEntityState,
    language: env.locale?.language,
  });
  return { text, isSilent: false };
}

export function useNow(id: string): Now {
  return nowOf(useEntity(id), useHassEnv());
}
