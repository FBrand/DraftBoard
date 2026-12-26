import { test, expect } from './harness';
import { settled, tab, TAB } from '../support/viewer';

// The user: "no changes of behaviour besed on backend. only login." Signed out,
// the three builds offer the same things. Needs the full suite's three servers.
const BUILDS = {
    shared: null,
    local: `http://localhost:${process.env.PORT ?? 4183}`,
    csv: `http://localhost:${process.env.CSV_PORT ?? 4185}`,
};

async function offered(browser, base) {
    const context = await browser.newContext(base ? { baseURL: base } : {});
    const page = await context.newPage();
    await page.goto('/?view=draft');
    await settled(page);
    const texts = async locator => (await locator.allInnerTexts())
        .map(t => t.replace(/\s+/g, ' ').trim()).filter(t => t && !/^Sign in/.test(t));
    const menu = async (trigger) => {
        if (!await trigger.count()) return [];
        await trigger.first().click();
        const items = await texts(page.getByRole('menuitem'));
        await page.keyboard.press('Escape');
        return items;
    };
    const out = { manage: await menu(page.locator('.view-tabbar-actions .app-menu-trigger')) };
    for (const view of Object.keys(TAB)) {
        await tab(page, view);
        const read = async () => ({
            bar: await texts(page.locator('.top-panel button, .official-bar button, .switcher-label')),
            more: await menu(page.locator('.top-panel').getByRole('button', { name: /^More/ })),
        });
        // Boards and charts arrive after the page does: read until it holds still.
        let before = '', now = await read();
        while (JSON.stringify(now) !== before) {
            before = JSON.stringify(now);
            await page.waitForTimeout(3000);
            now = await read();
        }
        out[view] = now;
    }
    await context.close();
    return out;
}

test('every bar and menu is the same on the three builds, signed out', async ({ browser }) => {
    test.setTimeout(240_000);
    const shared = await offered(browser, BUILDS.shared);
    expect(await offered(browser, BUILDS.local), 'local against firebase').toEqual(shared);
    expect(await offered(browser, BUILDS.csv), 'csv against firebase').toEqual(shared);
});
