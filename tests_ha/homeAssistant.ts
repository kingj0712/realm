// The test Home Assistant from the outside: its container, its files, its API.

import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import {
  CONFIG_DIR,
  CONTAINER,
  HA_URL,
  IMAGE,
  PORT,
  STORAGE_FILE,
  TIME_ZONE,
  USERS,
  type Who,
} from './config';

const run = promisify(execFile);
const docker = async (...args: string[]) =>
  (await run('docker', args, { maxBuffer: 64 * 1024 * 1024 })).stdout.trim();

type Json = Record<string, unknown>;
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

// ---- its files ----

const MARK = join(CONFIG_DIR, '.made-by-realm-test-ha');
const INTEGRATION = resolve('custom_components', 'realm');
// What the demo integration does not have: house.yaml, and a few devices in Python.
const HOUSE = resolve('tests_ha', 'house');

// Not default_config: that one looks for devices on the network and talks to the
// cloud. These are the parts the panel meets.
const CONFIGURATION = `
homeassistant:
  name: Test house
  unit_system: metric
  time_zone: ${TIME_ZONE}
  country: US
  # Somewhere in Kansas. The demo integration fills in a place when there is none.
  latitude: 38.5
  longitude: -98.5
  packages:
    house: !include house.yaml

frontend:
config:
history:
logbook:
demo:

recorder:
  # Inside the container. SQLite and a folder shared with Windows do not mix.
  db_url: sqlite:////realm-test.db
  commit_interval: 1

logger:
  default: warning
  logs:
    custom_components.realm: debug
`;

// The block from the README, for the way Realm was installed before.
const YAML_PANEL = `
panel_custom:
  - name: realm-panel
    url_path: realm
    sidebar_title: Realm
    sidebar_icon: mdi:chess-rook
    module_url: /local/realm/realm.js
    embed_iframe: false
    require_admin: false
    trust_external_script: false
`;

// An integration of our own. The manifest is written here and not kept beside the code,
// because hassfest reads every manifest.json in the repo.
async function writeIntegration(domain: string, name: string): Promise<string> {
  const folder = join(CONFIG_DIR, 'custom_components', domain);
  await mkdir(folder, { recursive: true });
  await writeFile(
    join(folder, 'manifest.json'),
    JSON.stringify({
      domain,
      name,
      version: '1.0.0',
      codeowners: [],
      dependencies: [],
      documentation: 'https://example.com',
      iot_class: 'calculated',
    }),
  );
  return folder;
}

async function writeHouse(): Promise<void> {
  const folder = await writeIntegration('test_house', 'Test house');
  for (const file of await readdir(HOUSE)) {
    if (file.endsWith('.py')) await cp(join(HOUSE, file), join(folder, file));
  }
  await cp(join(HOUSE, 'house.yaml'), join(CONFIG_DIR, 'house.yaml'));
}

// The test house starts in a few seconds. A real one can take a minute, and
// browsers are back long before it is done. This makes Realm wait, and nothing
// else: an integration that takes its time, and Realm set up after it.
const SLOW = 'slow_house';
async function writeSlowHouse(seconds: number): Promise<void> {
  const folder = await writeIntegration(SLOW, 'Slow house');
  await writeFile(
    join(folder, '__init__.py'),
    `import asyncio

async def async_setup(hass, config):
    await asyncio.sleep(${seconds})
    return True
`,
  );
  const manifest = join(CONFIG_DIR, 'custom_components', 'realm', 'manifest.json');
  const realm = JSON.parse(await readFile(manifest, 'utf8')) as Json;
  await writeFile(manifest, JSON.stringify({ ...realm, after_dependencies: [SLOW] }, null, 2));
}

