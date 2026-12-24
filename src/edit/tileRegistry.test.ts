import { describe, expect, it } from 'vitest';
import { TILE_REGISTRY } from './tileRegistry';
import { SIZE, type SizeClass } from './types';

// The size a new pane gets must be one of the size classes, never a
// hand-picked w x h (docs/design/pane-evaluation.md 7.10, interim defaults).

function classOf(w: number, h: number | undefined): SizeClass | undefined {
  return (Object.keys(SIZE) as SizeClass[]).find((c) => SIZE[c].w === w && SIZE[c].h === h);
}

describe('registry default sizes', () => {
  it('gives every type a default that is a whole size class', () => {
    const offGrammar = TILE_REGISTRY.filter((t) => !classOf(t.defaultColSpan, t.defaultRowSpan)).map(
      (t) => `${t.type} ${t.defaultColSpan}x${t.defaultRowSpan}`,
    );
    expect(offGrammar).toEqual([]);
  });

  it('keeps the section header, and only it, at HEADER', () => {
    const headers = TILE_REGISTRY.filter((t) => classOf(t.defaultColSpan, t.defaultRowSpan) === 'HEADER');
    expect(headers.map((t) => t.type)).toEqual(['HeaderTile']);
  });
});
