import { act, cleanup, render } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import type { House } from '../../house';
import { bigHouse, demoHouse, recordedRegistries, recordedStates } from '../../house/fixtures';
import { largeHouse } from '../../house/fixtures/largeHouse';
import { HassProvider, HassStore } from '../../hass';
import { Pane } from '../../layout/PaneContext';
import type { HassEntity, HassRegistries } from '../../types';
import { TILE_BY_TYPE } from '../tileRegistry';
import { looksFor, type Offer } from '.';

afterEach(cleanup);

// "No look is offered that shows nothing" (docs/design/editor.md section 10), with the
// real panes: whatever is offered for a thing that reports has something to say about it.
// One of each kind, a kind being the look and what the entity is.
it.each<[string, House, Record<string, HassEntity>, HassRegistries]>([
  ['recorded', demoHouse(), recordedStates, recordedRegistries],
  ['large', bigHouse(), largeHouse().states, largeHouse().registries],
])(
  'every look that is offered in the %s house shows something',
  (_, house, states, registries) => {
    const store = new HassStore();
    store.setEnv({ entities: registries.entities });
    store.setRegistries(registries);
    store.syncFromLive(states);

    const kinds = new Map<string, Offer>();
    for (const one of [...house.things.values(), ...house.devices]) {
      for (const offer of looksFor(one, house)) {
        const { main, look, parts } = offer;
        if (main && !main.reported) continue;
        const kind = [
          look.id,
          main?.domain,
          main?.deviceClass,
          main?.unit,
          main?.numeric,
          parts.length,
        ].join();
        if (!kinds.has(kind)) kinds.set(kind, offer);
      }
    }
    expect(kinds.size).toBeGreaterThan(100);

    const empty: string[] = [];
    for (const [kind, { look, props }] of kinds) {
      const { container, unmount } = render(
        <HassProvider store={store}>
          <Pane initial={{ w: 336, h: 216 }}>{TILE_BY_TYPE[look.type].render(props)}</Pane>
        </HassProvider>,
      );
      const missing = container.querySelector('[data-missing]');
      // The days of a meter come from Home Assistant, and there is none here.
      const waits = /^No (days|data for any day)/.test(missing?.textContent ?? '');
      if (missing && !waits)
        empty.push(`${kind}: ${missing.getAttribute('data-missing')} ${missing.textContent}`);
      act(() => unmount());
    }
    expect(empty).toEqual([]);
  },
  60_000,
);
