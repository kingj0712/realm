import { cp, mkdir, stat } from 'node:fs/promises';
import { basename, resolve } from 'node:path';

// Copies the integration, bundle included, to your HA `/config/custom_components/`
// share. Default targets the author's setup; set REALM_DEPLOY_INTEGRATION_TARGET to
// override for your own HA install (the realm folder itself, any path your machine
// can write to).
//
// Only adds and overwrites, never deletes: a wrong target must not be able to
// empty a folder of a running house. A Python file that was removed here stays
// behind there, which does no harm because nothing imports it.
const TARGET_DIR =
  process.env.REALM_DEPLOY_INTEGRATION_TARGET || '\\\\homeassistant.local\\config\\custom_components\\realm';
const SOURCE = resolve('custom_components', 'realm');
const BUNDLE = resolve(SOURCE, 'frontend', 'realm.js');

try {
  await stat(BUNDLE);
} catch {
  console.error(`The bundle is not in the integration: ${BUNDLE}`);
  console.error('Run `npm run build:integration` first (or `npm run deploy:integration` to do both).');
  process.exit(1);
}

await mkdir(TARGET_DIR, { recursive: true });
await cp(SOURCE, TARGET_DIR, {
  recursive: true,
  // Compiled for whatever Python ran the tests here, not for the one over there.
  filter: (path) => basename(path) !== '__pycache__',
});

console.log(`Deployed: ${SOURCE} -> ${TARGET_DIR}`);
console.log('Restart Home Assistant to load it. If only the panel changed, reloading Realm is enough.');
