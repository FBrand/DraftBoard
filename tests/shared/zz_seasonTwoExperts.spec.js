import { test, expect } from '@playwright/test';
import { collection, signInAsExpert, emulatorUp } from './emulator.mjs';

/**
 * Two experts and one new season: neither moves the other, the season and the
 * shared board exist once, and scrapping waits for the last one out.
 *
 * Named to run late: it leaves the emulator with a season started.
 */
const browserFor = async (browser, email) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.route(/^https:\/\/(firestore|identitytoolkit|securetoken)\.googleapis\.com/, r => r.abort());
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.view-tabbar', { timeout: 60_000 });
    const who = await signInAsExpert(page, email);
    await expect.poll(async () => (await collection('authors'))[who.uid]?.e, { timeout: 30_000 }).toBeTruthy();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.view-tabbar', { timeout: 60_000 });
    return { page, uid: who.uid };
};

const seasonsScreen = async (page) => {
    await page.locator('.view-tabbar-actions .app-menu-trigger').click();
    // Appears once the session is known, and shifts the entries under it.
    await expect(page.getByRole('menuitem', { name: /Manage Experts/i })).toBeVisible({ timeout: 30_000 });
    await page.getByRole('menuitem', { name: /Seasons/i }).click();
    await page.waitForSelector('.season-modal', { timeout: 20_000 });
};
const reloaded = async (page) => {
    await page.waitForLoadState('load');
    await page.waitForSelector('.view-tabbar', { timeout: 60_000 });
    await page.waitForTimeout(3000);
};
const roll = async (page) => {
    await page.getByRole('button', { name: /Roll back to/i }).click();
    await page.getByRole('button', { name: /^Leave /i }).click();
    await reloaded(page);
};
const byYear = async year => Object.entries(await collection('seasons')).filter(([, s]) => s.y === year);
const boardsIn = async season => Object.values(await collection('boards')).filter(b => b.s === season);

test('two experts share a new season without moving each other', async ({ browser }) => {
    test.setTimeout(240_000);
    test.skip(!await emulatorUp(), 'Firestore emulator not running — npm run emulator');
    const dan = await browserFor(browser, 'dan-two@example.com');
    const ryan = await browserFor(browser, 'ryan-two@example.com');

    await seasonsScreen(dan.page);
    await dan.page.locator('#season-year').fill('2031');
    await dan.page.getByRole('button', { name: /Roll over/i }).click();
    await reloaded(dan.page);
    await expect.poll(async () => (await collection('authors'))[dan.uid]?.w, { timeout: 30_000 }).toBe('s_2031');
    // The show has not moved, and neither has Ryan.
    expect((await collection('settings')).show.s).not.toBe('s_2031');
    expect((await collection('authors'))[ryan.uid].w).toBe((await collection('settings')).show.s);

    await ryan.page.reload();
    await reloaded(ryan.page);
    await seasonsScreen(ryan.page);
    await expect(ryan.page.locator('.season-row', { hasText: '2031' })).toContainText('read-only');
    await ryan.page.getByRole('button', { name: 'Work in 2031' }).click();
    await reloaded(ryan.page);
    await expect.poll(async () => (await collection('authors'))[ryan.uid]?.w, { timeout: 30_000 }).toBe('s_2031');

    expect(await byYear(2031)).toHaveLength(1);
    const boards = await boardsIn('s_2031');
    expect(boards.filter(b => !b.a)).toHaveLength(1);
    expect(boards.map(b => b.o).filter(Boolean).sort()).toEqual([dan.uid, ryan.uid].sort());

    // Dan leaves: Ryan is still there, so the season stays.
    await seasonsScreen(dan.page);
    await roll(dan.page);
    expect((await byYear(2031))[0][1].t).not.toBe('scrapped');

    // Ryan leaves last: now it is scrapped, and nothing is deleted.
    await seasonsScreen(ryan.page);
    await roll(ryan.page);
    await expect.poll(async () => (await byYear(2031))[0][1].t, { timeout: 30_000 }).toBe('scrapped');
    expect(await boardsIn('s_2031')).toHaveLength(boards.length);
    await seasonsScreen(ryan.page);
    await expect(ryan.page.locator('.season-row', { hasText: '2031' })).toHaveCount(0);

    // Starting it again brings the same season and boards back.
    await ryan.page.locator('#season-year').fill('2031');
    await ryan.page.getByRole('button', { name: /Roll over/i }).click();
    await reloaded(ryan.page);
    await expect.poll(async () => (await byYear(2031))[0][1].t, { timeout: 30_000 }).toBe('open');
    expect(await byYear(2031)).toHaveLength(1);
    expect(await boardsIn('s_2031')).toHaveLength(boards.length);
});
