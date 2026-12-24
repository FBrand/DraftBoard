import { defineConfig } from '@playwright/test';
import fast from './playwright.fast.config.js';
import shared from './playwright.shared.config.js';

/**
 * Both browser suites from one pool of workers, so none stands idle while the
 * other suite finishes. The shared one first: its tests are the longest.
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
    projects: [project('shared', shared), project('local', fast)],
});
