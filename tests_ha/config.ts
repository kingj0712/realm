// Everything the test Home Assistant is made of, in one place.
//
// The accounts are throwaway: they exist inside one container, on this machine
// only, for as long as the test runs. Never put a real one here.

import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Pinned, so a run that turns red did so because of us. Raise it by hand when
// Home Assistant has a new stable version.
export const IMAGE = 'ghcr.io/home-assistant/home-assistant:2026.12.3';
export const CONTAINER = 'realm-ha-test';
export const PORT = 8124;
// The address and not "localhost": the port is only open on IPv4.
export const HA_URL = `http://127.0.0.1:${PORT}`;

export const USERS = {
  admin: { name: 'Test Admin', username: 'test-admin', password: 'only-inside-the-test-container' },
  viewer: { name: 'Test Viewer', username: 'test-viewer', password: 'only-inside-the-test-container' },
} as const;
export type Who = keyof typeof USERS;

export const TIME_ZONE = 'America/New_York';

// Its /config. Emptied at the start of every run, and left behind afterwards, so
// a failed run can be looked into. The setup refuses a folder it did not make.
export const CONFIG_DIR = process.env.REALM_HA_DIR || join(tmpdir(), 'realm-ha-test');

// Leave the container running at the end, to click around in, and carry on with it
// the next time. Without the setup a run starts in seconds.
export const KEEP = process.env.REALM_HA_KEEP === '1';

// Save screenshots of every scene into this folder.
export const SHOTS = process.env.REALM_HA_SHOTS;

export const STORAGE_FILE = join(CONFIG_DIR, '.storage', 'realm');
