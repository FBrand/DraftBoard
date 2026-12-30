import { defineConfig } from '@playwright/test';
import shared from './playwright.shared.config.js';

/**
 * The go-live suite: every action on screen, see tests/golive/INVENTORY.md. Not part of test:full.
 *
 *   sh scripts/full-suite.sh --config playwright.golive.config.js
 */
export default defineConfig({
    ...shared,
    testDir: './tests/golive/shared',
    outputDir: 'test-results/golive',
    projects: [{ ...shared.projects[0], name: 'shared' }],
});
