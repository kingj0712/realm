import { describe, expect, it } from 'vitest';
import { freshDefault, isShippedDefault, isUntouchedShowcase, withoutOldDefaults } from './defaults';
import { memoryDashboardStorage } from './storage';
import { shapeFingerprint, type DashboardContent } from './sync/content';

describe('telling a default dashboard from one of your own', () => {
  it('knows the one of a real house, which has no page of samples', () => {
    const doc = freshDefault(true);
    expect(doc.tabs.map((tab) => tab.name)).toEqual(['Home']);
    expect(
      isShippedDefault(doc),
      `The default in Home Assistant changed. Add '${shapeFingerprint(doc)}' to SHIPPED_DEFAULTS in defaults.ts and keep the lines above it.`,
    ).toBe(true);
  });

  it('knows a Showcase that nobody has touched', () => {
    const [home, showcase] = freshDefault(false).tabs;
    expect(isUntouchedShowcase(showcase)).toBe(true);
    expect(isUntouchedShowcase({ ...showcase, items: showcase.items.slice(1) })).toBe(false);
    expect(isUntouchedShowcase({ ...showcase, name: 'My showcase' })).toBe(false);
    expect(isUntouchedShowcase(home)).toBe(false);
  });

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
    renamed.tabs[0].name = 'Mine';
    expect(isShippedDefault(renamed)).toBe(false);

    const moved = freshDefault();
    moved.tabs[1].items[3].x += 1;
    expect(isShippedDefault(moved)).toBe(false);

    const fewer = freshDefault();
    fewer.tabs.shift();
    expect(isShippedDefault(fewer)).toBe(false);

    const alarms = freshDefault();
    alarms.tabs[0].alarmEntities = ['binary_sensor.leak'];
    expect(isShippedDefault(alarms)).toBe(false);
  });
});

describe('an untouched default of an older version', () => {
  // The first two that were shipped. Their panes are long gone from the code, so a tab
  // with the name of the print stands for them.
  const old = (print: string) => ({ ...freshDefault(), tabs: [{ ...freshDefault().tabs[0], name: print }] });
  const printOf = (doc: DashboardContent) =>
    /^[a-z0-9]{10,}$/.test(doc.tabs[0].name) ? doc.tabs[0].name : shapeFingerprint(doc);
  const loaded = (doc: unknown) =>
    withoutOldDefaults(memoryDashboardStorage(doc).storage, printOf).loadState();

  it('is no dashboard, so the one of today comes in its place', () => {
    expect(loaded(old('19exnmhqwfy'))).toBeNull();
    expect(loaded(old('p21z2g99c5'))).toBeNull();
  });

  it("is somebody's own as soon as anything in it has changed", () => {
    const mine = old('p21z2g99c6');
    expect(loaded(mine)).toBe(mine);
  });

  it('leaves the one of today alone, and what it cannot read', () => {
    const today = freshDefault();
    expect(loaded(today)).toBe(today);
    expect(loaded('not a dashboard')).toBe('not a dashboard');
    expect(loaded(null)).toBeNull();
  });
});
