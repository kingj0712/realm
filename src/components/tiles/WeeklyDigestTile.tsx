import type { FC, ReactNode } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { BaseTile, type TileStatus } from './BaseTile';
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

// One block of a digest: the lines between two blank lines. `heading` is set
// when the block opens with a "Something:" line of its own.
interface DigestBlock {
  heading?: string;
  body: string;
}

// Plain text to blocks. Blank lines separate blocks; a first line ending in
// ":" becomes the block's heading. The body keeps its own line breaks and
// relative indents (it renders pre-wrap), minus the indent every line shares,
// so nested lists in a real digest survive. No markdown, no other guessing.
function parseDigest(text: string): DigestBlock[] {
  const blocks: DigestBlock[] = [];
  for (const chunk of text.replace(/\r\n?/g, '\n').split(/\n[ \t]*\n/)) {
    const lines = chunk.split('\n').filter((line) => line.trim() !== '');
    if (lines.length === 0) continue;
    let heading: string | undefined;
    if (lines.length > 1 && lines[0].trim().endsWith(':')) {
      heading = lines.shift()!.trim().slice(0, -1);
    }
    const shared = Math.min(...lines.map((line) => line.length - line.trimStart().length));
    blocks.push({ heading, body: lines.map((line) => line.slice(shared).trimEnd()).join('\n') });
  }
  return blocks;
}

const DigestBlocks: FC<{ blocks: DigestBlock[] }> = ({ blocks }) => (
  <div className="digest-tile__blocks">
    {blocks.map((block, i) => (
      <div key={i} className="digest-tile__block">
        {block.heading && <div className="digest-tile__heading">{block.heading}</div>}
        <div className="digest-tile__text">{block.body}</div>
      </div>
    ))}
  </div>
);

// The pane's view of a digest. A pane never scrolls, so this shows the digest
// from its first block down, as far as the pane is tall (side by side when the
// pane is wide enough for two columns). When something is cut off, the bottom
// fades out and a "Read more" line appears; the full text lives in the modal
// that the pane opens on click. `notice` is an optional line above the text
// (the fetch error, while an older digest is still on screen).
const DigestExcerpt: FC<{ blocks: DigestBlock[]; notice?: ReactNode }> = ({ blocks, notice }) => {
  // The frame is kept in state (a callback ref, not useRef) so the effect
  // re-runs when the element mounts.
  const [frame, setFrame] = useState<HTMLDivElement | null>(null);
  const [clipped, setClipped] = useState(false);

  useEffect(() => {
    if (!frame || typeof ResizeObserver === 'undefined') return undefined;
    const list = frame.firstElementChild as HTMLElement | null;
    if (!list) return undefined;

    const measure = () => {
      // 1. Is the text cut off? Compare it with the room it would have WITHOUT
      // the footer. The footer only exists while clipped and takes its own
      // height plus one flex gap from the frame; measuring against the shorter
      // frame would keep "Read more" forever once it had appeared, even after
      // the text got short enough to fit (window widened again, or a shorter
      // digest arrived). Measuring against the footer-less room gives the same
      // answer whether the footer is showing or not, so it cannot flicker.
      const footer = frame.nextElementSibling as HTMLElement | null;
      const gap = frame.parentElement ? parseFloat(getComputedStyle(frame.parentElement).rowGap) || 0 : 0;
      const room = frame.clientHeight + (footer ? footer.offsetHeight + gap : 0);
      setClipped(list.offsetHeight > room + 1);

      // 2. Hide a block whose heading made it into the frame but whose first
      // line of text did not: a lone ghosted "SYSTEMS" above "Read more" reads
      // as a glitch. Set straight on the element (no React state) because it
      // is pure presentation and visibility does not change any size, so it
      // cannot re-trigger the observer. The first block is never hidden: a
      // pane too small for one line still shows its heading. Rects, not
      // offsets, so this keeps working if the canvas is ever scaled.
      const frameBottom = frame.getBoundingClientRect().bottom;
      Array.from(list.children).forEach((block, i) => {
        const text = block.querySelector('.digest-tile__text');
        let orphan = false;
        if (i > 0 && text && block.querySelector('.digest-tile__heading')) {
          const range = document.createRange();
          range.selectNodeContents(text);
          const firstLine = range.getClientRects()[0];
          orphan =
            !!firstLine &&
            block.getBoundingClientRect().top < frameBottom &&
            firstLine.bottom > frameBottom + 0.5;
        }
        block.toggleAttribute('data-orphan', orphan);
      });
    };

    // Watch the frame (pane resized, footer added or removed) and the blocks
    // inside it (text rewrapped). An observer also reports once right after
    // observe(), which is the first measurement. `blocks` is a dependency so a
    // new digest of the same height is measured too.
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    observer.observe(list);
    return () => observer.disconnect();
  }, [frame, blocks]);

  return (
    <div className="digest-tile">
      {notice}
      <div
        ref={setFrame}
        className={`digest-tile__excerpt${clipped ? ' digest-tile__excerpt--clipped' : ''}`}
      >
        <DigestBlocks blocks={blocks} />
      </div>
      {/* Must stay the element right after the frame: measure() finds it as
          the frame's next sibling. */}
      {clipped && <div className="digest-tile__more">Read more</div>}
    </div>
  );
};