export async function writeConfiguration({ yamlPanel = false, slowSeconds = 0 } = {}): Promise<void> {
  await writeHouse();
  if (slowSeconds > 0) await writeSlowHouse(slowSeconds);
  await writeFile(
    join(CONFIG_DIR, 'configuration.yaml'),
    CONFIGURATION + (yamlPanel ? YAML_PANEL : '') + (slowSeconds > 0 ? `\n${SLOW}:\n` : ''),
  );
  if (!yamlPanel) return;
  await mkdir(join(CONFIG_DIR, 'www', 'realm'), { recursive: true });
  await cp(join(INTEGRATION, 'frontend', 'realm.js'), join(CONFIG_DIR, 'www', 'realm', 'realm.js'));
}

async function makeConfigDir(): Promise<void> {
  if (existsSync(CONFIG_DIR) && !existsSync(MARK) && (await readdir(CONFIG_DIR)).length > 0) {
    throw new Error(`${CONFIG_DIR} is not empty and not from this test. Set REALM_HA_DIR to another folder.`);
  }
  await rm(CONFIG_DIR, { recursive: true, force: true });
  await mkdir(join(CONFIG_DIR, '.storage'), { recursive: true });
  await writeFile(MARK, 'npm run test:ha empties this folder every time it starts.\n');
  await writeConfiguration();
  // This one step of the onboarding is done beforehand. It adds integrations that
  // ask the internet for the weather and for radio stations.
  await writeFile(
    join(CONFIG_DIR, '.storage', 'onboarding'),
    JSON.stringify({ version: 4, minor_version: 1, key: 'onboarding', data: { done: ['core_config'] } }),
  );
}

async function copyIntegration(): Promise<void> {
  if (!existsSync(join(INTEGRATION, 'frontend', 'realm.js'))) {
    throw new Error('No bundle in custom_components/realm/frontend. Run npm run build:integration first.');
  }
  await cp(INTEGRATION, join(CONFIG_DIR, 'custom_components', 'realm'), {
    recursive: true,
    filter: (path) => !path.endsWith('__pycache__'),
  });
}

export const storageFile = async (): Promise<Json> =>
  JSON.parse(await readFile(STORAGE_FILE, 'utf8')) as Json;
export const storageFiles = (): Promise<string[]> => readdir(join(CONFIG_DIR, '.storage'));

// ---- its container ----

export async function startContainer(): Promise<void> {
  await removeContainer();
  await makeConfigDir();
  await copyIntegration();
  await docker(
    ...['run', '--detach', '--name', CONTAINER, '--publish', `127.0.0.1:${PORT}:8123`],
    // No name resolves, so nothing in there can reach the internet by accident.
    ...['--dns', '127.0.0.1', '--volume', `${CONFIG_DIR}:/config`, IMAGE],
  );
}

// For REALM_HA_KEEP: carry on with the one from the last run, with today's Realm
// in it. False when there is none.
export async function reuseContainer(): Promise<boolean> {
  const running = await docker('ps', '--filter', `name=^${CONTAINER}$`, '--format', '{{.Names}}');
  if (running !== CONTAINER) return false;
  await writeConfiguration();
  await copyIntegration();
  await restart();
  await untilUp();
  return true;
}

export async function removeContainer(): Promise<void> {
  await docker('rm', '--force', '--volumes', CONTAINER).catch((error: Error) => {
    if (!/No such container/i.test(error.message)) throw error;
  });
}

// A minute to stop, like Home Assistant's own installations: Docker's ten
// seconds can be too short, and then the last writes are lost.
export const restart = (): Promise<string> => docker('restart', '--time', '60', CONTAINER);

export async function containerLog(): Promise<string> {
  const { stdout, stderr } = await run('docker', ['logs', CONTAINER], { maxBuffer: 64 * 1024 * 1024 });
  // It colors its lines.
  // eslint-disable-next-line no-control-regex
  return (stdout + stderr).replace(/\u001b\[[0-9;]*m/g, '');
}

// Python, inside the container.
export async function python(code: string, ...args: string[]): Promise<string> {
  return docker('exec', CONTAINER, 'python3', '-c', code, ...args);
}

// ---- its API ----

export interface Tokens {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: string;
}

const CLIENT_ID = `${HA_URL}/`;

async function answerOf<T>(response: Response, what: string): Promise<T> {
  if (!response.ok) throw new Error(`${what}: ${response.status} ${await response.text()}`);
  return (await response.json()) as T;
}

const post = async <T>(path: string, body: unknown, token?: string): Promise<T> =>
  answerOf<T>(
    await fetch(HA_URL + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
      body: JSON.stringify(body),
    }),
    path,
  );

