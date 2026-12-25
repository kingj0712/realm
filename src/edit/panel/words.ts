// What a pane calls the states of its entity, where somebody wants other words. Pure.
import type { TileStatus } from '../../components/tiles/BaseTile';
import type { Props } from '../looks';

// How serious a state is, in words. `info` is what a thing says that is on or moving.
export const MEANINGS: ReadonlyArray<{ value: TileStatus; label: string }> = [
  { value: 'ok', label: 'All is well' },
  { value: 'info', label: 'Something is going on' },
  { value: 'warn', label: 'Worth a look' },
  { value: 'alarm', label: 'An alarm' },
];

// The states somebody would want other words for.
const BY_DOMAIN: Record<string, string[]> = {
  cover: ['open', 'closed', 'opening', 'closing'],
  valve: ['open', 'closed', 'opening', 'closing'],
  lock: ['unlocked', 'locked'],
  alarm_control_panel: ['disarmed', 'armed_home', 'armed_away', 'triggered'],
  vacuum: ['cleaning', 'docked', 'returning', 'error'],
  lawn_mower: ['mowing', 'docked', 'error'],
};

export function statesOf(domain: string | undefined, now: string | undefined, saved: Props): string[] {
  const usual = BY_DOMAIN[domain ?? ''] ?? ['on', 'off'];
  const known = now && !/^(unknown|unavailable)$/.test(now) && Number.isNaN(Date.parse(now)) ? [now] : [];
  return [...new Set([...usual, ...Object.keys(saved), ...known])];
}

// The three shapes panes keep them in: a word and a meaning, a word for the button as well,
// or only the word.
export type WordShape = 'word' | 'button' | 'plain';

export interface Said {
  text?: string;
  status?: TileStatus;
  button?: string;
}

const text = (value: unknown): string | undefined => (typeof value === 'string' && value ? value : undefined);

export function saidIn(shape: WordShape, saved: Props, state: string): Said {
  const one = saved[state];
  if (shape === 'plain') return { text: text(one) };
  if (!one || typeof one !== 'object') return {};
  const { text: word, pill, status, buttonText } = one as Record<string, unknown>;
  return { text: text(word) ?? text(pill), status: status as TileStatus, button: text(buttonText) };
}

// `usual` is what the pane says by itself. A word without a meaning is no pane that can be
// drawn, so the half that nobody typed is written down as it was.
export function withSaid(
  shape: WordShape,
  saved: Props,
  state: string,
  said: Said,
  usual: { text: string; status: TileStatus },
): Props | undefined {
  const { [state]: _before, ...rest } = saved;
  const isNothing = !said.text && !said.status && !said.button;
  const next = isNothing
    ? rest
    : {
        ...rest,
        [state]:
          shape === 'plain'
            ? said.text
            : shape === 'word'
              ? { text: said.text ?? usual.text, status: said.status ?? usual.status }
              : {
                  ...(said.text && { pill: said.text }),
                  ...(said.status && { status: said.status }),
                  ...(said.button && { buttonText: said.button }),
                },
      };
  return Object.keys(next).length > 0 ? next : undefined;
}
