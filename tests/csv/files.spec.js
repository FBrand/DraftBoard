/**
 * A visitor's files and browser storage: export, import, older storage, blocked
 * storage, data out of reach. Needs the full suite's local and CSV servers.
 */
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { expectTagged, listed, newBoard, ownLayer, reload, reloading, row, settled, tab, tag, TAB, draft } from '../support/viewer';
import { more, pickBoard } from '../support/header';
import { answerReview } from '../support/review';
import { dragTo } from '../fast/helpers';

const BUILDS = {
    local: `http://localhost:${process.env.PORT ?? 4183}`,
    csv: `http://localhost:${process.env.CSV_PORT ?? 4185}`,
};
const PLAYER = 'Fernando Mendoza';
/** Exported by the Firebase build of 7ff0d65: fullSession's viewer, who put him on injured reserve. */
const FROM_FIREBASE = 'tests/fixtures/sessions/from-firebase-build.json';
const HURT = 'Tyquan Thornton';

const visitor = (browser, base) => browser.newContext({ viewport: { width: 1600, height: 900 }, baseURL: base });

async function visit(context, view) {
    const page = await context.newPage();
    await page.goto(`/?view=${view}`);
    await settled(page);
    return page;
}

/** A browser with nothing kept, on the CSV build. `blocked`: the data files out of reach. */
async function fresh(browser, view, { blocked } = {}) {
    const page = await (await visitor(browser, BUILDS.csv)).newPage();
    if (blocked) await page.route('**/data/**', route => route.abort());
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

test('a viewer\'s own work comes back from a Full Session file', async ({ browser }) => {
    test.setTimeout(240_000);
    const page = await fresh(browser, 'scouting');
    const hurt = await work(page);
    const file = await exported(page, 'own');

    // Everything kept goes, as a new storage does. Who the viewer is stays: a
    // session file does not carry that, so it restores in the same browser.
    await reloading(page, () => page.evaluate(async () => {
        const request = r => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
        const name = (await indexedDB.databases()).map(d => d.name).find(n => n.startsWith('draftboard_'));
        const db = await request(indexedDB.open(name));
        await request(db.transaction('records', 'readwrite').objectStore('records').clear());
        window.location.reload();
    }));
    await tab(page, 'roster');
    await expect(page.locator('.roster-grid .rv-slot.filled').first()).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.roster-ir'), 'gone before the import').not.toContainText(hurt);
    await imported(page, file);
    await shows(page, hurt);

    // A damaged file is said to be, and changes nothing.
    const broken = JSON.parse(readFileSync(file, 'utf8'));
    broken.own = { 'boards/b_x/entries': { p_1: 'nobody' } };
    const chooser = page.waitForEvent('filechooser');
    await manage(page, 'Import Full Session…');
    await (await chooser).setFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(broken)) });
    await page.getByRole('button', { name: 'Replace everything' }).click();
    await expect(page.getByText(/damaged\. Nothing was changed/i)).toBeVisible();
    await shows(page, hurt);

    // A browser with nothing of theirs left: cleared, or deleted by Safari. They are somebody new.
    const other = await fresh(browser, 'roster');
    await expect(other.locator('.roster-grid .rv-slot.filled').first()).toBeVisible({ timeout: 30_000 });
    await imported(other, file);
    await shows(other, hurt);
});

test('a file the Firebase build made brings a viewer\'s work to this one', async ({ browser }) => {
    const page = await fresh(browser, 'roster');
    await imported(page, FROM_FIREBASE);
    await expect(page.getByText(/Showing the data from your file of/)).toHaveCount(0);
    await shows(page, HURT);
});

test('with the data out of reach, a file brings back the data and the work', async ({ browser }) => {
    test.setTimeout(240_000);
    const page = await fresh(browser, 'scouting');
    const hurt = await work(page);
    const file = await exported(page, 'lost');

    const other = await fresh(browser, 'roster', { blocked: true });
    await imported(other, file);
    await expect(other.getByText(/Showing the data from your file of/)).toBeVisible({ timeout: 30_000 });
    await shows(other, hurt);
});

/** The file as somebody exported it in this browser: their charts carry who they are. */
async function asTheirs(page, build, from) {
    const text = readFileSync(`tests/fixtures/sessions/${from}.json`, 'utf8');
    if (from === 'local') return text;
    const slot = page.locator('.roster-grid .rv-slot.filled').first();
    await expect(slot).toBeVisible({ timeout: 30_000 });
    await dragTo(page, slot, page.locator('.roster-ir').first());
    const me = async () => Object.keys(await ownLayer(page, build)).join().match(/scopes\/([^/]+)/)?.[1];
    await expect.poll(me).toBeTruthy();
    const id = await me();
    return text.replace(/scopes\/(?!official)[^/\\"]+/g, `scopes/${id}`);
}

// The files from before the switch: of the CSV builds themselves, and of the Firebase build.
for (const [build, base, from] of [['local', BUILDS.local, 'local'], ['csv', BUILDS.csv, 'csv'], ['csv', BUILDS.csv, 'firebase']]) {
    test(`a Full Session file from before the switch brings a viewer's work back: ${from}`, async ({ browser }) => {
        test.setTimeout(180_000);
        const context = await visitor(browser, base);
        const page = await visit(context, 'roster');
        const text = await asTheirs(page, build, from);

        const chooser = page.waitForEvent('filechooser');
        await manage(page, 'Import Full Session…');
        await (await chooser).setFiles({ name: 'session.json', mimeType: 'application/json', buffer: Buffer.from(text) });
        // The old app's own file names players the app cannot match for certain.
        await reloading(page, () => (from === 'local' ? answerReview(page)
            : page.getByRole('button', { name: 'Replace everything' }).click()));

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

for (const [build, base] of Object.entries(BUILDS)) {
    test(`with storage blocked the app opens, shows every stage and says so: ${build}`, async ({ browser }) => {
        test.setTimeout(180_000);
        const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, baseURL: base });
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
