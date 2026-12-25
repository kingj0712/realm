import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { HassProvider, createMockStore } from '../../hass';
import { Pane } from '../../layout/PaneContext';
import { LOOKS, type Props } from '../looks';
import { TILE_BY_TYPE, TILE_REGISTRY } from '../tileRegistry';
import { withoutEntity } from './plan';
import { emptyOffer } from './stock';

afterEach(cleanup);

const draw = (type: string, props: Props): string => {
  const { container, unmount } = render(
    <HassProvider store={createMockStore()}>
      <Pane initial={{ w: 336, h: 216 }}>{TILE_BY_TYPE[type].render(props)}</Pane>
    </HassProvider>,
  );
  const text = container.textContent?.trim() ?? '';
  unmount();
  return text;
};

// "Add it empty" in the gallery: somebody wants a beehive before the scale is there.
it('every look stands on the page with nothing in it, and says what it waits for', () => {
  for (const look of LOOKS) {
    const { props } = emptyOffer(look);
    if (look.id === 'header') continue;
    expect(draw(look.type, props), look.name).not.toBe('');
  }
});

it('no pane falls over when one of its places is cleared', () => {
  for (const { type, schema, defaultProps } of TILE_REGISTRY) {
    for (const prop of Object.keys(schema)) {
      if (schema[prop].kind !== 'entity') continue;
      expect(draw(type, withoutEntity(type, defaultProps, prop)), `${type} ${prop}`).not.toBe('');
    }
  }
});
