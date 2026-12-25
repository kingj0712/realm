import { describe, expect, it } from 'vitest';
import type { SyncNotice, SyncPhase, SyncProblem, SyncState } from '../state/sync/engine';
import { noticeToast, replacement, saveStatus, storageMessage } from './storageCopy';

const state = (phase: SyncPhase, rest: Partial<SyncState> = {}): SyncState => ({
  phase,
  ready: true,
  shared: true,
  unsaved: false,
  keepsEdits: true,
  canEdit: true,
  canMove: false,
  moving: false,
  newerWaiting: false,
  sharedWaiting: false,
  swapped: null,
  theirRevision: null,
  resolving: false,
  problem: null,
  ...rest,
});
const line = (s: SyncState) => {
  const status = saveStatus(s);
  return status && [status.label, status.detail].filter(Boolean).join(', ');
};

describe('what the toolbar says', () => {
  it.each<[string | null, SyncState]>([
    [null, state('local', { shared: false })],
    ['Saved', state('saved')],
    ['Saving', state('dirty', { unsaved: true })],
    ['Saving', state('saving', { unsaved: true })],
    ['Connecting', state('connecting')],
    ['Not saved yet, connecting to Home Assistant', state('connecting', { unsaved: true })],
    ['Offline, changes will wait on this device', state('offline', { problem: 'offline' })],
    [
      'Not saved yet, no connection to Home Assistant',
      state('offline', { problem: 'offline', unsaved: true }),
    ],
    [
      'Not saved yet, Realm is off in Home Assistant',
      state('offline', { problem: 'missing', unsaved: true }),
    ],
    [
      'Not saved yet, the dashboard is larger than 2 MB',
      state('dirty', { problem: 'too-large', unsaved: true }),
    ],
    // The bar right under it says why.
    ['Not saved yet', state('conflict', { unsaved: true })],
    [
      'Not saved yet, keep this page open',
      state('offline', { problem: 'offline', unsaved: true, keepsEdits: false }),
    ],
    ['Offline, changes cannot wait on this device', state('offline', { keepsEdits: false })],
    ['View only, only administrators can change this dashboard', state('view-only', { canEdit: false })],
  ])('%s', (text, s) => {
    expect(line(s)).toBe(text);
  });
});

describe('the bar', () => {
  const bar = (s: SyncState, isEditing = false) => storageMessage(s, isEditing);
  const unsaved = (problem: SyncProblem | null, rest: Partial<SyncState> = {}) =>
    state('dirty', { problem, unsaved: true, ...rest });

  it('is only there when there is something to say', () => {
    expect(bar(state('local', { shared: false }))).toBeNull();
    expect(bar(state('saved'))).toBeNull();
    expect(bar(state('offline', { problem: 'offline' }))).toBeNull();
    expect(bar(unsaved(null))).toBeNull();
    expect(bar(state('local', { shared: false, canMove: true }))?.action).toBe('move');
    expect(bar(state('saved', { newerWaiting: true }))?.action).toBe('show-newer');
    expect(bar(state('conflict', { unsaved: true }))?.action).toBe('choose');
    expect(bar(state('view-only', { problem: 'outdated' }))?.action).toBe('reload');
  });

  it('says after Done that the last changes are not saved, and why', () => {
    expect(bar(unsaved('offline'))).toEqual({
      text: 'Your last changes are not saved yet: there is no connection to Home Assistant.',
      late: true,
    });
    // The toolbar has it while editing.
    expect(bar(unsaved('offline'), true)).toBeNull();
    // Nobody should wait for what is not going to happen.
    for (const problem of ['too-large', 'invalid'] as const) {
      expect(bar(unsaved(problem))?.text).toMatch(/not saved: .* tries again after the next change/);
    }
    expect(bar(unsaved('offline', { keepsEdits: false }))?.text).toMatch(/Keep this page open/);
  });

  it('stays through a move, without a button to press twice', () => {
    const moving = { shared: false, moving: true };
    expect(bar(state('local', moving))).toEqual({ text: 'Saving in Home Assistant', inPage: true });
    expect(bar(state('local', { ...moving, problem: 'offline' }))?.text).toMatch(
      /when the connection is back/,
    );
    expect(bar(state('local', { ...moving, problem: 'missing' }))?.text).toMatch(/as soon as/);
  });

  it('never calls another dashboard a change to this one', () => {
    const text = bar(state('local', { shared: false, sharedWaiting: true }), true)!.text;
    expect(text).toMatch(/^Another dashboard/);
    expect(text).toMatch(/Yours stays in this browser/);
  });

  it('tells whose dashboard was swapped where it is, administrator or not', () => {
    const swapped = { swapped: 'browser-dashboard' };
    expect(bar(state('saved', swapped))).toMatchObject({ action: 'snapshots', canDismiss: true });
    expect(bar(state('view-only', { ...swapped, canEdit: false }))).toMatchObject({
      action: 'export',
      canDismiss: true,
    });
  });
});

it('keeps what is there under a name that says why, whatever takes its place', () => {
  const now = { tabs: 2, panes: 4 };
  const of = (what: 'reset' | 'import' | 'restore', shared: boolean) => replacement(what, shared, now);
  expect(['reset', 'import', 'restore'].map((what) => of(what as 'reset', true).snapshot)).toEqual([
    'Before reset',
    'Before import',
    'Before restore',
  ]);
  expect(of('restore', true).done).toMatchObject({
    title: 'Snapshot restored',
    detail: 'The one before is in Snapshots: "Before restore".',
  });
  // Asked in the row of the snapshot, and not a second time.
  expect(of('restore', true).question).toBeNull();
  expect(of('reset', false).question).not.toBeNull();
});

it('keeps to short, plain words', () => {
  const problems: SyncProblem[] = [
    'offline',
    'missing',
    'no-answer',
    'not-written',
    'outdated',
    'too-large',
    'invalid',
  ];
  const notices: SyncNotice[] = [
    { type: 'moved' },
    { type: 'not-moved', code: 'too_large' },
    { type: 'not-moved', code: 'missing' },
    { type: 'set-aside' },
    { type: 'snapshot-kept-here', code: 'too_many' },
    { type: 'snapshot-kept-here', code: 'something new' },
    { type: 'snapshot-unchanged', code: 'no-room' },
    { type: 'no-copy' },
  ];
  const words = [
    ...problems.map((problem) => line(state('dirty', { problem, unsaved: true }))),
    ...notices.map((n) => `${noticeToast(n).title} ${noticeToast(n).detail}`),
  ];
  for (const text of words) {
    expect(text).not.toMatch(/undefined|\u2014|revision|sync/i);
  }
});
