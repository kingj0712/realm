import type { FC, ReactNode } from 'react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { observeSize } from '../../layout/observeSize';
import { describeMissing } from '../../format/missing';
import { usePaneSize, usePaneValue } from '../pane';
import { BaseTile } from './BaseTile';
import { parseDigest, readPayload, type DigestBlock, type DigestPayload } from './digest';
import { MissingTile } from './MissingTile';
import { TileModal } from './TileModal';

interface WeeklyDigestTileProps {
  label?: string;
  icon?: ReactNode;
  // Endpoint that returns either JSON ({ title, date, content/text/body }) or plain text.
  // Empty by default; the tile falls back to the SAMPLE digest below until you
  // point it at a real endpoint in the inspector.
  url?: string;
  refreshMinutes?: number;
  // When true, the tile skips the fetch entirely and renders a designed
  // sample digest. Used by the Showcase tab so the Homestead section reads
  // as intentional out of the box without console noise from failed fetches.
  demo?: boolean;
}

// Generic-flavored placeholder content. Anything specific is clearly a
// "for example": this is what a finished digest could look like, not a real
// one. Tagged as SAMPLE in the UI so users don't mistake it for data.
// No title line (the pane header and the SAMPLE pill already name it) and no
// hard-wrapped lines (the pane wraps the text to whatever width it has).
const SAMPLE_DIGEST = `Weather:
Mild week overall, highs in the mid 60s. A pair of thunderstorms midweek delivered enough rain that no irrigation was needed.

Yields:
Hens: 41 eggs (avg 5.9/day)
Beehive #1 weight gain: +2.8 lb
First strawberries ripening soon.

Systems:
Generator self-test passed early Sunday. Fuel at 78%.
Sump cycled 14 times during the storm; high-water alarm did not trigger.
WAN uptime 99.96%. Router rebooted Thursday for firmware.

Coming up:
Equipment service due. Order replacement filters.
Field mowing before the weekend.

(Configure URL in the inspector to replace this sample with live content.)`;

const DigestBlocks: FC<{ blocks: readonly DigestBlock[] }> = ({ blocks }) => (
  <>
    {blocks.map((block, i) => (
      <div key={i} className="digest__block">
        {block.heading && <div className="digest__heading">{block.heading}</div>}
        {block.lines.map((line, n) => (
          <div key={n} className={`digest__line${line.bullet ? ' is-bullet' : ''}`}>
            {line.text}
          </div>
        ))}
      </div>
    ))}
  </>
);

// Px the "Read more" line takes, with the gap over it. A short pane has no height
// for it, and there the header says it.
const FOOT = 24;
// The columns of .digest__columns: --digest-col-min and --col-gap-split.
const COLUMN_MIN = 272;
const COLUMN_GAP = 32;
// Px of nothing under the text that are more than the gap after a paragraph.
const HOLE = 60;

// Px between the last thing that is in the frame and the bottom of its column.
function blankUnder(el: HTMLElement): number {
  const box = el.getBoundingClientRect();
  const seen = [...el.children].map((c) => c.getBoundingClientRect()).filter((r) => r.left < box.right - 1);
  const last = seen[seen.length - 1];
  return last ? box.bottom - last.bottom : 0;
}

// The pane's view of a digest: from the first line down, in as many columns as
// have room, as far as the pane is tall. A pane never scrolls; the rest is in the
// sheet it opens.
//
// Notes to self: the text runs through CSS columns like a newspaper, and that is
// what keeps the lines whole. The browser never cuts a line at the bottom of a
// column, it moves it to the next one, and the columns that do not fit end up
// outside the frame. So there is no line counting here: the only question is
// whether anything went over the edge.
const DigestExcerpt: FC<{
  blocks: readonly DigestBlock[];
  // The header says that there is more, and the text has all of the height.
  inHeader: boolean;
  onCut: (cut: boolean) => void;
}> = ({ blocks, inHeader, onCut }) => {
  const frame = useRef<HTMLDivElement | null>(null);
  const text = useRef<HTMLDivElement | null>(null);
  const [cut, setCut] = useState(false);

  useLayoutEffect(() => {
    const outer = frame.current;
    const el = text.current;
    if (!outer || !el) return undefined;
    const measure = () => {
      const room = outer.clientHeight;
      if (room === 0) return;
      const n = Math.max(1, Math.floor((el.clientWidth + COLUMN_GAP) / (COLUMN_MIN + COLUMN_GAP)));
      // A section stays in one column where there is more than one: its last line on top
      // of the next column reads like an item without a name. Not when that leaves a hole
      // under the last one, or a single column half empty.
      el.classList.toggle('is-whole', n > 1);
      el.classList.remove('is-split');
      // First with all of the height. Only when that is not enough does the text
      // give up the height of the foot, so the answer does not depend on whether
      // the foot is there already.
      el.style.height = `${room}px`;
      const over = el.scrollWidth > el.clientWidth + 1;
      if (over && !inHeader) el.style.height = `${room - FOOT}px`;
      if (over && n > 1 && blankUnder(el) > HOLE) {
        el.classList.remove('is-whole');
        el.classList.add('is-split');
      }
      // How wide the last column is, for the fade at its end.
      el.style.setProperty('--digest-last', `${(el.clientWidth - (n - 1) * COLUMN_GAP) / n}px`);
      setCut(over);
      onCut(over);
    };
    measure();
    return observeSize(outer, measure);
  }, [blocks, inHeader, onCut]);

  return (
    <div ref={frame} className={`digest${cut ? ' is-cut' : ''}`}>
      <div ref={text} className="digest__columns">
        <DigestBlocks blocks={blocks} />
      </div>
      {cut && !inHeader && <div className="digest__more">Read more</div>}
    </div>
  );
};

