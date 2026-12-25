// Runs in the browser: every text in a pane that is cut off, or printed on top
// of another one. Used by the specs, and by the capture scripts outside the repo.
// A pane whose id says `long` has a name on purpose that no pane can hold. It may
// end in an ellipsis; everything else about it counts.
// In a real Home Assistant the panel is a few shadow roots deep, so there it is handed in.
export function findCutOrOverprinted(panel?: Element | void): string[] {
  const root = (panel ?? document.querySelector('realm-panel')!).shadowRoot!;
  const out: string[] = [];
  for (const tile of root.querySelectorAll<HTMLElement>('.grid-tile')) {
    const over = (el: Element) =>
      el.scrollWidth - el.clientWidth > 1 || el.scrollHeight - el.clientHeight > 1;
    const body = tile.querySelector('.tile__body')!;
    if (over(body)) out.push(`${tile.dataset.tileId}: body`);
    const long = tile.dataset.tileId!.includes('long');
    for (const el of tile.querySelectorAll(
      '.tile__label, .hero__num, .hero-word, .context-line, .row__name, .btn__label, .stat-cell__label, .tag-row__label, .area__name, .metric__label',
    )) {
      if (long && el.matches('.tile__label, .row__name, .context-line, .area__name')) continue;
      if (el.scrollWidth - el.clientWidth > 1) out.push(`${tile.dataset.tileId}: "${el.textContent}"`);
    }
    // Every piece of text by the box of its ink: the line box is taller
    // than the letters, and line boxes may touch.
    const ink: Array<{ node: Node; text: string; l: number; r: number; t: number; b: number }> = [];
    const walker = document.createTreeWalker(tile, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const text = node.textContent!.trim();
      const parent = node.parentElement!;
      const style = getComputedStyle(parent);
      // A decimal point or a colon is pulled in between its digits on purpose.
      if (!text || /^[.,:]$/.test(text) || parent.closest('.sr-only') || style.visibility === 'hidden')
        continue;
      // Behind an ellipsis the text goes on where nobody sees it, to the right or, in
      // a title cut after two lines, below.
      const box = parent.getBoundingClientRect();
      const clip = style.textOverflow === 'ellipsis' ? box : { left: -1e6, right: 1e6 };
      const floor = style.webkitLineClamp === 'none' ? 1e6 : box.bottom;
      const range = document.createRange();
      range.selectNodeContents(node);
      // Line by line: one box around a text that runs on into the next column, or
      // that wraps after a word, covers things it never touches. A line outside the
      // pane is clipped and nobody sees it.
      const pane = tile.getBoundingClientRect();
      // Whatever cuts it off at the right, short of an ellipsis: a list too narrow for
      // its rows showed the first half of the last word and said nothing.
      let edge = pane.right;
      for (let up: HTMLElement | null = parent; up && up !== tile; up = up.parentElement)
        if (/hidden|clip/.test(getComputedStyle(up).overflowX))
          edge = Math.min(edge, up.getBoundingClientRect().right);
      for (const box of range.getClientRects()) {
        if (box.left >= pane.right || box.top >= pane.bottom) continue;
        if (Math.min(box.right, clip.right) - edge > 1.5 && box.left < edge - 1)
          out.push(`${tile.dataset.tileId}: "${text}" runs off the edge`);
        const middle = (box.top + box.bottom) / 2;
        const half = parseFloat(style.fontSize) * 0.36;
        const l = Math.max(box.left, clip.left);
        const r = Math.min(box.right, clip.right);
        if (r > l && middle < floor) ink.push({ node, text, l, r, t: middle - half, b: middle + half });
      }
    }
    // Controls. A plus that lies half under the minus beside it lowers what somebody
    // meant to raise, and a slider 28px long has 8px of travel for all of 0 to 100%.
    const controls = [
      ...tile.querySelectorAll<HTMLElement>('.btn, .segmented, .switch, .lamp, .slider__row'),
    ].filter((el) => el.offsetParent !== null);
    const nameOf = (el: HTMLElement) =>
      el.getAttribute('aria-label') ?? el.querySelector('[aria-label]')?.getAttribute('aria-label') ?? '';
    controls.forEach((el, i) => {
      const a = el.getBoundingClientRect();
      if (el.matches('.slider__row') && a.width < 80)
        out.push(`${tile.dataset.tileId}: slider "${nameOf(el)}" is ${Math.round(a.width)}px long`);
      for (const other of controls.slice(i + 1)) {
        if (el.contains(other)) continue;
        const b = other.getBoundingClientRect();
        const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (x > 1 && y > 1) out.push(`${tile.dataset.tileId}: "${nameOf(el)}" under "${nameOf(other)}"`);
      }
    });
    // A line drawn over the letters is as unreadable as other letters. Its own scale
    // stands in the same .trend and may be on it.
    for (const plot of tile.querySelectorAll('.trend__plot')) {
      const box = plot.getBoundingClientRect();
      for (const a of ink) {
        if (plot.closest('.trend')!.contains(a.node)) continue;
        const x = Math.min(a.r, box.right) - Math.max(a.l, box.left);
        const y = Math.min(a.b, box.bottom) - Math.max(a.t, box.top);
        if (x > 0.5 && y > 0.5) out.push(`${tile.dataset.tileId}: a trend on "${a.text}"`);
      }
    }
    ink.forEach((a, i) => {
      for (const b of ink.slice(i + 1)) {
        if (a.node === b.node) continue;
        const x = Math.min(a.r, b.r) - Math.max(a.l, b.l);
        const y = Math.min(a.b, b.b) - Math.max(a.t, b.t);
        if (x > 0.5 && y > 0.5) out.push(`${tile.dataset.tileId}: "${a.text}" on "${b.text}"`);
      }
    });
  }
  return out;
}
