// Runs in the browser: every text in a pane that is cut off, or printed on top
// of another one. Used by the specs, and by the capture scripts outside the repo.
export function findCutOrOverprinted(): string[] {
  const root = document.querySelector('realm-panel')!.shadowRoot!;
  const out: string[] = [];
  for (const tile of root.querySelectorAll<HTMLElement>('.grid-tile')) {
    const over = (el: Element) =>
      el.scrollWidth - el.clientWidth > 1 || el.scrollHeight - el.clientHeight > 1;
    const body = tile.querySelector('.tile__body')!;
    if (over(body)) out.push(`${tile.dataset.tileId}: body`);
    for (const el of tile.querySelectorAll('.tile__label, .hero__num, .hero-word, .context-line')) {
      if (el.scrollWidth - el.clientWidth > 1) out.push(`${tile.dataset.tileId}: "${el.textContent}"`);
    }
    // Every piece of text by the box of its ink: the line box is taller
    // than the letters, and line boxes may touch.
    const ink: Array<{ text: string; l: number; r: number; t: number; b: number }> = [];
    const walker = document.createTreeWalker(tile, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const text = node.textContent!.trim();
      const parent = node.parentElement!;
      const style = getComputedStyle(parent);
      // A decimal point is pulled in between its digits on purpose.
      if (!text || /^[.,]$/.test(text) || parent.closest('.sr-only') || style.visibility === 'hidden')
        continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const box = range.getBoundingClientRect();
      const middle = (box.top + box.bottom) / 2;
      const half = parseFloat(style.fontSize) * 0.36;
      ink.push({ text, l: box.left, r: box.right, t: middle - half, b: middle + half });
    }
    ink.forEach((a, i) => {
      for (const b of ink.slice(i + 1)) {
        const x = Math.min(a.r, b.r) - Math.max(a.l, b.l);
        const y = Math.min(a.b, b.b) - Math.max(a.t, b.t);
        if (x > 0.5 && y > 0.5) out.push(`${tile.dataset.tileId}: "${a.text}" on "${b.text}"`);
      }
    });
  }
  return out;
}
