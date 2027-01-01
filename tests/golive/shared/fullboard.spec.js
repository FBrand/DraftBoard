/** Full Board mode of the draft screen: its own Update Picks, Unranked, Export, Undo and Exit. */
import { collection, put, putAll } from '../../shared/emulator.mjs';
import { test, expect, open, pick, loaded } from '../../shared/harness';
import { more } from '../../support/header';

const ME = 'second@example.com';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const button = (page, name) => page.getByRole('button', { name, exact: true });
const headline = page => page.locator('.pick-info:visible').first();
const ours = page => page.locator('.top-panel--focus .picks-list');
const modal = (page, title) => page.locator(`.modal-content:has(h2:text-is("${title}"))`);
const names = async () => Object.values(await collection('players')).map(p => p.n);
const shared = async () => JSON.stringify(await Promise.all([collection('players'), collection('draft_state')]));
const T = (...g) => g.flatMap(x => [`@SPECS:${x}`, `@GUIDE:${x}`]);

/** An expert on the full board; `run` starts a private draft first, without it the official one is only watched. */
async function full(browser, { run = true } = {}) {
    const s = await season();
    await put('settings/show', { s });
    await putAll(Object.entries(await collection('players')).filter(([, p]) => p.y === 2026)
        .map(([id, p]) => [`players/${id}`, Object.fromEntries(Object.entries(p).filter(([k]) => !['y', 'k', 't', 'u', 'd'].includes(k)))]));
    await put(`draft_state/${s}`, { value: { currentPick: 1, ourPicksLeft: [9, 29], remotePicks: [] } });
    const { page } = await open(browser, { email: ME });
    await page.setViewportSize({ width: 1800, height: 1200 });
    if (run) await more(page, 'Run private Draft');
    await page.waitForTimeout(3000);
    await button(page, '⛶ Full Board').click();
    await expect(button(page, '⛶ Exit Full Board')).toBeVisible();
    return page;
}
async function back(page) {
    await button(page, '⛶ Exit Full Board').click();
    await expect(button(page, '⛶ Full Board')).toBeVisible();
}

test.describe('D13 full board: Update Picks', () => {
    test('happy: the new numbers show and are kept after a reload', { tag: T('draft') }, async ({ browser }) => {
        const page = await full(browser);
        await button(page, 'Update Picks').click();
        await modal(page, 'Update Your Picks').locator('textarea').fill('5, 40');
        await button(page, 'Save Changes').click();
        await expect(ours(page)).toHaveText('#5#40');
        await page.waitForTimeout(3000);
        await page.reload();
        await loaded(page, ME);
        await expect(page.locator('.our-picks-tracker .picks-list')).toHaveText('#5#40', { timeout: 30_000 });
    });
    test('bad: Cancel keeps the old numbers', { tag: T('draft') }, async ({ browser }) => {
        const page = await full(browser);
        const was = await ours(page).textContent();
        await button(page, 'Update Picks').click();
        await modal(page, 'Update Your Picks').locator('textarea').fill('5, 40');
        await button(page, 'Cancel').click();
        await expect(ours(page)).toHaveText(was);
    });
    test('bad: on an official draft one only watches it is shut', { tag: T('draft', 'draft-lead') }, async ({ browser }) => {
        const page = await full(browser, { run: false });
        await expect(button(page, 'Update Picks')).toBeDisabled();
    });
});

