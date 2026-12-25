import { describe, expect, it } from 'vitest';
import type { SyncNotice, SyncPhase, SyncProblem, SyncState } from '../state/sync/engine';
import { noticeToast, saveStatus, storageMessage } from './storageCopy';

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
      'Not saved yet, Realm is not running in Home Assistant',
      state('offline', { problem: 'missing', unsaved: true }),
    ],
    [
      'Not saved yet, the dashboard is larger than 2 MB',
      state('dirty', { problem: 'too-large', unsaved: true }),
    ],
    ['Not saved yet, also changed on another device', state('conflict', { unsaved: true })],
    ['View only, only administrators can change this dashboard', state('view-only', { canEdit: false })],
  ])('%s', (text, s) => {
    expect(line(s)).toBe(text);
  });
});

describe('the bar', () => {
  it('is only there when there is something to decide', () => {
    expect(storageMessage(state('local', { shared: false }))).toBeNull();
    expect(storageMessage(state('saved'))).toBeNull();
    expect(storageMessage(state('offline', { problem: 'offline', unsaved: true }))).toBeNull();
    expect(storageMessage(state('local', { shared: false, canMove: true }))?.action).toBe('move');
    expect(storageMessage(state('saved', { newerWaiting: true }))?.action).toBe('show-newer');
    expect(storageMessage(state('conflict', { unsaved: true }))?.action).toBe('choose');
    expect(storageMessage(state('view-only', { problem: 'outdated' }))?.action).toBe('reload');
  });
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
