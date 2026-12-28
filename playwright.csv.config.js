import { defineConfig, devices } from '@playwright/test';
import { offline } from './tests/support/offline.js';

/**
 * The CSV version, built by scripts/build-csv.sh and served as it is. The full
 * suite runs it as one of its projects.
 */
const port = Number(process.env.CSV_PORT ?? 4185);

export default defineConfig({
    testDir: './tests/csv',
    fullyParallel: true,
    reporter: [['list']],
    timeout: 75_000,
    expect: { timeout: 15_000 },
    use: { baseURL: `http://localhost:${port}`, launchOptions: offline, actionTimeout: 20_000 },
    projects: [{ name: 'csv', use: { ...devices['Desktop Chrome'], viewport: { width: 1600, height: 1000 } } }],
    webServer: process.env.NO_WEBSERVER ? undefined : {
        command: `sh scripts/build-csv.sh dist-full-csv && node tests/support/serve.mjs dist-full-csv ${port}`,
        url: `http://localhost:${port}`,
        reuseExistingServer: true,
        timeout: 180_000,
    },
});
