import { readFileSync } from 'node:fs';
import { test, expect } from './harness';
import { expectTagged, listed, newBoard, ownLayer, reload, reloading, row, settled, tab, tag } from '../support/viewer';
import { dragTo } from '../fast/helpers';

// What has to survive now that the data is in IndexedDB.
// Needs the full suite's three servers.
const BUILDS = {
    firebase: null,
    local: `http://localhost:${process.env.PORT ?? 4183}`,
    csv: `http://localhost:${process.env.CSV_PORT ?? 4185}`,
};
const PLAYER = 'Fernando Mendoza';

const visitor = (browser, base) => browser.newContext({ viewport: { width: 1600, height: 900 }, ...(base ? { baseURL: base } : {}) });

async function visit(context, view) {
    const page = await context.newPage();
    await page.goto(`/?view=${view}`);
    await settled(page);
    return page;
}

/** The file as somebody exported it in this browser: their charts carry who they are. */
async function asTheirs(page, build) {
    const text = readFileSync(`tests/fixtures/sessions/${build}.json`, 'utf8');
    if (build === 'local') return text;
    const slot = page.locator('.roster-grid .rv-slot.filled').first();
    await expect(slot).toBeVisible({ timeout: 30_000 });
    await dragTo(page, slot, page.locator('.roster-ir').first());
    const me = async () => Object.keys(await ownLayer(page, build)).join().match(/scopes\/([^/]+)/)?.[1];
    await expect.poll(me).toBeTruthy();
    const id = await me();
    return text.replace(/scopes\/(?!official)[^/\\"]+/g, `scopes/${id}`);
}

for (const [build, base] of Object.entries(BUILDS)) {
    test(`a Full Session file from before the switch brings a viewer's work back: ${build}`, async ({ browser }) => {
        test.setTimeout(180_000);
        const context = await visitor(browser, base);
        const page = await visit(context, 'roster');
        const text = await asTheirs(page, build);

        const chooser = page.waitForEvent('filechooser');
        await page.locator('.view-tabbar-actions .app-menu-trigger').click();
        await page.getByRole('menuitem', { name: 'Import Full Session…' }).click();
        await (await chooser).setFiles({ name: 'session.json', mimeType: 'application/json', buffer: Buffer.from(text) });
        await reloading(page, () => page.getByRole('button', { name: 'Replace everything' }).click());

        await expect(page.locator('.roster-ir'), 'their chart').toContainText('Tyquan Thornton', { timeout: 30_000 });
        await tab(page, 'draft');
        await expect(page.locator('.pick-section'), 'their draft').toContainText('#2', { timeout: 30_000 });
        await tab(page, 'scouting');
        await page.locator('.top-panel').getByRole('button', { name: /^(Experts|Mine) ▾$/ }).click();
        await page.getByRole('menuitem', { name: 'Mine', exact: true }).click();
        await expectTagged(page, PLAYER);
        await context.close();
    });
}

test('the CSV and the shared build on one address keep two databases', async ({ browser }) => {
    test.setTimeout(120_000);
    const context = await visitor(browser, BUILDS.csv);
    // As the deployed site has them: two folders of one address.
    await context.route(`${BUILDS.csv}/shared/**`, async (route) => {
        const url = route.request().url().replace(`${BUILDS.csv}/shared`, `http://localhost:${process.env.SHARED_PORT ?? 4184}`);
        await route.fulfill({ response: await route.fetch({ url }) });
    });
    await visit(context, 'scouting');
    const shared = await context.newPage();
    await shared.goto(`${BUILDS.csv}/shared/?view=scouting`);
    const names = () => shared.evaluate(async () => (await indexedDB.databases()).map(d => d.name)
        .filter(n => !n.startsWith('draftboard_copy_')).sort());
    await expect.poll(names, { timeout: 30_000 }).toEqual(['draftboard_csv:', 'draftboard_fb:']);
    await context.close();
});

test('one failed read at the start costs nobody their work: local', async ({ browser }) => {
    test.setTimeout(120_000);
    const context = await visitor(browser, BUILDS.local);
    const page = await visit(context, 'scouting');
    await newBoard(page, 'Mine');
    await tag(page, PLAYER);
    await page.addInitScript(() => {
        if (sessionStorage.getItem('failed')) return;
        sessionStorage.setItem('failed', '1');
        IDBObjectStore.prototype.getAll = () => { throw new Error('read failed'); };
    });
    await reload(page);
    await expect(page.locator('.sync-status')).toContainText(/could not be read/i);
    await reload(page);
    await expect(listed(page, 'Mine')).toHaveCount(1, { timeout: 30_000 });
    await expectTagged(page, PLAYER);
    await context.close();
});

test('two open tabs keep each other\'s changes to different players: CSV', async ({ browser }) => {
    test.setTimeout(120_000);
    const context = await visitor(browser, BUILDS.csv);
    const [one, two] = [await visit(context, 'scouting'), await visit(context, 'scouting')];
    await tag(one, PLAYER);
    await tag(two, 'Caleb Downs');
    await reload(one);
    await expect(row(one, PLAYER)).toBeVisible({ timeout: 30_000 });
    await expectTagged(one, PLAYER);
    await expectTagged(one, 'Caleb Downs');
    await context.close();
});

test('settings that name a season gone with the old storage open the show\'s: CSV', async ({ browser }) => {
    const context = await visitor(browser, BUILDS.csv);
    const page = await visit(context, 'scouting');
    await page.evaluate(() => ['own_season_v1', 'viewed_season_v1'].forEach(k => localStorage.setItem(k, 's_2027')));
    await reload(page);
    await expect(row(page, PLAYER)).toBeVisible({ timeout: 30_000 });
    await context.close();
});