async function exchange(code: string): Promise<Tokens> {
  const form = new URLSearchParams({ grant_type: 'authorization_code', code, client_id: CLIENT_ID });
  return answerOf(await fetch(`${HA_URL}/auth/token`, { method: 'POST', body: form }), '/auth/token');
}

export async function signIn(who: Who): Promise<Tokens> {
  const { username, password } = USERS[who];
  const flow = await post<{ flow_id: string }>('/auth/login_flow', {
    client_id: CLIENT_ID,
    handler: ['homeassistant', null],
    redirect_uri: CLIENT_ID,
  });
  const done = await post<{ result: string }>(`/auth/login_flow/${flow.flow_id}`, {
    client_id: CLIENT_ID,
    username,
    password,
  });
  return exchange(done.result);
}

export async function untilUp(): Promise<void> {
  const giveUp = Date.now() + 120_000;
  while (Date.now() < giveUp) {
    // The web server is there before everything else is, hence the second half.
    const up = await fetch(`${HA_URL}/manifest.json`).catch(() => null);
    if (up?.ok && (await isRunning())) return;
    await wait(300);
  }
  throw new Error(`Home Assistant did not come up. Its log:\n${await containerLog()}`);
}

let admin: Tokens | null = null;
async function adminToken(): Promise<string> {
  admin ??= await signIn('admin');
  return admin.access_token;
}

// Before there is an account it cannot be asked. The web server will do then.
async function isRunning(): Promise<boolean> {
  const steps = await fetch(`${HA_URL}/api/onboarding`).catch(() => null);
  if (steps?.ok) {
    const list = (await steps.json()) as Array<{ step: string; done: boolean }>;
    if (list.some(({ step, done }) => step === 'user' && !done)) return true;
  }
  const config = await fetch(`${HA_URL}/api/config`, {
    headers: { authorization: `Bearer ${await adminToken()}` },
  }).catch(() => null);
  return !!config?.ok && ((await config.json()) as { state: string }).state === 'RUNNING';
}

export async function onboard(): Promise<void> {
  const { name, username, password } = USERS.admin;
  const { auth_code } = await post<{ auth_code: string }>('/api/onboarding/users', {
    name,
    username,
    password,
    client_id: CLIENT_ID,
    language: 'en',
  });
  admin = await exchange(auth_code);
  await post('/api/onboarding/analytics', {}, admin.access_token);
  await post(
    '/api/onboarding/integration',
    { client_id: CLIENT_ID, redirect_uri: CLIENT_ID },
    admin.access_token,
  );
}

export async function createViewer(): Promise<void> {
  const { name, username, password } = USERS.viewer;
  const socket = await Socket.open('admin');
  const { user } = await socket.call<{ user: { id: string } }>('config/auth/create', {
    name,
    group_ids: ['system-users'],
    local_only: false,
  });
  await socket.call('config/auth_provider/homeassistant/create', { user_id: user.id, username, password });
  socket.close();
}

// As if nobody had ever saved a dashboard.
export async function forgetDashboard(): Promise<void> {
  await removeRealm();
  await rm(STORAGE_FILE, { force: true });
  await addRealm();
}

// "Add integration", with one form to fill in. Nothing happens when it is there already.
export async function addIntegration(handler: string, form: Json = {}): Promise<void> {
  const token = await adminToken();
  const flows = '/api/config/config_entries/flow';
  const flow = await post<{ flow_id: string }>(flows, { handler }, token);
  await post(`${flows}/${flow.flow_id}`, form, token);
}
export const addRealm = (): Promise<void> => addIntegration('realm');

