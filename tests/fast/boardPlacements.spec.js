import { test, expect } from '@playwright/test';
import { openWarm, gotoTab, dragTo } from './helpers';

const firstRow = page => page.locator('.board-row').first();

test('the Draft shows the selected board, and switching leaves none behind', async ({ page }) => {
    // The shipped draft is complete; full-board view keeps drafted cards on screen.
    await page.addInitScript(() => localStorage.setItem('draft_board_focus', 'true'));
    await openWarm(page, 'draft');
    await expect(firstRow(page)).toContainText('Mendoza', { timeout: 30_000 });

    await page.goto('/?view=draft&board=dan');
    await expect(firstRow(page)).toContainText('Downs', { timeout: 30_000 });
    await expect(firstRow(page)).not.toContainText('Mendoza');

    await page.goto('/?view=draft&board=consensus');
    await expect(firstRow(page)).toContainText('Mendoza', { timeout: 30_000 });
});

test('a card moved on the Draft board stays on that board, and only there', async ({ page }) => {
    await openWarm(page, 'draft');
    await page.goto('/?view=draft&board=dan');
    await page.waitForSelector('.board-row', { timeout: 30_000 });

    const stored = () => page.evaluate(() => {
        const read = key => JSON.parse(localStorage.getItem(key) || '{}');
        const [id, record] = Object.entries(read('db_players')).find(([, p]) => p.n === 'Jeremiyah Love');
        const onBoard = slug => {
            const board = Object.entries(read('db_boards')).find(([, b]) => b.g === slug)[0];
            return read(`db_boards/${board}/entries`)[id];
        };
        return { record: record.p, dan: onBoard('dan'), consensus: onBoard('consensus') };
    });
    const before = await stored();

    await page.locator('.top-panel .app-menu-trigger').click();
    await page.getByRole('menuitem', { name: /Edit Board/ }).click();
    await page.getByRole('button', { name: /Full Board/ }).click();
    const row = page.locator('.board-row').nth(2);
    await expect(row).toContainText('Love', { timeout: 30_000 });
    const card = page.locator('.board-row .player-card', { hasText: 'Love' }).first();
    // A round lower, in the first column: both ends on screen.
    const target = page.locator('.board-row').nth(4).locator('.slot-cell').first();
    await dragTo(page, card, target);

    await expect.poll(async () => JSON.stringify((await stored()).dan), { timeout: 20_000 })
        .not.toBe(JSON.stringify(before.dan));
    const after = await stored();
    expect(after.record).toBe(before.record);
    expect(after.consensus).toEqual(before.consensus);
    expect(after.dan.p).not.toBe(before.dan.p);

    await page.evaluate(() => localStorage.setItem('draft_board_focus', 'true'));
    await page.reload();
    await expect(page.locator('.board-row .player-card', { hasText: 'Love' }).first())
        .toBeVisible({ timeout: 30_000 });
    expect((await stored()).dan).toEqual(after.dan);
    await expect(row).not.toContainText('Love');
});

const read = (page, name) => page.evaluate((who) => {
    const get = key => JSON.parse(localStorage.getItem(key) || '{}');
    const players = get('db_players');
    const [id, record] = Object.entries(players).find(([, p]) => p.n === who);
    const entries = Object.entries(get('db_boards'))
        .map(([board, b]) => [b.g, get(`db_boards/${board}/entries`)[id]?.p]);
    const consensus = Object.entries(get('db_boards')).find(([, b]) => b.g === 'consensus')[0];
    const { r, i, w } = get(`db_boards/${consensus}/entries`)[id] ?? {};
    return { record: record.p, count: Object.keys(players).length, placed: [r, i, w], ...Object.fromEntries(entries) };
}, name);

test('a position edited on the card outside Scouting is the board\'s, not the player\'s', async ({ page }) => {
    await openWarm(page, 'roster');
    await page.waitForSelector('.rv-slot-name', { timeout: 30_000 });
    const name = await page.locator('.rv-slot-name').first().innerText();
    const before = await read(page, name);

    await page.locator('.rv-slot-name').first().click();
    const card = page.locator('.scouting-modal-box');
    await card.getByRole('button', { name: 'Edit name, position and school' }).click();
    await card.getByLabel('Position on this board').fill('TE');
    await card.getByRole('button', { name: 'Save' }).click();

    await expect.poll(async () => (await read(page, name)).consensus, { timeout: 20_000 }).toBe('TE');
    const after = await read(page, name);
    expect(after.record).toBe(before.record);
    expect(after.dan).toBe(before.dan);
    expect(after.count).toBe(before.count);
    expect(after.placed).toEqual(before.placed);
});
