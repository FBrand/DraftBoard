import { defineConfig } from '@playwright/test';
import fast from './playwright.fast.config.js';
import phone from './playwright.phone.config.js';
import shared from './playwright.shared.config.js';
import csv from './playwright.csv.config.js';

/**
 * The browser suites (shared, local, CSV), the local one on a phone as well, from one pool of
 * workers, so none stands idle. The shared one first: its tests are the longest.
 */
const project = (name, config) => ({
    ...config.projects[0], name, testDir: config.testDir, timeout: config.timeout,
    use: { ...config.projects[0].use, ...config.use, viewport: { width: 1600, height: 1000 } },
});

export default defineConfig({
    globalSetup: fast.globalSetup,
    fullyParallel: true,
    workers: Number(process.env.WORKERS ?? 4),
    reporter: [['list']],
    expect: { timeout: 15_000 },
    outputDir: 'test-results',
    projects: [
        project('shared', shared),
        project('local', fast),
        project('csv', csv),
        { ...phone.projects[0], testDir: fast.testDir, timeout: fast.timeout, use: { ...fast.use, ...phone.projects[0].use } },
    ],
});
