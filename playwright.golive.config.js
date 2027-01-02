import { defineConfig, devices } from '@playwright/test';
import shared from './playwright.shared.config.js';
import csv from './playwright.csv.config.js';

/**
 * The go-live suite: every action on screen, see tests/golive/INVENTORY.md. Not part of test:full.
 *
 *   sh scripts/full-suite.sh --config playwright.golive.config.js
 */
export default defineConfig({
    ...shared,
    outputDir: 'test-results/golive',
    projects: [
        { ...shared.projects[0], name: 'shared', testDir: './tests/golive/shared' },
        { ...csv.projects[0], name: 'csv', testDir: './tests/golive/csv', use: { ...csv.projects[0].use, ...csv.use } },
        { name: 'phone', testDir: './tests/golive/phone',
            use: { ...devices['Pixel 5'], viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
    ],
});
