import { useState, type FC, type ReactNode } from 'react';
import { BaseTile, type TileStatus } from './BaseTile';
import { MissingTile } from './MissingTile';
import { speedPlots, factLine, useThroughput } from './throughput';
import { useEntityDisplay, useHassEnv } from '../../hass';
import { sentenceCase, stateText } from '../../format/stateText';
import type { HassEntity } from '../../types';
import { EntityDetailModal } from '../EntityDetailModal';
import {
  Annunciator,
  ContextLine,
  StateHistory,
  StateWord,
  Stats,
  hasStateHistory,
  isKnownState,
  quietText,
  uptimeStats,
  useHeld,
  useLampLead,
  useListsFigures,
  usePaneSize,
  useStateWindow,
  type Stat,
  type StripTone,
} from '../pane';

const UP = new Set(['online', 'on', 'connected', 'home', 'up', 'ok']);
const DOWN = new Set(['offline', 'off', 'disconnected', 'not_home', 'down']);
const isUp = (state: string) => UP.has(state);

// What a pane knows while it writes its line and its figures.
interface About {
  entity: HassEntity;
  online: boolean;
  // "26 d", how long the entity has been in its state.
  held: string;
  narrow: boolean;
  // The pane lists its figures, so the line leaves them to it.
  lists: boolean;
}

interface ConnectionPaneProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  downloadEntityId?: string;
  uploadEntityId?: string;
  // The state of the line, when that is not the state of the entity (a gateway
  // that is fine while its WAN is down). Such a pane counts no outages: the
  // history it has is of the wrong thing.
  lineState?: (entity: HassEntity) => string | undefined;
  // Every known state that is not up counts as down (a dish that is stowed or
  // searching). Left out, only the words for offline do.
  strict?: boolean;
  downWord?: string;
  // What goes in the line under the numbers, most important first.
  facts: (about: About) => ReadonlyArray<string | null | undefined | false>;
  // Figures of this pane's own, before the ones all of them have.
  figures?: (about: About) => readonly (Stat | null)[];
  // Up, but look soon all the same.
  concern?: (entity: HassEntity) => boolean;
}

// A line to the internet: how fast it is, whether it is up, what it did today.
// Network, Starlink and UDM are this pane with different facts in it.
export const ConnectionPane: FC<ConnectionPaneProps> = ({
  entityId,
  label,
  icon,
  downloadEntityId,
  uploadEntityId,
  lineState,
  strict = false,
  downWord = 'Offline',
  facts,
  figures,
  concern,
}) => {
  const display = useEntityDisplay(entityId);
  const { locale } = useHassEnv();
  const { cls, w } = usePaneSize();
  const [open, setOpen] = useState(false);
  const listsBesideChart = useListsFigures();
  const flow = useThroughput({
    entityId,
    connection: display.entity,
    attributes: { down: 'download_mbps', up: 'upload_mbps' },
    downloadEntityId,
    uploadEntityId,
  });
  // With a traffic trend in the pane the outages are only a figure, and a day of
  // them is enough.
  const segments = useStateWindow(display.missing ? '' : entityId, flow.recorded ? 1 : undefined);
  const { held } = useHeld(display.entity, segments, locale);
  const lead = useLampLead();

  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;
  // Unavailable means nobody knows, which is not the same as offline.
  if (display.missing) return <MissingTile label={friendly} icon={icon} state={display.missing} />;
  const entity = display.entity;

  const isDown = (state: string) => (strict ? isKnownState(state) && !isUp(state) : DOWN.has(state));
  const own = lineState?.(entity);
  const state = own ?? entity.state;
  const online = isUp(state);
  const offline = isDown(state);
  // Look soon, not act now: nobody has to run for a dead modem.
  const status: TileStatus = offline || concern?.(entity) ? 'warn' : online ? 'ok' : 'idle';
  const word = (s: string) =>
    isUp(s) ? 'Online' : DOWN.has(s) ? downWord : strict ? sentenceCase(s) : stateText('sensor', s);
  const text = word(state);
  const numbers = online && flow.known;

  // Up is the resting state of a connection, so the strip shows the outages.
  const tone = (s: string): StripTone => (isUp(s) ? 'rest' : isDown(s) ? 'warn' : 'gap');
  const outages = own == null ? uptimeStats(segments, isDown, (s) => isUp(s) || isDown(s), locale) : [];
  const quiet = quietText(segments, isDown, 'No outages');
  const flex =
    flow.trend ??
    (!flow.recorded && own == null && !quiet && hasStateHistory(segments) ? (
      <StateHistory segments={segments} tone={tone} word={word} stats={outages} />
    ) : undefined);

  const about: About = {
    entity,
    online,
    held: own == null ? held : '',
    narrow: w === 'narrow',
    lists: listsBesideChart || (cls === 'M' && flex == null),
  };
  const mine = (figures?.(about) ?? []).filter((s) => s != null);
  // One uptime per pane. A device that keeps its own knows more than Home
  // Assistant, which only sees it come and go.
  const counted = mine.some((s) => s.label === 'Uptime') ? [] : outages;
  // One row of cells in a tall pane.
  const stats = [...mine, ...counted, ...flow.stats].slice(
    0,
    cls === 'T' ? Math.max(3, mine.length) : undefined,
  );
  const line = numbers
    ? factLine(flow.unitBelow ? flow.unit : '', facts(about))
    : about.held
      ? `For ${about.held}`
      : factLine('', facts(about));

  return (
    <>
      <BaseTile
        entityId={entityId}
        label={friendly}
        status={status}
        icon={icon}
        since={entity.last_changed}
        indicator={offline ? 'body' : 'header'}
        // One indicator: the mark of a dish behind a branch says more than Online.
        word={numbers && status !== 'warn' ? text : undefined}
        onClick={() => setOpen(true)}
        primary={
          numbers ? (
            flow.hero()
          ) : (
            <>
              {offline && <Annunciator status="warn" />}
              <StateWord
                text={text}
                words={['Online', downWord]}
                active={!online}
                lead={offline ? lead : 0}
              />
            </>
          )
        }
        context={line ? <ContextLine>{line}</ContextLine> : undefined}
        flex={flex}
        attrs={stats.length > 0 ? <Stats items={stats} /> : undefined}
      />
      {open && (
        <EntityDetailModal
          entityId={entityId}
          title={friendly}
          pill={text}
          plots={{ sensors: speedPlots(downloadEntityId, uploadEntityId) }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
};