test.describe('D14 full board: + Draft Unranked Player', () => {
    const add = async (page, name) => {
        await button(page, '+ Draft Unranked Player').click();
        await page.getByLabel('Player Name', { exact: true }).fill(name);
        await page.getByLabel('Position', { exact: true }).fill('QB');
    };
    test('happy: drafted at the pick on the clock', { tag: T('draft', 'add-players') }, async ({ browser }) => {
        const page = await full(browser);
        await add(page, 'Golive Fullboard');
        await page.locator('.modal-content').getByRole('button', { name: 'Draft', exact: true }).click();
        await expect(headline(page)).toContainText('#2');
    });
    test('bad: Cancel adds nobody', { tag: T('draft', 'add-players') }, async ({ browser }) => {
        const page = await full(browser);
        await add(page, 'Golive Fullboard');
        await page.locator('.modal-content').getByRole('button', { name: 'Cancel' }).click();
        await page.waitForTimeout(3000);
        await expect(headline(page)).toContainText('#1');
        expect(await names()).not.toContain('Golive Fullboard');
    });
    test('bad: on an official draft one only watches it is shut', { tag: T('draft', 'add-players', 'draft-lead') }, async ({ browser }) => {
        const page = await full(browser, { run: false });
        await expect(button(page, '+ Draft Unranked Player')).toBeDisabled();
    });
});

test.describe('D15 full board: Export Board', () => {
    const exported = async page => {
        const download = page.waitForEvent('download', { timeout: 90_000 });
        await button(page, 'Export Board').click();
        return (await download).suggestedFilename();
    };
    test('happy: an image is downloaded', { tag: T('draft', 'files') }, async ({ browser }) => {
        const page = await full(browser);
        expect(await exported(page)).toMatch(/\.(png|jpe?g)$/i);
        await expect(button(page, 'Export Board')).toBeEnabled();
    });
    test('bad: a failed export says so and the button works again', { tag: T('draft', 'files') }, async ({ browser }) => {
        const page = await full(browser);
        await page.route(/html2canvas/, route => route.abort());
        await button(page, 'Export Board').click();
        await expect(page.getByRole('status').filter({ hasText: 'Could not generate the board image' })).toBeVisible();
        await expect(button(page, 'Export Board')).toBeEnabled();
    });
    test('bad: exporting changes nothing in the database', { tag: T('draft', 'files') }, async ({ browser }) => {
        const page = await full(browser);
        const before = await shared();
        await exported(page);
        await page.waitForTimeout(2000);
        expect(await shared()).toBe(before);
    });
});

test.describe('D16 full board: Undo', () => {
    async function picked(browser) {
        const page = await full(browser);
        await back(page);
        await pick(page);
        await expect(headline(page)).toContainText('#2');
        await button(page, '⛶ Full Board').click();
        return page;
    }
    test('happy: the last pick is taken back', { tag: T('draft', 'undo') }, async ({ browser }) => {
        const page = await picked(browser);
        await button(page, 'Undo').click();
        await expect(headline(page)).toContainText('#1');
    });
    test('bad: with nothing to take back it changes nothing', { tag: T('draft', 'undo') }, async ({ browser }) => {
        const page = await full(browser);
        await button(page, 'Undo').click();
        await page.waitForTimeout(2000);
        await expect(headline(page)).toContainText('#1');
    });
    test('bad: on an official draft one only watches it is shut', { tag: T('draft', 'undo', 'draft-lead') }, async ({ browser }) => {
        const page = await full(browser, { run: false });
        await expect(button(page, 'Undo')).toBeDisabled();
    });
});

test.describe('D17 full board: leaving it', () => {
    test('happy: Exit brings the lists back', { tag: T('draft', 'navigation') }, async ({ browser }) => {
        const page = await full(browser);
        await back(page);
        await expect(page.locator('.left-panel')).toBeVisible();
    });
    test('bad: a reload on the full board keeps a way out', { tag: T('draft', 'navigation') }, async ({ browser }) => {
        const page = await full(browser);
        await page.reload();
        await loaded(page, ME);
        const exit = button(page, '⛶ Exit Full Board');
        if (await exit.count()) await exit.click();
        await expect(page.locator('.left-panel')).toBeVisible();
    });
    test('bad: in and out keeps the pick made before', { tag: T('draft', 'navigation') }, async ({ browser }) => {
        const page = await full(browser);
        await back(page);
        await pick(page);
        await button(page, '⛶ Full Board').click();
        await back(page);
        await expect(headline(page)).toContainText('#2');
    });
});
