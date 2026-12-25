// Before the first test: a new Home Assistant, set up the way a person would.
// After the last one: the container goes, the config folder stays.

import { CONFIG_DIR, CONTAINER, HA_URL, KEEP } from './config';
import {
  addRealm,
  createViewer,
  onboard,
  removeContainer,
  reuseContainer,
  startContainer,
  untilUp,
} from './homeAssistant';

export default async function setup(): Promise<() => Promise<void>> {
  const clean = async () => {
    if (KEEP) console.log(`\n${CONTAINER} is still running: ${HA_URL}, accounts in tests_ha/config.ts`);
    else await removeContainer();
    console.log(`Its config folder: ${CONFIG_DIR}`);
  };
  try {
    const started = Date.now();
    if (KEEP && (await reuseContainer())) return clean;
    await startContainer();
    await untilUp();
    await onboard();
    await untilUp();
    await createViewer();
    await addRealm();
    console.log(`Home Assistant is up after ${Math.round((Date.now() - started) / 1000)} s`);
  } catch (error) {
    // Playwright runs no teardown when the setup fails.
    await clean();
    throw error;
  }
  return clean;
}
