import { defineConfig, devices } from '@playwright/test';
import { HA_URL, TIME_ZONE } from './tests_ha/config';

// The panel and the integration together, in a real Home Assistant in Docker:
// npm run test:ha. Not part of npm run test:e2e and not in CI, it needs Docker,
// a large image and a few minutes. See the README, Development.
//
// One worker, one file after the other: there is one Home Assistant, and some
// tests restart it.
export default defineConfig({
  testDir: './tests_ha',
  testMatch: '**/*.spec.ts',
  globalSetup: './tests_ha/setup.ts',
  outputDir: './test-results/ha',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  retries: 0,
  workers: 1,
  reporter: [['list']],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: HA_URL,
    // Without a limit a click that cannot land waits for the end of the test.
    actionTimeout: 15_000,
    timezoneId: TIME_ZONE,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
