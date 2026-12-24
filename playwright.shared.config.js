import { defineConfig, devices } from '@playwright/test';
import { offline } from './tests/support/offline.js';

/**
 * The shared-backend suite, against the emulator.
 *
 * These are the only tests that can tell a working backend from a dead one:
 * they read Firestore back over REST and assert what is STORED, not what the
 * page believes. It is its own target so that `npm test` needs no emulator.
 *
 * Every worker has a project of its own and every test a fresh seed (see
 * tests/shared/harness.js), so they run in parallel and in any order.
 *
 *   npm run test:full        starts everything this needs
 */
const PORT = process.env.SHARED_PORT ?? 4184;

export default defineConfig({
    testDir: './tests/shared',
    fullyParallel: true,
    retries: 0,
    workers: Number(process.env.WORKERS ?? 3),
    reporter: [['list']],
    timeout: 150_000,
    expect: { timeout: 15_000 },
    outputDir: 'test-results/shared',
    use: {
        baseURL: `http://w${process.env.TEST_PARALLEL_INDEX ?? 0}.localhost:${PORT}`,
        launchOptions: offline,
        trace: 'off',
        screenshot: 'only-on-failure',
        actionTimeout: 20_000,
    },
    projects: [
        { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1600, height: 1000 } } },
    ],
});
