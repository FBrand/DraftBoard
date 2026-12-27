import { test, expect } from './harness';
import { settled, tab, TAB } from '../support/viewer';

// A browser that blocks site data: every access throws. The app opens and says
// that nothing is kept. The CSV builds' half is in tests/csv/files.spec.js.
test('with storage blocked the app opens, shows every stage and says so: firebase', async ({ browser }) => {
    test.setTimeout(180_000);
    const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
    await context.addInitScript(() => {
        for (const name of ['localStorage', 'sessionStorage', 'indexedDB']) {
            Object.defineProperty(window, name, {
                configurable: true,
                get() { throw new DOMException('blocked', 'SecurityError'); },
            });
        }
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('/?view=draft');
    await settled(page);
    for (const view of Object.keys(TAB)) await tab(page, view);

    await expect(page.locator('.sync-status')).toContainText(/could not be read/i);
    expect(errors).toEqual([]);
    await context.close();
});
