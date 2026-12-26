import { test, expect } from './harness';
import { example, serve } from '../csv/helpers';
import { closeSeasons, openSeasons, settled, tab, TAB } from '../support/viewer';
import { more } from '../support/header';

// The user: "no changes of behaviour besed on backend. only login." Signed out,
// the three builds offer the same things. Needs the full suite's three servers.
const BUILDS = {
    shared: null,
    local: `http://localhost:${process.env.PORT ?? 4183}`,
    csv: `http://localhost:${process.env.CSV_PORT ?? 4185}`,
};

/** The example data has one faulty row, which "Data problems…" reports. That is the data, not the build. */
const sound = () => {
    const files = example();
    const rows = files['2026/picks.csv'].split('\n');
    files['2026/picks.csv'] = rows.filter((r, i) => !r.includes('Kobe Barnes') || i === rows.findIndex(x => x.includes('Kobe Barnes'))).join('\n');
    return files;
};

async function offered(browser, base, files) {
    const context = await browser.newContext(base ? { baseURL: base } : {});
    const page = await context.newPage();
    if (files) await serve(page, files);
    await page.goto('/?view=draft');
    await settled(page);
    const texts = async locator => (await locator.allInnerTexts())
        .map(t => t.replace(/\s+/g, ' ').trim()).filter(t => t && !/^Sign in/.test(t));
    const menu = async (trigger) => {
        if (!await trigger.count()) return [];
        await trigger.first().click();
        // Read before it has opened, a menu is empty: seen with the three builds read at once.
        await expect(page.getByRole('menuitem').first()).toBeVisible();
        const items = await texts(page.getByRole('menuitem'));
        await page.keyboard.press('Escape');
        return items;
    };
    const out = { manage: await menu(page.locator('.view-tabbar-actions .app-menu-trigger')) };
    await openSeasons(page);
    out.seasons = await texts(page.locator('.season-modal button, .season-modal label, .season-note'));
    await closeSeasons(page);

    const read = async () => ({
        bar: await texts(page.locator('.top-panel button, .official-bar button, .switcher-label')),
        // The one difference that depends on somebody being able to sign in.
        status: (await texts(page.locator('.lead-control, .official-bar-state, .season-banner, .pick-label')))
            .filter(t => t !== 'No live draft yet'),
        more: await menu(page.locator('.top-panel').getByRole('button', { name: /^More/ })),
    });
    // Boards and charts arrive after the page does: read until it holds still.
    const look = async (view) => {
        await tab(page, view);
        let before = '', now = await read();
        while (JSON.stringify(now) !== before) {
            before = JSON.stringify(now);
            await page.waitForTimeout(3000);
            now = await read();
        }
        return now;
    };
    for (const view of Object.keys(TAB)) out[view] = await look(view);
    // Where a viewer works: the draft on their own.
    await tab(page, 'draft');
    await more(page, 'Draft on your own');
    for (const view of ['draft', 'udfa']) out[`own ${view}`] = await look(view);
    await context.close();
    return out;
}

test('every bar and menu is the same on the three builds, signed out', async ({ browser }) => {
    test.setTimeout(400_000);
    // At once: each waits for its screens to hold still, which is most of the time taken.
    const [shared, local, csv] = await Promise.all([
        offered(browser, BUILDS.shared), offered(browser, BUILDS.local), offered(browser, BUILDS.csv, sound()),
    ]);
    expect(local, 'local against firebase').toEqual(shared);
    expect(csv, 'csv against firebase').toEqual(shared);
});
