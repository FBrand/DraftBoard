import { test, expect } from './harness';
import { settled, tab, TAB } from '../support/viewer';

// A browser that blocks site data: every access throws. The app opens and says
// that nothing is kept. Needs the full suite's three servers.
const BUILDS = {
    firebase: null,
    local: `http://localhost:${process.env.PORT ?? 4183}`,
    csv: `http://localhost:${process.env.CSV_PORT ?? 4185}`,
};

for (const [build, base] of Object.entries(BUILDS)) {
    test(`with storage blocked the app opens, shows every stage and says so: ${build}`, async ({ browser }) => {
        test.setTimeout(180_000);
        const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, ...(base ? { baseURL: base } : {}) });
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
}
