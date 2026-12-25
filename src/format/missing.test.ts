import { describe, expect, it } from 'vitest';
import { MISSING_KINDS, describeMissing, type MissingKind } from './missing';

describe('describeMissing, the seven kinds', () => {
  it('has exactly seven', () => {
    expect(MISSING_KINDS).toEqual([
      'no-entity',
      'not-found',
      'offline',
      'no-data',
      'empty-collection',
      'needs-setup',
      'demo',
    ]);
  });

  it('no-entity: no pill, the owner is asked to choose a device', () => {
    expect(describeMissing('no-entity')).toEqual({
      kind: 'no-entity',
      status: 'idle',
      line: 'No device chosen',
      action: 'Choose device',
    });
  });

  it('not-found: names the id that is missing', () => {
    expect(describeMissing('not-found', { entityId: 'sensor.outdoor_humidity' })).toEqual({
      kind: 'not-found',
      pill: 'Not found',
      status: 'idle',
      line: 'sensor.outdoor_humidity is missing',
      action: 'Remap',
      entityId: 'sensor.outdoor_humidity',
    });
  });

  it('not-found: still reads as a sentence with no id', () => {
    expect(describeMissing('not-found').line).toBe('Device is missing');
    expect(describeMissing('not-found').entityId).toBeUndefined();
  });

  it('offline: says since when, and has nothing for the owner to do', () => {
    expect(describeMissing('offline', { since: '14:02' })).toEqual({
      kind: 'offline',
      pill: 'Offline',
      status: 'stale',
      line: 'Offline since 14:02',
    });
    expect(describeMissing('offline').line).toBe('Offline');
  });

  it('offline: is a warning for an entity that guards something', () => {
    expect(describeMissing('offline', { safety: true }).status).toBe('warn');
    expect(describeMissing('offline', { safety: false }).status).toBe('stale');
  });

  it('no-data: waiting, and stale', () => {
    expect(describeMissing('no-data')).toEqual({
      kind: 'no-data',
      pill: 'No data',
      status: 'stale',
      line: 'Waiting for first reading',
    });
  });

  it('empty-collection: no pill, the pane supplies the words', () => {
    expect(describeMissing('empty-collection', { line: 'No events in the next 7 days' })).toEqual({
      kind: 'empty-collection',
      status: 'idle',
      line: 'No events in the next 7 days',
    });
    expect(describeMissing('empty-collection').line).toBe('Nothing to show');
  });

  it('needs-setup: Setup pill, the pane supplies the words and the action', () => {
    expect(describeMissing('needs-setup', { line: 'Add a radar map URL', action: 'Add URL' })).toEqual({
      kind: 'needs-setup',
      pill: 'Setup',
      status: 'idle',
      line: 'Add a radar map URL',
      action: 'Add URL',
    });
  });

  it('demo: labeled as sample data', () => {
    expect(describeMissing('demo')).toEqual({
      kind: 'demo',
      pill: 'Demo',
      status: 'idle',
      line: 'Sample data. Choose a device.',
      action: 'Remap',
    });
  });
});

describe('describeMissing, rules that hold for every kind', () => {
  const everyVariant = MISSING_KINDS.flatMap((kind: MissingKind) => [
    describeMissing(kind),
    describeMissing(kind, { safety: true, since: '14:02', entityId: 'sensor.x' }),
  ]);

  it('is never an alarm and never ok', () => {
    for (const d of everyVariant) {
      expect(['idle', 'stale', 'warn']).toContain(d.status);
    }
  });

  it('is a warning only for something that guards and does not answer', () => {
    for (const d of everyVariant) {
      if (d.kind !== 'offline' && d.kind !== 'no-data') expect(d.status).not.toBe('warn');
    }
    expect(describeMissing('offline').status).toBe('stale');
    expect(describeMissing('no-data', { since: '14:02' })).toMatchObject({
      status: 'stale',
      line: 'Waiting for first reading',
    });
  });

  it('always has a line, in natural case', () => {
    for (const d of everyVariant) {
      expect(d.line.length).toBeGreaterThan(0);
      expect(d.line).not.toBe(d.line.toUpperCase());
    }
  });

  it('authors pills in natural case (CSS does the uppercase)', () => {
    for (const d of everyVariant) {
      if (d.pill) expect(d.pill).not.toBe(d.pill.toUpperCase());
    }
  });

  it('offers an action only where the owner can fix it in the editor', () => {
    const withAction = MISSING_KINDS.filter((kind) => describeMissing(kind).action);
    expect(withAction).toEqual(['no-entity', 'not-found', 'needs-setup', 'demo']);
  });
});

describe('describeMissing, overrides', () => {
  it('takes a custom line', () => {
    expect(describeMissing('offline', { line: 'Camera is offline', since: '14:02' }).line).toBe(
      'Camera is offline',
    );
    expect(describeMissing('not-found', { line: 'Pick another sensor', entityId: 'sensor.x' }).line).toBe(
      'Pick another sensor',
    );
  });

  it('takes one hint', () => {
    expect(describeMissing('needs-setup', { hint: 'Any image URL works' }).hint).toBe('Any image URL works');
    expect(describeMissing('needs-setup').hint).toBeUndefined();
  });

  it('can replace or remove the action', () => {
    expect(describeMissing('needs-setup', { action: 'Add URL' }).action).toBe('Add URL');
    expect(describeMissing('demo', { action: null }).action).toBeUndefined();
    expect(describeMissing('offline', { action: 'Check power' }).action).toBe('Check power');
  });
});
