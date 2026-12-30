/** Manage menu: rows M5 (New Consensus Board), M11 (backup download) and M14 (Reset Season). */
import { readFileSync } from 'node:fs';
import { collection, put, remove } from '../../shared/emulator.mjs';
import { test, expect, open, loaded, openSeasons, reloads } from '../../shared/harness';
import { more, openBackup } from '../../support/header';

const ME = 'second@example.com';
const OTHER = 'other@example.com';
const DB = /127\.0\.0\.1:808\d/;
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const manage = async (page) => page.locator('.view-tabbar-actions .app-menu-trigger').click();
const item = (page, name) => page.getByRole('menuitem', { name, exact: true });
const boards = async () => Object.entries(await collection('boards')).filter(([, b]) => !b.x).map(([id, b]) => ({ id, ...b }));
const sharedBoards = async () => { const s = await season(); return (await boards()).filter(b => !b.o && b.s === s); };
const mine = async uid => (await boards()).filter(b => b.o === uid);
const entries = async id => Object.keys(await collection(`boards/${id}/entries`)).length;

async function setup() { await put('settings/show', { s: await season() }); }
async function expert(browser, opts = {}) {
    await setup();
    return open(browser, { email: ME, ...opts });
}

test.describe('M5 New Consensus Board', () => {
    async function none(browser) {
        for (const { id } of await sharedBoards()) await remove(`boards/${id}`);
        return expert(browser);
    }
    test('happy: offered when the season has none, and makes one', async ({ browser }) => {
        const { page } = await none(browser);
        await manage(page);
        await item(page, 'New Consensus Board').click();
        await expect.poll(async () => (await sharedBoards()).length, { timeout: 30_000 }).toBe(1);
        await manage(page);
        await expect(item(page, 'Seasons')).toBeVisible();
        await expect(item(page, 'New Consensus Board')).toHaveCount(0);
    });
    test('bad: not offered where there is one, nor to a viewer', async ({ browser }) => {
        const { page } = await expert(browser);
        const { page: viewer } = await open(browser);
        for (const p of [page, viewer]) {
            await manage(p);
            await expect(item(p, 'Seasons')).toBeVisible();
            await expect(item(p, 'New Consensus Board')).toHaveCount(0);
        }
    });
    test('bad: two experts at once make one board', async ({ browser }) => {
        const a = await none(browser);
        const b = await open(browser, { email: OTHER });
        for (const { page } of [a, b]) {
            await page.route(/(Write|commit)/i, async (route) => {
                await new Promise(r => setTimeout(r, 2000));
                await route.continue().catch(() => {});
            });
            await manage(page);
            await expect(item(page, 'New Consensus Board')).toBeVisible();
        }
        await item(a.page, 'New Consensus Board').click();
        await item(b.page, 'New Consensus Board').click();
        await a.page.waitForTimeout(10_000);
        expect(await sharedBoards()).toHaveLength(1);
    });
});

const reset = page => page.locator('.reset-dialog');
const go = page => reset(page).getByRole('button', { name: 'Reset', exact: true });
const box = (page, name) => reset(page).getByRole('checkbox', { name });
async function openReset(page) {
    await manage(page);
    await item(page, 'Reset Season').click();
    await expect(reset(page)).toContainText('Scouting');
}

