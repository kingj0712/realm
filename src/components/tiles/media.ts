// What a media player says about what it plays, and the commands for it. Pure.
import type { HassEntity } from '../../types';
import type { CommandSpec } from '../pane/command';

// MediaPlayerEntityFeature.
const FEATURES = {
  pause: 1,
  seek: 2,
  volume: 4,
  mute: 8,
  previous: 16,
  next: 32,
  turnOn: 128,
  turnOff: 256,
  source: 2048,
  play: 16384,
  shuffle: 32768,
  repeat: 262144,
} as const;
export type MediaSkill = keyof typeof FEATURES;

export function mediaCan(entity: HassEntity, skill: MediaSkill): boolean {
  const features = entity.attributes.supported_features;
  return typeof features !== 'number' || (features & FEATURES[skill]) !== 0;
}

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export interface NowPlaying {
  title: string;
  // Who made it, or which series, or which app. One of them.
  by: string;
  // The album, or the episode.
  from: string;
  duration: number | null;
  picture: string | null;
}

const LIVE = new Set(['playing', 'paused', 'buffering', 'on']);
export const isPlaying = (state: string) => state === 'playing' || state === 'buffering';

// Null when nothing is on. A player that is idle often still has the title of the
// last thing it played, which is not what it is playing.
export function nowPlaying({ state, attributes: a }: HassEntity): NowPlaying | null {
  const title = text(a.media_title);
  if (!LIVE.has(state) || !title) return null;
  const season = num(a.media_season) ?? text(a.media_season);
  const episode = num(a.media_episode) ?? text(a.media_episode);
  const show = [season && `Season ${season}`, episode && `Episode ${episode}`].filter(Boolean).join(', ');
  return {
    title,
    by: text(a.media_artist) || text(a.media_series_title) || text(a.media_channel) || text(a.app_name),
    from: text(a.media_album_name) || show,
    duration: num(a.media_duration) || null,
    picture: text(a.entity_picture) || null,
  };
}

// How far in it is, in seconds. Home Assistant sends a position only when something
// happens, with the moment it was true; while it plays the time since then is added.
export function positionAt({ state, attributes: a }: HassEntity, now: number): number | null {
  const position = num(a.media_position);
  if (position == null) return null;
  const stamp = Date.parse(text(a.media_position_updated_at));
  const since = state === 'playing' && Number.isFinite(stamp) ? Math.max(0, now - stamp) / 1000 : 0;
  const end = num(a.media_duration);
  return Math.min(position + since, end || Infinity);
}

// 412 to "6:52", 4100 to "1:08:20". For what ticks: words are in format/time.ts.
export function clockTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const two = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

// Percent, 0 when muted.
export function volumeOf({ attributes: a }: HassEntity): number | null {
  const level = num(a.volume_level);
  if (level == null) return null;
  return a.is_volume_muted === true ? 0 : Math.round(level * 100);
}

// ---- commands -------------------------------------------------------------------

const media = (service: string, rest: Partial<CommandSpec> = {}): CommandSpec => ({
  domain: 'media_player',
  service,
  value: service,
  ...rest,
});

// Play or pause, by name where the player knows the two apart. Asking for the state
// you want is safer than asking for the other one (see switchCommand).
export function playCommand(entity: HassEntity): CommandSpec {
  const stop = isPlaying(entity.state);
  const apart = mediaCan(entity, 'play') && mediaCan(entity, 'pause');
  return media(apart ? (stop ? 'media_pause' : 'media_play') : 'media_play_pause', {
    value: 'play',
    done: (e) => isPlaying(e.state) !== stop,
  });
}

// These two change what is playing, or start it over. Nothing says for sure that it
// has happened, so the pane says Sent.
export const skipCommand = (forward: boolean): CommandSpec =>
  media(forward ? 'media_next_track' : 'media_previous_track');

export const seekCommand = (seconds: number): CommandSpec =>
  media('media_seek', {
    data: { seek_position: seconds },
    value: `seek:${seconds}`,
    done: (e) => {
      const at = num(e.attributes.media_position);
      return at != null && Math.abs(at - seconds) < 5;
    },
  });

export const volumeCommand = (percent: number): CommandSpec =>
  media('volume_set', {
    data: { volume_level: percent / 100 },
    value: percent,
    done: (e) => Math.abs((num(e.attributes.volume_level) ?? -1) * 100 - percent) <= 2,
  });

export const muteCommand = (mute: boolean): CommandSpec =>
  media('volume_mute', {
    data: { is_volume_muted: mute },
    value: 'mute',
    done: (e) => (e.attributes.is_volume_muted === true) === mute,
  });

export const sourceCommand = (source: string): CommandSpec =>
  media('select_source', {
    data: { source },
    value: `source:${source}`,
    done: (e) => e.attributes.source === source,
  });
