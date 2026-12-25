// A digest is plain text. This is all the structure it gets. No React.

// One block of a digest: the lines between two blank lines. `heading` is set
// when the block opens with a "Something:" line of its own.
export interface DigestBlock {
  heading?: string;
  lines: DigestLine[];
}
export interface DigestLine {
  text: string;
  bullet: boolean;
}

const BULLET = /^\s*[-*\u2022]\s+/;

// Plain text to blocks. Blank lines separate blocks; a first line ending in ":"
// becomes the block's heading, and "- " or "* " in front of a line a bullet. The
// lines keep their relative indent (they render pre-wrap), minus the indent every
// line shares, so nested lists in a real digest survive. No markdown, no other
// guessing.
export function parseDigest(text: string): DigestBlock[] {
  const blocks: DigestBlock[] = [];
  for (const chunk of text.replace(/\r\n?/g, '\n').split(/\n[ \t]*\n/)) {
    const lines = chunk.split('\n').filter((line) => line.trim() !== '');
    if (lines.length === 0) continue;
    let heading: string | undefined;
    if (lines.length > 1 && lines[0].trim().endsWith(':')) {
      heading = lines.shift()!.trim().slice(0, -1);
    }
    const shared = Math.min(...lines.map((line) => line.length - line.trimStart().length));
    blocks.push({
      heading,
      lines: lines.map((line) => {
        const own = line.slice(shared).trimEnd();
        return BULLET.test(own)
          ? { text: own.replace(BULLET, ''), bullet: true }
          : { text: own, bullet: false };
      }),
    });
  }
  return blocks;
}

export interface DigestPayload {
  title?: string;
  date?: string;
  content: string;
}

// The body of the answer: JSON with content, text or body in it, or the text
// itself.
export function readPayload(body: string): DigestPayload {
  // A login page, or the "not found" page of a server that answers 200 to anything.
  if (/^\s*<(!doctype|html)/i.test(body)) throw new Error('It sent a web page');
  try {
    const json = JSON.parse(body) as Record<string, unknown> | null;
    const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
    if (json && typeof json === 'object') {
      return {
        title: str(json.title),
        date: str(json.date),
        content: str(json.content) ?? str(json.text) ?? str(json.body) ?? body,
      };
    }
  } catch {
    // Not JSON: plain text.
  }
  return { content: body };
}
