import { useEffect, useState, type FC, type ReactNode } from 'react';
import { mdiVideoOffOutline } from '@mdi/js';
import { BaseTile, type TileStatus } from './BaseTile';
import { MissingTile } from './MissingTile';
import { useEntityDisplay, useHassEnv } from '../../hass';
import { stateText } from '../../format/stateText';
import { formatClock } from '../../format/time';
import type { HassEntity } from '../../types';
import { EntityDetailModal } from '../EntityDetailModal';
import { Icon } from '../Icon';
import {
  ContextLine,
  StateWord,
  Stats,
  attrText,
  useHeld,
  usePaneSize,
  usePaneValue,
  useStateWindow,
  type Stat,
} from '../pane';
import { cameraFit, type CameraFit } from './cameraFit';

interface CameraTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // Override the snapshot URL. If omitted, the entity's `entity_picture`
  // attribute is used (which is what UniFi Protect, Frigate, generic camera
  // integrations populate). HA serves snapshots through this URL.
  snapshotUrl?: string;
  // Polling interval in seconds for refreshing the snapshot via cache-bust.
  // Set to 0 to disable polling (still loads once).
  refreshSeconds?: number;
  // What to say where the picture would be, and it marks the pane as a demo. The
  // templates set it, so an empty frame reads as a sample and not as a broken
  // camera.
  placeholderLabel?: string;
}

const HD = 16 / 9;
const LIVE = new Set(['recording', 'streaming']);
// Every word the pane can show, so it does not change size when the state does,
// and the short ones for the column beside a small picture.
const WORDS = ['Recording', 'Streaming', 'Idle'];
const SHORT: Record<string, string> = { recording: 'Rec', streaming: 'Live' };
// The mark in front of the word.
const DOT_PX = 16;

// The picture and when it came. The time is the picture's own, not a clock that
// ticks over a frame from an hour ago.
interface Frame {
  url: string | null;
  failed: boolean;
  at: number | null;
  aspect: number;
  onLoad: (img: HTMLImageElement) => void;
  onError: () => void;
}

function useFrame(base: string | undefined, refreshSeconds: number): Frame {
  const [turn, setTurn] = useState(0);
  const [failed, setFailed] = useState(false);
  const [at, setAt] = useState<number | null>(null);
  const [aspect, setAspect] = useState(HD);
  // A new key in the address makes the browser ask again. A data: picture has no
  // server to ask.
  const polls = Boolean(base) && !base!.startsWith('data:');
  useEffect(() => {
    if (!polls || !(refreshSeconds > 0)) return;
    const t = setInterval(() => setTurn((k) => k + 1), refreshSeconds * 1000);
    return () => clearInterval(t);
  }, [polls, refreshSeconds]);
  return {
    url: !base ? null : polls ? `${base}${base.includes('?') ? '&' : '?'}r=${turn}` : base,
    failed,
    at,
    aspect,
    onLoad: (img) => {
      setFailed(false);
      setAt(Date.now());
      if (img.naturalWidth > 0 && img.naturalHeight > 0) setAspect(img.naturalWidth / img.naturalHeight);
    },
    onError: () => setFailed(true),
  };
}

const Picture: FC<{ frame: Frame; name: string; empty: string; style?: React.CSSProperties }> = ({
  frame,
  name,
  empty,
  style,
}) => (
  <div className="camera__picture" style={style}>
    {frame.url && (
      <img
        // Kept in the page while it fails: the next refresh is its chance to come
        // back.
        className={frame.failed ? 'is-failed' : undefined}
        src={frame.url}
        alt={name}
        onLoad={(e) => frame.onLoad(e.currentTarget)}
        onError={frame.onError}
      />
    )}
    {(!frame.url || frame.failed) && (
      <div className="camera__empty">
        <Icon path={mdiVideoOffOutline} size={24} />
        <span>{empty}</span>
      </div>
    )}
  </div>
);

function cameraStats(entity: HassEntity, taken: string): Stat[] {
  const motion = entity.attributes.motion_detected;
  const model = [attrText(entity, 'brand'), attrText(entity, 'model_name')].filter(Boolean).join(' ');
  return [
    typeof motion === 'boolean' ? { label: 'Motion', value: motion ? 'Detected' : 'Clear' } : null,
    taken ? { label: 'Picture', value: taken } : null,
    model ? { label: 'Camera', value: model } : null,
  ].filter((s) => s != null);
}

