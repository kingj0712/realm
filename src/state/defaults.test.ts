import { describe, expect, it } from 'vitest';
import { freshDefault, isShippedDefault } from './defaults';
import { shapeFingerprint } from './sync/content';

describe('telling a default dashboard from one of your own', () => {
  it('knows the current default, whatever its ids and open tab', () => {
    const doc = freshDefault();
    expect(
      isShippedDefault(doc),
      `The default dashboard changed. Add '${shapeFingerprint(doc)}' to SHIPPED_DEFAULTS in defaults.ts and keep the lines above it.`,
    ).toBe(true);
    expect(freshDefault().tabs[0].id).not.toBe(doc.tabs[0].id);
    expect(isShippedDefault({ ...doc, tabs: structuredClone(doc.tabs) })).toBe(true);
  });

  it('sees the smallest change as a dashboard of your own', () => {
    const renamed = freshDefault();
    renamed.tabs[0].name = 'Home';
    expect(isShippedDefault(renamed)).toBe(false);

    const moved = freshDefault();
    moved.tabs[1].items[3].x += 1;
    expect(isShippedDefault(moved)).toBe(false);

    const fewer = freshDefault();
    fewer.tabs.pop();
    expect(isShippedDefault(fewer)).toBe(false);

    const alarms = freshDefault();
    alarms.tabs[0].alarmEntities = ['binary_sensor.leak'];
    expect(isShippedDefault(alarms)).toBe(false);
  });
});
