import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { MISSING_KINDS, describeMissing } from '../format/missing';
import { MissingState } from './MissingState';
import { MissingTile } from './tiles/MissingTile';

afterEach(cleanup);

const q = (container: HTMLElement, selector: string) => container.querySelector(selector);

describe('MissingState', () => {
  it('renders every one of the seven kinds with its line', () => {
    for (const kind of MISSING_KINDS) {
      const state = describeMissing(kind, { entityId: 'sensor.x', since: '14:02' });
      const { container, unmount } = render(<MissingState state={state} />);
      const root = q(container, '.missing-state');
      expect(root?.getAttribute('data-missing')).toBe(kind);
      expect(root?.classList.contains(`missing-state--${kind}`)).toBe(true);
      expect(q(container, '.missing-state__line')?.textContent).toBe(state.line);
      unmount();
    }
  });

  it('shows one line and no hint or action unless they are given', () => {
    const { container } = render(<MissingState state={describeMissing('no-data')} />);
    expect(container.querySelectorAll('.missing-state__line')).toHaveLength(1);
    expect(q(container, '.missing-state__hint')).toBeNull();
    expect(q(container, '.missing-state__action')).toBeNull();
  });

  it('sets the entity id of a not-found pane in mono and keeps the sentence whole', () => {
    const state = describeMissing('not-found', { entityId: 'sensor.outdoor_humidity' });
    const { container } = render(<MissingState state={state} />);
    expect(q(container, '.missing-state__id')?.textContent).toBe('sensor.outdoor_humidity');
    const line = q(container, '.missing-state__line');
    expect(line?.textContent).toBe('sensor.outdoor_humidity is missing');
    // The full id is on the title, for a pane too narrow to show all of it.
    expect(line?.getAttribute('title')).toBe('sensor.outdoor_humidity');
  });

  it('does not mark up an id when the line was replaced', () => {
    const state = describeMissing('not-found', { entityId: 'sensor.x', line: 'Pick another sensor' });
    const { container } = render(<MissingState state={state} />);
    expect(q(container, '.missing-state__id')).toBeNull();
    expect(q(container, '.missing-state__line')?.textContent).toBe('Pick another sensor');
  });

  it('renders the hint and the edit-mode action when the state has them', () => {
    const state = describeMissing('needs-setup', {
      line: 'Add a radar map URL',
      hint: 'Any image URL works',
      action: 'Add URL',
    });
    const { container } = render(<MissingState state={state} ghost="frame" />);
    expect(q(container, '.missing-state__hint')?.textContent).toBe('Any image URL works');
    // In the DOM always; the stylesheet shows it only inside .grid-tile--editing.
    expect(q(container, '.missing-state__action')?.textContent).toBe('Add URL');
    // A cue, not a control: nothing here can take focus or a click.
    expect(container.querySelectorAll('button, a, [role="button"], [tabindex]')).toHaveLength(0);
  });

  it('draws a value ghost by default', () => {
    const { container } = render(<MissingState state={describeMissing('no-entity')} />);
    const ghost = q(container, '.missing-state__ghost');
    expect(ghost?.classList.contains('missing-state__ghost--value')).toBe(true);
    expect(ghost?.querySelectorAll('.missing-state__ghost-block')).toHaveLength(1);
  });

  it('draws rows, a frame, or nothing on request', () => {
    const state = describeMissing('empty-collection', { line: 'No mail' });
    const rows = render(<MissingState state={state} ghost="rows" />);
    expect(
      rows.container.querySelectorAll('.missing-state__ghost--rows .missing-state__ghost-block'),
    ).toHaveLength(3);
    rows.unmount();

    const frame = render(<MissingState state={state} ghost="frame" />);
    expect(
      frame.container.querySelectorAll('.missing-state__ghost--frame .missing-state__ghost-block'),
    ).toHaveLength(1);
    frame.unmount();

    const none = render(<MissingState state={state} ghost="none" />);
    expect(q(none.container, '.missing-state__ghost')).toBeNull();
  });

  it('keeps the ghost out of the accessibility tree and free of text', () => {
    for (const ghost of ['value', 'rows', 'frame'] as const) {
      const { container, unmount } = render(
        <MissingState state={describeMissing('offline')} ghost={ghost} />,
      );
      const el = q(container, '.missing-state__ghost');
      expect(el?.getAttribute('aria-hidden')).toBe('true');
      // No digits, no words: an outline must not read as a value.
      expect(el?.textContent).toBe('');
      unmount();
    }
  });

  it('draws the skeleton a pane passes in in place of the stock ghost', () => {
    const { container } = render(
      <MissingState state={describeMissing('no-data')} ghost="rows">
        <svg data-testid="tank-outline" />
      </MissingState>,
    );
    const ghost = q(container, '.missing-state__ghost');
    expect(ghost?.classList.contains('missing-state__ghost--custom')).toBe(true);
    expect(ghost?.getAttribute('aria-hidden')).toBe('true');
    expect(ghost?.querySelector('[data-testid="tank-outline"]')).not.toBeNull();
    expect(q(container, '.missing-state__ghost-block')).toBeNull();
  });
});

describe('MissingTile', () => {
  it('puts the pill and status of the kind on the pane header', () => {
    const state = describeMissing('offline', { since: '14:02', safety: true });
    const { container } = render(<MissingTile label="Basement smoke" state={state} />);
    const tile = q(container, '.tile');
    expect(tile?.classList.contains('tile--warn')).toBe(true);
    expect(q(container, '.tile__label')?.textContent).toBe('Basement smoke');
    expect(q(container, '.tile__word')?.textContent).toBe('Offline');
    expect(q(container, '.tile__body .missing-state__line')?.textContent).toBe('Offline since 14:02');
  });

  it('has no pill for the kinds whose line says it all', () => {
    const { container } = render(<MissingTile label="Mailbox" state={describeMissing('empty-collection')} />);
    expect(q(container, '.tile__word')).toBeNull();
    expect(q(container, '.tile')?.classList.contains('tile--idle')).toBe(true);
  });

  it('is not a button: there is nothing to open', () => {
    const { container } = render(<MissingTile label="Pond" state={describeMissing('no-data')} />);
    const tile = q(container, '.tile');
    expect(tile?.getAttribute('role')).toBeNull();
    expect(tile?.getAttribute('tabindex')).toBeNull();
    expect(tile?.classList.contains('tile--clickable')).toBe(false);
  });

  it('passes the ghost choice through', () => {
    const { container } = render(
      <MissingTile label="Speed" state={describeMissing('no-data')} ghost="rows" />,
    );
    expect(q(container, '.missing-state__ghost--rows')).not.toBeNull();
  });
});