interface DigestPayload {
  title?: string;
  date?: string;
  content: string;
}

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

  const [data, setData] = useState<DigestPayload | null>(null);
  const [loading, setLoading] = useState(!sampleMode);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (sampleMode) return undefined; // Skip fetch entirely; render SAMPLE.
    let cancelled = false;
    async function fetchDigest() {
      try {
        if (!cancelled) setLoading(true);
        const res = await fetch(url, { mode: 'cors' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = await res.text();
        if (cancelled) return;
        let payload: DigestPayload;
        try {
          const json = JSON.parse(text);
          payload = {
            title: typeof json.title === 'string' ? json.title : undefined,
            date: typeof json.date === 'string' ? json.date : undefined,
            content:
              typeof json.content === 'string'
                ? json.content
                : typeof json.text === 'string'
                  ? json.text
                  : typeof json.body === 'string'
                    ? json.body
                    : text,
          };
        } catch {
          payload = { content: text };
        }
        if (!cancelled) {
          setData(payload);
          setError(null);
        }
      } catch (e) {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : 'fetch failed');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    fetchDigest();
    const t = setInterval(fetchDigest, Math.max(1, refreshMinutes) * 60_000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [url, refreshMinutes, sampleMode]);

  const content = sampleMode ? SAMPLE_DIGEST : data?.content;
  const blocks = useMemo(() => (content ? parseDigest(content) : []), [content]);

  // A digest that could not be fetched is old news, not an emergency.
  const failed = !sampleMode && error != null;
  const status: TileStatus = failed ? 'stale' : 'idle';
  const pillText = sampleMode ? 'SAMPLE' : error ? 'OFFLINE' : (data?.date ?? (loading ? 'LOADING' : 'OK'));
  const tileLabel = (!sampleMode && data?.title) || label;
  const hasText = blocks.length > 0;

  const errorNote = !sampleMode && error && (
    <div className="digest-tile__error">
      <div className="digest-tile__error-msg">{error}</div>
      <div className="digest-tile__error-hint">Endpoint must allow CORS from this origin.</div>
    </div>
  );

  return (
    <>
      {/* Clickable only when there is a digest to open. The modal is a sibling,
          not a child, so clicks inside it do not bubble back into the pane. */}
      <BaseTile
        label={tileLabel}
        icon={icon}
        status={status}
        quality={failed ? 'offline' : undefined}
        tag={sampleMode ? 'Sample' : undefined}
        word={sampleMode ? undefined : pillText}
        onClick={hasText ? () => setOpen(true) : undefined}
      >
        {hasText ? (
          <DigestExcerpt blocks={blocks} notice={errorNote} />
        ) : (
          <div className="digest-tile">
            {loading && !data && !error && (
              <div className="digest-tile__loading">Fetching from {new URL(url).host}…</div>
            )}
            {errorNote}
          </div>
        )}
      </BaseTile>
      {open && hasText && (
        <TileModal title={tileLabel} pill={pillText} onClose={() => setOpen(false)}>
          <div className="digest-modal">
            <DigestBlocks blocks={blocks} />
          </div>
        </TileModal>
      )}
    </>
  );
};