const ENTRIES = '/api/config/config_entries/entry';
async function realmEntry(): Promise<string> {
  const entries = await answerOf<Array<{ entry_id: string; domain: string }>>(
    await fetch(HA_URL + ENTRIES, { headers: { authorization: `Bearer ${await adminToken()}` } }),
    ENTRIES,
  );
  return `${ENTRIES}/${entries.find(({ domain }) => domain === 'realm')!.entry_id}`;
}

export async function removeRealm(): Promise<void> {
  const headers = { authorization: `Bearer ${await adminToken()}` };
  const entry = await realmEntry();
  await answerOf(await fetch(HA_URL + entry, { method: 'DELETE', headers }), entry);
}

// "Reload" on the integrations page.
export const reloadRealm = async (): Promise<unknown> =>
  post(`${await realmEntry()}/reload`, {}, await adminToken());

export interface EntityState {
  state: string;
  attributes: Json;
}
export const stateOf = async (entityId: string): Promise<EntityState> =>
  answerOf(
    await fetch(`${HA_URL}/api/states/${entityId}`, {
      headers: { authorization: `Bearer ${await adminToken()}` },
    }),
    entityId,
  );
export const setState = async (entityId: string, state: string): Promise<unknown> =>
  post(
    `/api/states/${entityId}`,
    { state, attributes: (await stateOf(entityId)).attributes },
    await adminToken(),
  );

// Something happens in the house, and not in Realm. `data` has the entity_id.
export const callService = async (name: string, data: Json): Promise<unknown> =>
  post(`/api/services/${name.replace('.', '/')}`, data, await adminToken());

// One websocket connection, as somebody. Refusals reject with { code, message }.
export class Socket {
  readonly events: Json[] = [];
  private count = 0;
  private waiting = new Map<number, { resolve: (v: unknown) => void; reject: (e: unknown) => void }>();
  private constructor(private readonly socket: WebSocket) {}

  static async open(who: Who): Promise<Socket> {
    const token = who === 'admin' ? await adminToken() : (await signIn(who)).access_token;
    const ws = new WebSocket(`${HA_URL.replace('http', 'ws')}/api/websocket`);
    const socket = new Socket(ws);
    await new Promise<void>((resolveOpen, reject) => {
      ws.onerror = () => reject(new Error('No websocket connection to the test Home Assistant'));
      ws.onmessage = ({ data }) => {
        const message = JSON.parse(String(data)) as Json & { id: number };
        if (message.type === 'auth_required') ws.send(JSON.stringify({ type: 'auth', access_token: token }));
        else if (message.type === 'auth_ok') resolveOpen();
        else if (message.type === 'auth_invalid') reject(new Error('The token was refused'));
        else if (message.type === 'event') socket.events.push(message.event as Json);
        else if (message.type === 'result') {
          const call = socket.waiting.get(message.id);
          socket.waiting.delete(message.id);
          if (message.success) call?.resolve(message.result);
          else call?.reject(message.error);
        }
      };
    });
    return socket;
  }

  call<T = unknown>(type: string, data: Json = {}): Promise<T> {
    const id = ++this.count;
    this.socket.send(JSON.stringify({ id, type, ...data }));
    return new Promise((resolveCall, reject) => {
      this.waiting.set(id, { resolve: resolveCall as (v: unknown) => void, reject });
    });
  }

  close(): void {
    this.socket.close();
  }
}

// What is stored now, asked the way the panel asks.
export async function shared(): Promise<{ revision: number; dashboard: Json | null; snapshots: Json[] }> {
  const socket = await Socket.open('admin');
  await socket.call('realm/subscribe');
  while (socket.events.length < 2) await wait(20);
  socket.close();
  const [dashboard, snapshots] = socket.events;
  return {
    revision: dashboard.revision as number,
    dashboard: dashboard.dashboard as Json | null,
    snapshots: snapshots.snapshots as Json[],
  };
}

