import { copyFileSync, mkdirSync } from 'node:fs';
import { test, expect } from './harness';
import { draft, expectTagged, newBoard, reloading, settled, tab, tag } from '../support/viewer';
import { more, pickBoard } from '../support/header';
import { dragTo } from '../fast/helpers';

// A viewer's own board, chart and draft through Export and Import Full Session.
// Needs the full suite's servers.
const BUILDS = {
    firebase: null,
    csv: `http://localhost:${process.env.CSV_PORT ?? 4185}`,
};
const PLAYER = 'Fernando Mendoza';

async function visit(browser, base, view, { blocked } = {}) {
    const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, ...(base ? { baseURL: base } : {}) });
    const page = await context.newPage();
    // The database and the login, both out of reach.
    if (blocked) await page.route(/127\.0\.0\.1:(8081|9098)/, route => route.abort());
    await page.goto(`/?view=${view}`);
    await settled(page);
    return page;
}

const manage = async (page, item) => {
    await page.locator('.view-tabbar-actions .app-menu-trigger').click();
    await page.getByRole('menuitem', { name: item }).click();
};

const exported = async (page, name) => {
    const download = page.waitForEvent('download', { timeout: 90_000 });
    await manage(page, 'Export Full Session…');
    const file = test.info().outputPath(`${name}.json`);
    await (await download).saveAs(file);
    return file;
};

const imported = async (page, file) => {
    const chooser = page.waitForEvent('filechooser');
    await manage(page, 'Import Full Session…');
    await (await chooser).setFiles(file);
    await reloading(page, () => page.getByRole('button', { name: 'Replace everything' }).click());
};

/** Does the viewer's work and returns who they put on injured reserve. */
async function work(page) {
    await newBoard(page, 'Mine');
    await tag(page, PLAYER);

    await tab(page, 'roster');
    const slot = page.locator('.roster-grid .rv-slot.filled').first();
    await expect(slot).toBeVisible({ timeout: 30_000 });
    const hurt = (await slot.locator('.rv-slot-name').innerText()).trim();
    await dragTo(page, slot, page.locator('.roster-ir').first());
    await expect(page.locator('.roster-ir')).toContainText(hurt);

    await tab(page, 'draft');
    // Theirs ranks nobody yet, and the draft list shows ranked players only.
    await pickBoard(page, 'Consensus');
    await more(page, 'Draft on your own');
    await more(page, /Reset Draft/);
    await page.getByRole('button', { name: 'Reset draft', exact: true }).click();
    await expect(page.locator('.pick-section')).toContainText('#1');
    await draft(page, PLAYER);
    await expect(page.locator('.pick-section')).toContainText('#2');
    return hurt;
}

async function shows(page, hurt) {
    await tab(page, 'draft');
    await expect(page.locator('.pick-section'), 'their draft').toContainText('#2', { timeout: 30_000 });
    await tab(page, 'roster');
    await expect(page.locator('.roster-ir'), 'their chart').toContainText(hurt, { timeout: 30_000 });
    await tab(page, 'scouting');
    // With four boards the personal ones are in a menu, named for the one showing.
    await page.locator('.top-panel').getByRole('button', { name: /^(Experts|Mine) ▾$/ }).click();
    await page.getByRole('menuitem', { name: 'Mine', exact: true }).click();
    await expectTagged(page, PLAYER);
}

for (const [build, base] of Object.entries(BUILDS)) {
    test(`a viewer's own work comes back from a Full Session file: ${build}`, async ({ browser }) => {
        test.setTimeout(240_000);
        const page = await visit(browser, base, 'scouting');
        const hurt = await work(page);

        const download = page.waitForEvent('download');
        await manage(page, 'Export Full Session…');
        const file = test.info().outputPath(`session-${build}.json`);
        await (await download).saveAs(file);
        mkdirSync('test-results/sessions', { recursive: true });
        copyFileSync(file, `test-results/sessions/${build}.json`);

        // Everything kept goes, as a new storage does. Who the viewer is stays: a
        // session file does not carry that, so it restores in the same browser.
        await reloading(page, () => page.evaluate(async () => {
            const request = r => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
            const name = (await indexedDB.databases()).map(d => d.name).find(n => n.startsWith('draftboard_') && !n.startsWith('draftboard_copy_'));
            const db = await request(indexedDB.open(name));
            await request(db.transaction('records', 'readwrite').objectStore('records').clear());
            window.location.reload();
        }));
        await tab(page, 'roster');
        await expect(page.locator('.roster-grid .rv-slot.filled').first()).toBeVisible({ timeout: 30_000 });
        await expect(page.locator('.roster-ir'), 'gone before the import').not.toContainText(hurt);

        const chooser = page.waitForEvent('filechooser');
        await manage(page, 'Import Full Session…');
        await (await chooser).setFiles(file);
        await reloading(page, () => page.getByRole('button', { name: 'Replace everything' }).click());
        await shows(page, hurt);

        // A browser with nothing of theirs left: cleared, or deleted by Safari. They are somebody new.
        const fresh = await visit(browser, base, 'roster');
        await expect(fresh.locator('.roster-grid .rv-slot.filled').first()).toBeVisible({ timeout: 30_000 });
        const other = fresh.waitForEvent('filechooser');
        await manage(fresh, 'Import Full Session…');
        await (await other).setFiles(file);
        await reloading(fresh, () => fresh.getByRole('button', { name: 'Replace everything' }).click());
        await shows(fresh, hurt);
    });
}

test('with the database and the login out of reach, a file brings back the data and the work', async ({ browser }) => {
    test.setTimeout(240_000);
    const page = await visit(browser, null, 'scouting');
    const hurt = await work(page);
    const file = await exported(page, 'lost');

    const fresh = await visit(browser, null, 'roster', { blocked: true });
    await imported(fresh, file);
    await expect(fresh.getByText(/Showing the data from your file of/)).toBeVisible({ timeout: 30_000 });
    await shows(fresh, hurt);
});

test('a file from the shared build brings a viewer\x27s work to the CSV build', async ({ browser }) => {
    test.setTimeout(240_000);
    const page = await visit(browser, null, 'scouting');
    const hurt = await work(page);
    const file = await exported(page, 'across');

    const other = await visit(browser, BUILDS.csv, 'roster');
    await imported(other, file);
    await expect(other.getByText(/Showing the data from your file of/)).toHaveCount(0);
    await shows(other, hurt);
});
