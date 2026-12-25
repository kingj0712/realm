import { describe, expect, it } from 'vitest';
import { breakpointForWidth, scaleWidth } from './grid';
import { gridPaneBox, paneSizeFor } from './paneSize';

describe('paneSizeFor', () => {
  it('names the six compositions from height and width', () => {
    expect(paneSizeFor(336, 104).cls).toBe('S');
    expect(paneSizeFor(336, 216).cls).toBe('M');
    expect(paneSizeFor(336, 328).cls).toBe('T');
    expect(paneSizeFor(680, 104).cls).toBe('W');
    expect(paneSizeFor(680, 216).cls).toBe('L');
    expect(paneSizeFor(680, 328).cls).toBe('XL');
  });

  it('switches exactly at 150 and 280 tall, 200 and 480 wide', () => {
    expect(paneSizeFor(336, 149.9).h).toBe('short');
    expect(paneSizeFor(336, 150).h).toBe('regular');
    expect(paneSizeFor(336, 279.9).h).toBe('regular');
    expect(paneSizeFor(336, 280).h).toBe('tall');
    expect(paneSizeFor(199.9, 104).w).toBe('narrow');
    expect(paneSizeFor(200, 104).w).toBe('regular');
    expect(paneSizeFor(479.9, 104).w).toBe('regular');
    expect(paneSizeFor(480, 104).w).toBe('wide');
  });

  it('keeps narrow as a flag on S, M and T', () => {
    expect(paneSizeFor(175, 104)).toEqual({ cls: 'S', h: 'short', w: 'narrow' });
    expect(paneSizeFor(175, 216)).toEqual({ cls: 'M', h: 'regular', w: 'narrow' });
    expect(paneSizeFor(175, 328)).toEqual({ cls: 'T', h: 'tall', w: 'narrow' });
  });

  it('hands back the same object for the same class', () => {
    // React compares these with Object.is. A fresh object per call would
    // re-render every pane on every pixel of a resize.
    expect(paneSizeFor(336, 104)).toBe(paneSizeFor(242, 120));
    expect(paneSizeFor(336, 104)).not.toBe(paneSizeFor(175, 104));
  });

  it('divides by the canvas scale first', () => {
    expect(paneSizeFor(336 * 1.5, 104 * 1.5, 1.5).cls).toBe('S');
    expect(paneSizeFor(336 * 1.5, 104 * 1.5).cls).toBe('L');
  });
});

describe('gridPaneBox', () => {
  it('gives the documented heights at 4, 8 and 12 rows', () => {
    expect(gridPaneBox({ w: 3, h: 4 }, 12, 1368).h).toBe(104);
    expect(gridPaneBox({ w: 3, h: 8 }, 12, 1368).h).toBe(216);
    expect(gridPaneBox({ w: 3, h: 12 }, 12, 1368).h).toBe(328);
    expect(gridPaneBox({ w: 12, h: 2 }, 12, 1368)).toEqual({ w: 1368, h: 48 });
  });

  it('classifies the in-between heights a user can drag to', () => {
    const height = (rows: number) => paneSizeFor(336, gridPaneBox({ w: 3, h: rows }, 12, 1368).h).h;
    expect(height(5)).toBe('short'); // 132px
    expect(height(6)).toBe('regular'); // 160px
    expect(height(10)).toBe('regular'); // 272px
    expect(height(11)).toBe('tall'); // 300px
  });

  it('counts the gutters inside a span', () => {
    expect(gridPaneBox({ w: 3, h: 4 }, 12, 1368).w).toBeCloseTo(336);
    expect(gridPaneBox({ w: 6, h: 4 }, 12, 1368).w).toBeCloseTo(680);
  });

  // The table in pane-evaluation.md 5.3: what a designed size renders as once
  // the page has been reflowed to a narrower screen.
  it.each([
    [1368, ['S', 'M', 'T', 'W', 'L', 'XL']],
    [1152, ['S', 'M', 'T', 'W', 'L', 'XL']],
    [992, ['S', 'M', 'T', 'W', 'L', 'XL']],
    [736, ['S', 'M', 'T', 'W', 'L', 'XL']],
    // A phone: a half pane is narrow, and a wide one is only 358px.
    [358, ['S', 'M', 'T', 'S', 'M', 'T']],
  ])('classifies the six sizes in a %ipx container', (width, expected) => {
    const { cols } = breakpointForWidth(width);
    const designed = [
      [3, 4],
      [3, 8],
      [3, 12],
      [6, 4],
      [6, 8],
      [6, 12],
    ];
    const got = designed.map(([w, h]) => {
      const box = gridPaneBox({ w: scaleWidth(w, cols), h }, cols, width);
      return paneSizeFor(box.w, box.h).cls;
    });
    expect(got).toEqual(expected);
  });

  it('calls a phone half pane narrow', () => {
    const box = gridPaneBox({ w: 2, h: 4 }, 4, 358);
    expect(box.w).toBeCloseTo(175);
    expect(paneSizeFor(box.w, box.h).w).toBe('narrow');
  });
});