export const sharedTabs = async (): Promise<string[]> =>
  (((await shared()).dashboard?.tabs ?? []) as Array<{ name: string }>).map(({ name }) => name);

// Put a dashboard there from nowhere in particular, whatever was there before.
export async function store(dashboard: Json): Promise<void> {
  const { revision } = await shared();
  const socket = await Socket.open('admin');
  await socket.call('realm/dashboard/save', {
    dashboard,
    base_revision: revision,
    client_id: 'the-test-itself',
  });
  socket.close();
}

// Give a sensor a past: readings from before the container existed, written where
// the recorder keeps them. Everything after that, the API and the panel, treats
// them like any other.
export async function recordPast(
  entityId: string,
  readings: Array<{ at: number; state: string }>,
): Promise<void> {
  const code = `
import json, sqlite3, sys
db = sqlite3.connect("/realm-test.db", timeout=20)
# The unit is in the attributes, which stay the same from row to row.
(meta, attributes) = db.execute(
    "select metadata_id, attributes_id from states join states_meta using (metadata_id)"
    " where states_meta.entity_id = ? order by state_id desc limit 1",
    (sys.argv[1],),
).fetchone()
db.executemany(
    "insert into states (state, metadata_id, attributes_id, last_updated_ts, origin_idx) values (?, ?, ?, ?, 0)",
    [(r["state"], meta, attributes, r["at"] / 1000) for r in json.loads(sys.argv[2])],
)
db.commit()
`;
  await python(code, entityId, JSON.stringify(readings));
}

export async function recordedNumbers(entityId: string, sinceMs: number): Promise<number[]> {
  const path = `/api/history/period/${new Date(Date.now() - sinceMs).toISOString()}?filter_entity_id=${entityId}`;
  const [rows] = await answerOf<Array<Array<{ state: string }>>>(
    await fetch(HA_URL + path, { headers: { authorization: `Bearer ${await adminToken()}` } }),
    path,
  );
  return rows.map(({ state }) => Number(state)).filter(Number.isFinite);
}

// ---- statistics ----

export interface StatisticsHour {
  // Epoch ms, on the hour.
  start: number;
  // Of something that is measured.
  mean?: number;
  min?: number;
  max?: number;
  // Of something that is counted: what the meter showed at the end of it, and the total.
  state?: number;
  sum?: number;
}

// The hours of a sensor from before the container existed, by the way Home Assistant has
// for it. Waits until they can be read, because the recorder does it in its own time.
export async function importStatistics(
  entityId: string,
  kind: { unit: string; unitClass: string },
  hours: readonly StatisticsHour[],
): Promise<void> {
  const counts = hours[0].sum != null;
  const socket = await Socket.open('admin');
  await socket.call('recorder/import_statistics', {
    metadata: {
      statistic_id: entityId,
      source: 'recorder',
      name: null,
      unit_of_measurement: kind.unit,
      unit_class: kind.unitClass,
      has_sum: counts,
      mean_type: counts ? 0 : 1,
    },
    stats: hours.map((hour) => ({ ...hour, start: new Date(hour.start).toISOString() })),
  });
  const giveUp = Date.now() + 20_000;
  for (;;) {
    const rows = await socket.call<Record<string, unknown[] | undefined>>(
      'recorder/statistics_during_period',
      {
        start_time: new Date(hours[0].start).toISOString(),
        statistic_ids: [entityId],
        period: 'hour',
        types: ['state', 'mean'],
      },
    );
    if ((rows[entityId]?.length ?? 0) >= hours.length) break;
    if (Date.now() > giveUp) throw new Error(`The statistics of ${entityId} did not arrive`);
    await wait(200);
  }
  socket.close();
}

// The first message of a subscription, as somebody else who asks.
export async function firstMessage<T>(type: string, data: Json): Promise<T> {
  const socket = await Socket.open('admin');
  await socket.call(type, data);
  while (socket.events.length === 0) await wait(20);
  socket.close();
  return socket.events[0] as T;
}