test.describe('M14 Reset Season', () => {
    /** An expert with a board of their own that has players on it. */
    async function withWork(browser) {
        const it = await expert(browser, { view: 'scouting' });
        await expect(it.page.locator('.sg-row').first()).toBeVisible({ timeout: 45_000 });
        const had = (await mine(it.uid)).map(b => b.id);
        await more(it.page, 'Copy this board');
        await it.page.getByLabel('Board Name').fill('Work');
        await it.page.getByRole('button', { name: 'Create Board', exact: true }).click();
        await expect(it.page.locator('.new-board')).toHaveCount(0, { timeout: 30_000 });
        const added = async () => (await mine(it.uid)).filter(b => !had.includes(b.id));
        await expect.poll(async () => (await added()).length, { timeout: 30_000 }).toBe(1);
        const [work] = await added();
        await expect.poll(() => entries(work.id), { timeout: 30_000 }).toBeGreaterThan(0);
        return { ...it, work };
    }
    const snapshot = async uid => JSON.stringify([(await mine(uid)).map(b => b.id).sort(), (await sharedBoards()).map(b => b.id)]);

    test('happy: with a backup first, my boards become one empty one and nobody else\x27s change', async ({ browser }) => {
        const { page, uid } = await withWork(browser);
        const others = (await boards()).filter(b => b.o !== uid).map(b => b.id).sort();
        await openReset(page);
        await box(page, /Scouting/).check();
        const download = page.waitForEvent('download', { timeout: 90_000 });
        await go(page).click();
        expect(JSON.parse(readFileSync(await (await download).path(), 'utf8')).format).toBe('draftboard-session');
        await expect(reset(page).getByRole('status')).toContainText('Reset: Scouting', { timeout: 60_000 });
        await reset(page).getByRole('button', { name: 'OK' }).click();
        await loaded(page, ME);
        await expect.poll(async () => (await mine(uid)).length).toBe(1);
        expect(await entries((await mine(uid))[0].id)).toBe(0);
        expect((await boards()).filter(b => b.o !== uid).map(b => b.id).sort()).toEqual(others);
    });
    test('bad: cancel changes nothing', async ({ browser }) => {
        const { page, uid } = await withWork(browser);
        const before = await snapshot(uid);
        await openReset(page);
        await box(page, /Scouting/).check();
        await reset(page).getByRole('button', { name: 'Cancel' }).click();
        await expect(reset(page)).toHaveCount(0);
        await page.waitForTimeout(3000);
        expect(await snapshot(uid)).toBe(before);
    });
    test('bad: with nothing ticked there is nothing to press', async ({ browser }) => {
        const { page } = await withWork(browser);
        await openReset(page);
        for (const c of await reset(page).locator('.reset-line:not(.reset-none) input').all()) {
            if ((await c.locator('xpath=..').innerText()).includes('Back up')) continue;
            await c.uncheck();
        }
        await expect(go(page)).toBeDisabled();
    });
    test('bad: offline nothing is reset, then or later', async ({ browser }) => {
        const { page, uid } = await withWork(browser);
        const before = await snapshot(uid);
        await openReset(page);
        await box(page, /Scouting/).check();
        await box(page, 'Back up first').uncheck();
        await page.route(DB, route => route.abort());
        await page.context().setOffline(true);
        await go(page).click();
        await expect(reset(page).getByRole('alert')).toContainText('Nothing was changed', { timeout: 90_000 });
        await page.unroute(DB);
        await page.context().setOffline(false);
        await page.waitForTimeout(8000);
        expect(await snapshot(uid)).toBe(before);
    });
    test('bad: a season only looked at is not offered for reset', async ({ browser }) => {
        const { page } = await expert(browser);
        await openSeasons(page);
        await page.locator('#season-year').fill('2031');
        await reloads(page, ME, () => page.getByRole('button', { name: /Roll over/i }).click());
        await page.waitForTimeout(3000);
        await openSeasons(page);
        await reloads(page, ME, () => page.locator('.season-row', { hasText: '2026' }).locator('.season-open').click());
        await expect(page.locator('.season-banner', { hasText: 'is here to look at' })).toBeVisible({ timeout: 30_000 });
        await manage(page);
        await expect(item(page, 'Seasons')).toBeVisible();
        await expect(item(page, 'Reset Season')).toHaveCount(0);
    });
});

const dialog = page => page.locator('.backup-dialog');
const download = async (page) => {
    await openBackup(page);
    const d = page.waitForEvent('download', { timeout: 90_000 });
    await dialog(page).getByRole('button', { name: 'Download backup' }).click();
    return JSON.parse(readFileSync(await (await d).path(), 'utf8'));
};

test.describe('M11 backup download', () => {
    test('happy: the file holds every player and board in the database', async ({ browser }) => {
        const { page } = await expert(browser);
        const file = await download(page);
        expect(file.format).toBe('draftboard-session');
        expect(file.missing).toEqual([]);
        expect(Object.keys(file.data.players).sort()).toEqual(Object.keys(await collection('players')).sort());
        expect(Object.keys(file.data.boards)).toEqual(expect.arrayContaining((await boards()).map(b => b.id)));
    });
    test('bad: offline the file says what it lacks, or none is made', async ({ browser }) => {
        const { page } = await expert(browser);
        await page.route(DB, route => route.abort());
        await page.context().setOffline(true);
        await openBackup(page);
        const d = page.waitForEvent('download', { timeout: 90_000 }).catch(() => null);
        await dialog(page).getByRole('button', { name: 'Download backup' }).click();
        const got = await d;
        if (got) {
            const file = JSON.parse(readFileSync(await got.path(), 'utf8'));
            const whole = Object.keys(file.data.players ?? {}).length === Object.keys(await collection('players')).length;
            expect(whole || file.missing.length > 0).toBe(true);
            if (!whole) await expect(dialog(page)).toContainText(/incomplete|not complete|missing|could not/i);
        } else await expect(dialog(page)).toContainText(/incomplete|not complete|missing|could not/i);
    });
    test('bad: another expert\x27s private board is not in the file', async ({ browser }) => {
        const other = await open(browser, { email: OTHER });
        const id = 'b_theirs';
        const [{ id: _from, ...fields }] = await sharedBoards();
        await put(`boards/${id}`, { ...fields, o: other.uid, v: 'private', l: 'Theirs', g: 'theirs' });
        const { page } = await expert(browser);
        const file = await download(page);
        expect(file.data.boards[id]).toBeUndefined();
    });
});