export const CameraTile: FC<CameraTileProps> = ({
  entityId,
  label,
  icon,
  snapshotUrl,
  refreshSeconds = 10,
  placeholderLabel,
}) => {
  const display = useEntityDisplay(entityId);
  const { locale } = useHassEnv();
  const { cls, w } = usePaneSize();
  const [open, setOpen] = useState(false);
  const segments = useStateWindow(display.missing ? '' : entityId, 1);
  const { line } = useHeld(display.entity, segments, locale);
  const picture = display.missing ? undefined : (snapshotUrl ?? attrText(display.entity, 'entity_picture'));
  const frame = useFrame(picture || undefined, refreshSeconds);
  const aspect = frame.aspect;
  const fit = usePaneValue((box) => {
    const f = cameraFit(box, aspect);
    return `${f.mode}|${f.w}|${f.h}|${f.left}`;
  });
  // Down to the bottom edge of the pane, so its corners are the pane's.
  const flush = usePaneValue((box) => cameraFit(box, aspect).h + 28 >= Math.floor(box.h) - 3);

  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;
  if (display.missing) {
    return (
      <MissingTile
        label={friendly}
        icon={icon}
        state={display.missing}
        ghost={cls === 'S' ? 'value' : 'frame'}
      />
    );
  }
  const entity = display.entity;

  const [mode, pw, ph, left] = fit.split('|') as [CameraFit['mode'], ...string[]];
  const live = LIVE.has(entity.state);
  // Recording is what a camera is for. It is activity, not an alarm.
  const status: TileStatus = live ? 'info' : 'idle';
  const state = stateText(entity).text;
  const taken = frame.at && !frame.failed ? formatClock(frame.at, { locale }) : '';
  const demo = Boolean(placeholderLabel) && (!picture || picture.startsWith('data:'));
  // The name is in the header already.
  const empty =
    placeholderLabel && placeholderLabel.toLowerCase() !== friendly.toLowerCase()
      ? placeholderLabel
      : 'No picture';
  const stats = cameraStats(entity, taken);
  // The state is the pane's word where there is a place for one, and a small mark
  // in the header where the picture has all of it.
  const words = mode === 'beside' || Number(left) >= 72;
  const lineOnly = mode === 'under' && !words && Number(left) > 0;
  // Under a picture the picture is the hero, and the word keeps to its small size.
  const word =
    mode === 'beside' ? (
      <StateWord
        text={state}
        words={WORDS}
        short={{ text: SHORT[entity.state] ?? state, words: Object.values(SHORT) }}
        active={live}
        lead={Number(pw) + DOT_PX}
      />
    ) : (
      <span className={`hero-word${live ? ' is-active' : ''}`}>{state}</span>
    );
  const rows = mode === 'under' ? Math.floor((Number(left) - 88) / 20) : cls === 'L' || cls === 'XL' ? 3 : 0;

  return (
    <>
      <BaseTile
        label={friendly}
        status={status}
        icon={icon}
        meta={mode === 'beside' ? undefined : taken || undefined}
        word={live && !words && !lineOnly && w !== 'narrow' ? state : undefined}
        tag={demo && !(mode === 'beside' && cls === 'S') ? 'Demo' : undefined}
        onClick={() => setOpen(true)}
      >
        <div className={`camera camera--${mode}${live ? ' is-live' : ''}${flush ? ' is-flush' : ''}`}>
          <Picture
            frame={frame}
            name={friendly}
            empty={empty}
            style={{ width: Number(pw), height: Number(ph) }}
          />
          {words && (
            <div className="camera__info">
              <div className="tile__primary">{word}</div>
              <div className="tile__context">
                <ContextLine>{line}</ContextLine>
              </div>
              {rows > 0 && stats.length > 0 && <Stats items={stats.slice(0, rows)} as="rows" />}
            </div>
          )}
          {lineOnly && (
            <div className="camera__info">
              <ContextLine>{`${state} ${line.charAt(0).toLowerCase()}${line.slice(1)}`}</ContextLine>
            </div>
          )}
        </div>
      </BaseTile>
      {open && (
        <EntityDetailModal entityId={entityId} title={friendly} pill={state} onClose={() => setOpen(false)}>
          <div className="camera-detail">
            <Picture frame={frame} name={friendly} empty={empty} />
            <Stats
              items={[
                ...stats,
                { label: 'Refresh', value: refreshSeconds > 0 ? `Every ${refreshSeconds} s` : 'By hand' },
              ]}
              as="cells"
            />
          </div>
        </EntityDetailModal>
      )}
    </>
  );
};
