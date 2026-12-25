import type { FC } from 'react';
import { stateText } from '../format/stateText';
import { useHassEnv } from '../hass';
import type { HassEntity } from '../types';
import { StateDays, StateLog, hasStateHistory, isKnownState, isRestState, useStateWindow } from './pane';

const WEEK = 7;

// The history of something that is a word and not a number, for its detail
// window: a week of bars and the list of changes. Nothing when there is less than
// half a day to show. (The plot that used to stand here was an empty box with the
// word "on" in it.)
export const StateDetail: FC<{ entity: HassEntity }> = ({ entity }) => {
  const env = useHassEnv();
  const segments = useStateWindow(entity.entity_id, WEEK);
  if (!hasStateHistory(segments)) return null;
  const word = (state: string) =>
    stateText(
      { ...entity, state },
      { formatEntityState: env.formatEntityState, language: env.locale?.language },
    ).text;
  const tone = (state: string) =>
    !isKnownState(state) ? 'gap' : isRestState(state) ? 'rest' : ('active' as const);
  // The first one was already going on when the week began, so it is no change.
  const changes = segments.slice(1);
  return (
    <div className="state-detail">
      <StateDays segments={segments} tone={tone} days={WEEK} />
      {changes.length > 0 && <StateLog segments={changes} word={word} tone={tone} />}
    </div>
  );
};
