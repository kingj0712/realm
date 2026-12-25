import { expect, it } from 'vitest';
import type { LayoutItem } from '../types';
import { fromText, toText } from './clipboard';

const item: LayoutItem = {
  id: 'a',
  type: 'ValueTile',
  x: 0,
  y: 0,
  w: 3,
  h: 4,
  layouts: { xs: { x: 0, y: 0, w: 2, h: 4 } },
  props: { entityId: 'sensor.demo' },
};

it('goes out and comes back, without the places on a phone', () => {
  const { layouts: _layouts, ...rest } = item;
  expect(fromText(toText([item]))).toEqual([rest]);
});

it('takes nothing that is not a pane', () => {
  for (const text of [
    '',
    'realm-panes',
    '{"realm-panes":1}',
    '{"realm-panes":1,"items":[]}',
    '{"realm-panes":1,"items":[{"id":"a"}]}',
    '{"realm-panes":2,"items":[]}',
    '["realm-panes"]',
  ]) {
    expect(fromText(text), text).toBeNull();
  }
});