// Pulls weekly digest text from a custom endpoint. Accepts JSON
// (`content`/`text`/`body` field) or plain text. Needs CORS headers on the
// server side since the request is cross-origin from the HA frontend.
export const WeeklyDigestTile: FC<WeeklyDigestTileProps> = ({
  label = 'Weekly digest',
  icon,
  url = '',
  refreshMinutes = 60,
  demo = false,
}) => {
  // A blank URL is treated the same as demo mode: the tile renders the SAMPLE
  // digest instead of trying (and failing) to fetch a hallucinated host.
  const sampleMode = demo || !url.trim();
  const { h } = usePaneSize();
  // Under this the words would cost the pane its name.
  const roomForMore = usePaneValue((box) => box.w >= 300);
  // Two columns: a foot under them would cost each a line, for two words under the first.
  const columns = usePaneValue((box) => box.w - 24 >= 2 * COLUMN_MIN + COLUMN_GAP);

  const [data, setData] = useState<DigestPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(false);

  useEffect(() => {
    if (sampleMode) return undefined; // Skip fetch entirely; render SAMPLE.
    let cancelled = false;
    async function fetchDigest() {
      try {
        const res = await fetch(url, { mode: 'cors' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const payload = readPayload(await res.text());
        if (cancelled) return;
        setData(payload);
        setError(null);
      } catch (e) {
        if (cancelled) return;
        // The browser only says that a request was blocked, never why. In a panel
        // that asks another server it is nearly always this.
        const blocked = e instanceof TypeError;
        setError(blocked ? 'Its server has to allow requests from this page (CORS)' : (e as Error).message);
      }
    }
    void fetchDigest();
    const t = setInterval(fetchDigest, Math.max(1, refreshMinutes) * 60_000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [url, refreshMinutes, sampleMode]);

  const content = sampleMode ? SAMPLE_DIGEST : data?.content;
  const blocks = useMemo(() => (content ? parseDigest(content) : []), [content]);
  const title = (!sampleMode && data?.title) || label;

  if (blocks.length === 0) {
    // A digest that could not be fetched is old news, not an emergency.
    const state = error
      ? describeMissing('offline', {
          line: 'The digest did not load',
          hint: `${error}.`,
        })
      : data
        ? describeMissing('empty-collection', { line: 'The digest is empty' })
        : describeMissing('no-data', { line: 'Loading the digest' });
    return <MissingTile label={title} icon={icon} state={state} ghost="none" />;
  }

  const inHeader = h === 'short' || columns;
  const date = sampleMode ? undefined : data?.date;
  const more = inHeader && cut && roomForMore ? 'Read more' : undefined;
  return (
    <>
      {/* The modal is a sibling, not a child, so clicks inside it do not bubble
          back into the pane. */}
      <BaseTile
        label={title}
        icon={icon}
        // The last one it got is still worth reading while the server is away.
        status={error ? 'stale' : 'idle'}
        quality={error ? 'offline' : undefined}
        tag={sampleMode ? 'Sample' : undefined}
        meta={[date, more].filter(Boolean).join(', ') || undefined}
        onClick={() => setOpen(true)}
      >
        <DigestExcerpt blocks={blocks} inHeader={inHeader} onCut={setCut} />
      </BaseTile>
      {open && (
        <TileModal title={title} pill={sampleMode ? 'Sample' : date} onClose={() => setOpen(false)}>
          <div className="digest-modal">
            <DigestBlocks blocks={blocks} />
          </div>
        </TileModal>
      )}
    </>
  );
};
