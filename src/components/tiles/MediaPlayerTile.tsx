import { useState, type FC, type ReactNode } from 'react';
import {
  mdiPause,
  mdiPlay,
  mdiPower,
  mdiSkipNext,
  mdiSkipPrevious,
  mdiVolumeHigh,
  mdiVolumeMedium,
  mdiVolumeOff,
} from '@mdi/js';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { MediaArt } from './MediaArt';
import {
  clockTime,
  isPlaying,
  mediaCan,
  muteCommand,
  nowPlaying,
  playCommand,
  positionAt,
  seekCommand,
  skipCommand,
  sourceCommand,
  volumeCommand,
  volumeOf,
} from './media';
import { useSecond } from './useSecond';
import { useEntityDisplay, useHassEnv } from '../../hass';
import { stateText } from '../../format/stateText';
import type { HassEntity } from '../../types';
import { EntityDetailModal } from '../EntityDetailModal';
import { Icon } from '../Icon';
import {
  Button,
  ContextLine,
  Lamp,
  Segmented,
  Slider,
  StateWord,
  attrText,
  switchCommand,
  useCommand,
  useHeld,
  useLampLead,
  usePaneSize,
  usePaneValue,
  useRoomOver,
} from '../pane';

interface MediaPlayerTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
}

const NONE: readonly never[] = [];
const percent = (v: number) => `${v}%`;

// An icon everybody knows from every remote. The one kind of button without a word.
const Square: FC<{
  icon: string;
  name: string;
  onPress: () => void;
  pending?: boolean;
  disabled?: boolean;
  wide?: boolean;
}> = ({ icon, name, onPress, pending = false, disabled = false, wide = false }) => (
  <button
    type="button"
    className={`btn btn--square${wide ? ' btn--play' : ''}${pending ? ' is-pending' : ''}`}
    aria-label={name}
    disabled={disabled}
    onClick={(e) => {
      e.stopPropagation();
      onPress();
    }}
  >
    <Icon path={icon} size={20} />
  </button>
);

// Where the song is, on the track it is played on. It counts by itself, so only
// this line is drawn again every second and not the whole pane.
const Progress: FC<{ entity: HassEntity; duration: number; onSeek?: (seconds: number) => void }> = ({
  entity,
  duration,
  onSeek,
}) => {
  const now = useSecond(entity.state === 'playing');
  const [draft, setDraft] = useState<number | null>(null);
  const at = Math.floor(positionAt(entity, now) ?? 0);
  return (
    <div className="media-progress">
      <span className={draft == null ? undefined : 'is-asked'}>{clockTime(draft ?? at)}</span>
      {onSeek ? (
        <Slider
          label="Position"
          value={at}
          max={Math.floor(duration)}
          nudge={10}
          format={clockTime}
          onDraft={setDraft}
          onCommit={onSeek}
        />
      ) : (
        <span className="media-progress__bar">
          <span style={{ width: `${(at / duration) * 100}%` }} />
        </span>
      )}
      <span>{clockTime(duration)}</span>
    </div>
  );
};

const Times: FC<{ entity: HassEntity; duration: number }> = ({ entity, duration }) => {
  const now = useSecond(entity.state === 'playing');
  return (
    <span className="mono-meta">
      {clockTime(positionAt(entity, now) ?? 0)} / {clockTime(duration)}
    </span>
  );
};

const Art: FC<{ entity: HassEntity }> = ({ entity }) => {
  const track = nowPlaying(entity);
  const now = useSecond(entity.state === 'playing');
  const at = positionAt(entity, now);
  return (
    <MediaArt
      picture={track?.picture ?? null}
      playing={isPlaying(entity.state)}
      progress={!track ? null : track.duration && at != null ? at / track.duration : 0}
    />
  );
};

