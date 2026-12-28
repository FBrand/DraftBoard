import { defineConfig } from '@playwright/test';
import fast from './playwright.fast.config.js';
import phone from './playwright.phone.config.js';
import shared from './playwright.shared.config.js';

/**
 * Five tests in about a minute: does the app work at all, on both builds and on
 * a phone. What exactly is broken is the full suite's to say.
 *
 *   npm run test:smoke
 */
const on = (name, config, use) => ({ name, testMatch: `${name}.spec.js`, use: { ...config.use, ...use } });

export default defineConfig({
    testDir: './tests/smoke',
    globalSetup: fast.globalSetup,
    fullyParallel: true,
    retries: 0,
    workers: Number(process.env.WORKERS ?? 3),
    reporter: [['list']],
    // One that hangs has failed: the whole run is meant to take a minute.
    timeout: 60_000,
    expect: { timeout: 15_000 },
    outputDir: 'test-results',
    projects: [
        // The longest first, so that no worker is left alone with it.
        on('shared', shared, shared.projects[0].use),
        on('visitor', fast, fast.projects[0].use),
        on('phone', fast, phone.projects[0].use),
    ],
});
