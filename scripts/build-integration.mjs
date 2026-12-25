import { cp, mkdir, stat } from 'node:fs/promises';
import { resolve } from 'node:path';

// Puts the built bundle inside the integration, which serves it from there.
// Git ignores the copy: a release gets its own from .github/workflows/release.yml.
//
// Without the sourcemap on purpose. It is five times the size of the bundle and
// would go to everyone who installs Realm.
const SOURCE = resolve('dist', 'realm.js');
const TARGET_DIR = resolve('custom_components', 'realm', 'frontend');
const TARGET_FILE = resolve(TARGET_DIR, 'realm.js');

try {
  await stat(SOURCE);
} catch {
  console.error(`Build artifact missing: ${SOURCE}`);
  console.error('Run `npm run build:integration`, which builds it first.');
  process.exit(1);
}

await mkdir(TARGET_DIR, { recursive: true });
await cp(SOURCE, TARGET_FILE);

console.log(`Bundled: ${SOURCE} -> ${TARGET_FILE}`);