// Something that plays music or films. The title is the hero, the cover is the
// picture; with nothing on, the pane says so and offers to start.
export const MediaPlayerTile: FC<MediaPlayerTileProps> = ({ entityId, label, icon }) => {
  const display = useEntityDisplay(entityId);
  const env = useHassEnv();
  const command = useCommand(entityId);
  const { cls, w } = usePaneSize();
  const lead = useLampLead();
  const [open, setOpen] = useState(false);
  const entity = display.missing ? null : display.entity;
  const { held, line: since } = useHeld(entity, NONE, env.locale);
  // Transport and volume in one row take this much.
  const oneRow = usePaneValue((box) => box.w >= 290 && box.h < 280);
  const wide = cls === 'L' || cls === 'XL';
  const track = entity && nowPlaying(entity);
  const off = entity?.state === 'off' || entity?.state === 'standby';
  // A cover is square: as high as the rows under it leave it, or all the way down
  // where they stand beside it.
  const count = wide ? 0 : off ? 1 : 1 + (track?.duration ? 1 : 0) + (oneRow ? 0 : 1);
  const roomForCover = usePaneValue((box) => box.w >= 264);
  const artHeight = useRoomOver(count);
  const artPx = usePaneValue((box) => Math.floor(Math.min(artHeight, (box.w - 24) * 0.45)));

  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;
  if (!entity) return <MissingTile label={friendly} icon={icon} state={display.missing!} />;

  const { state } = entity;
  const playing = isPlaying(state);
  const pending = command.phase === 'pending';
  const word = stateText(entity, {
    formatEntityState: env.formatEntityState,
    language: env.locale?.language,
  }).text;
  const short = cls === 'S' || cls === 'W';
  const source = attrText(entity, 'source') ?? '';

  // ---- controls ----
  const play = () => command.send(playCommand(entity));
  const turnOn = () => command.send(switchCommand(entityId, true));
  const playButton = (
    <Square
      icon={playing ? mdiPause : mdiPlay}
      name={`${playing ? 'Pause' : 'Play'} ${friendly}`}
      pending={pending && command.value === 'play'}
      wide
      onPress={play}
    />
  );
  const skip = (forward: boolean) =>
    mediaCan(entity, forward ? 'next' : 'previous') && (
      <Square
        icon={forward ? mdiSkipNext : mdiSkipPrevious}
        name={forward ? 'Next' : 'Previous'}
        disabled={!track}
        onPress={() => command.send(skipCommand(forward))}
      />
    );
  const level = volumeOf(entity);
  const askedLevel = typeof command.value === 'number' ? command.value : undefined;
  const muted = level === 0;
  const volume = level != null && mediaCan(entity, 'volume') && (
    <div className="media-volume">
      {mediaCan(entity, 'mute') && (
        <Square
          icon={muted ? mdiVolumeOff : level < 50 ? mdiVolumeMedium : mdiVolumeHigh}
          name={muted ? 'Sound on' : 'Mute'}
          onPress={() => command.send(muteCommand(!muted))}
        />
      )}
      <Slider
        label={`${friendly} volume`}
        value={level}
        requested={askedLevel}
        format={percent}
        pending={pending && askedLevel != null}
        onCommit={(v) => command.send(volumeCommand(v))}
      />
    </div>
  );
  const transport = (withVolume: boolean) => (
    <div className="media-transport">
      <div className="media-transport__keys">
        {skip(false)}
        {playButton}
        {skip(true)}
      </div>
      {withVolume && volume}
    </div>
  );
  const seekable = mediaCan(entity, 'seek');
  const progress = track?.duration ? (
    <Progress
      entity={entity}
      duration={track.duration}
      onSeek={seekable ? (s) => command.send(seekCommand(s)) : undefined}
    />
  ) : null;
  const power = off && mediaCan(entity, 'turnOn') && (
    <Button label="Turn on" name={`Turn on ${friendly}`} icon={mdiPower} onPress={turnOn} />
  );

  const sources = (named = false) => (
    <Sources entity={entity} showName={named} onSelect={(s) => command.send(sourceCommand(s))} />
  );

  // ---- layout ----
  let rows: ReactNode[];
  if (off) rows = cls === 'S' ? [] : [power];
  else if (cls === 'S') rows = [];
  else if (cls === 'W') {
    rows = [
      track && (
        <div className="media-transport__keys">
          {skip(false)}
          {skip(true)}
        </div>
      ),
    ];
  } else if (oneRow || wide)
    rows = [transport(true), progress, cls === 'XL' && track && hasSources(entity) && sources()];
  else rows = [transport(false), progress, volume];
  const footer = rows.filter(Boolean);

  const line = track ? (wide ? [track.by, track.from].filter(Boolean).join(', ') : track.by) : since;
  return (
    <>
      <BaseTile
        entityId={entityId}
        label={friendly}
        icon={short ? undefined : icon}
        status={playing ? 'info' : 'idle'}
        word={track && !playing ? word : undefined}
        meta={
          !track ? (
            held || undefined
          ) : cls === 'S' && track.duration && w !== 'narrow' ? (
            <Times entity={entity} duration={track.duration} />
          ) : (
            source || undefined
          )
        }
        command={command}
        onClick={() => setOpen(true)}
        primary={
          <>
            {short && (
              <Lamp
                state={playing ? 'on' : 'off'}
                pending={pending && (command.value === 'play' || command.value === 'on')}
                icon={off ? mdiPower : mdiPlay}
                iconOn={mdiPause}
                label={off ? `Turn on ${friendly}` : `${playing ? 'Pause' : 'Play'} ${friendly}`}
                onPress={off ? (mediaCan(entity, 'turnOn') ? turnOn : undefined) : play}
              />
            )}
            {track ? (
              <span className="media-title" title={track.title}>
                {track.title}
              </span>
            ) : (
              <StateWord text={word} words={[word]} active={playing} lead={short ? lead : 0} />
            )}
          </>
        }
        context={
          track ? <div className="context-line media-by">{line}</div> : <ContextLine>{line}</ContextLine>
        }
        micro={
          roomForCover ? (
            <div className="media-slot">
              <Art entity={entity} />
            </div>
          ) : undefined
        }
        graphic={
          <div className="media-slot" style={{ width: artPx, height: artPx }}>
            <Art entity={entity} />
          </div>
        }
        flex={cls === 'W' && progress ? <div className="flex-control">{progress}</div> : undefined}
        attrs={
          track?.from && cls === 'T' && w !== 'narrow' ? (
            <div className="context-line media-by">{track.from}</div>
          ) : undefined
        }
        footerRows={3}
        footer={footer.length > 0 ? footer : undefined}
      />
      {open && (
        <EntityDetailModal
          entityId={entityId}
          title={friendly}
          pill={word}
          onClose={() => setOpen(false)}
          controls={
            <>
              {track && (
                <div className="media-detail">
                  <div className="media-title">{track.title}</div>
                  <div className="context-line">{[track.by, track.from].filter(Boolean).join(', ')}</div>
                </div>
              )}
              {off ? power : transport(false)}
              {!off && progress}
              {!off && volume}
              {hasSources(entity) && sources(true)}
              {!off && mediaCan(entity, 'turnOff') && (
                <div className="control-row">
                  <Button
                    label="Turn off"
                    icon={mdiPower}
                    onPress={() => command.send(switchCommand(entityId, false))}
                  />
                </div>
              )}
            </>
          }
        />
      )}
    </>
  );
};

const sourcesOf = ({ attributes }: HassEntity): unknown[] =>
  Array.isArray(attributes.source_list) ? attributes.source_list : [];
const hasSources = (entity: HassEntity) => mediaCan(entity, 'source') && sourcesOf(entity).length > 1;

const Sources: FC<{ entity: HassEntity; showName: boolean; onSelect: (source: string) => void }> = ({
  entity,
  showName,
  onSelect,
}) => (
  <Segmented
    label="Source"
    showName={showName}
    options={sourcesOf(entity).map((s) => ({ value: String(s), label: String(s) }))}
    value={attrText(entity, 'source') ?? ''}
    onSelect={onSelect}
  />
);
