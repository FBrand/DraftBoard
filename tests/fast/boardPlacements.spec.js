import { test, expect } from '@playwright/test';
import { openWarm, dragTo } from './helpers';
import { draftAlone } from '../support/ownDraft';
import { inStore } from '../support/kept';
import { openMore, ownBoard, pickBoard } from '../support/header';

const firstRow = page => page.locator('.board-row').first();

test('the Draft shows the selected board, and switching leaves none behind', async ({ page }) => {
    // The shipped draft is complete; full-board view keeps drafted cards on screen.
    await page.addInitScript(() => localStorage.setItem('draft_board_focus', 'true'));
    await openWarm(page, 'draft');
    await expect(firstRow(page)).toContainText('Mendoza', { timeout: 30_000 });

    await page.goto('/?view=draft&board=b_2026_dan');
    await expect(firstRow(page)).toContainText('Downs', { timeout: 30_000 });
    await expect(firstRow(page)).not.toContainText('Mendoza');

    await page.goto('/?view=draft&board=b_consensus_s_2026');
    await expect(firstRow(page)).toContainText('Mendoza', { timeout: 30_000 });
});

test('a card moved on the Draft board stays on that board, and only there', async ({ page }) => {
    await openWarm(page, 'scouting');
    await pickBoard(page, 'Dan');
    await ownBoard(page);
    // The address names the board on screen, which is the new one.
    await page.goto(`/?view=draft&board=${new URL(page.url()).searchParams.get('board')}`);
    await page.waitForSelector('.board-row', { timeout: 30_000 });
    await draftAlone(page);

    const stored = () => inStore(page, () => {
        const read = key => JSON.parse(localStorage.getItem(key) || '{}');
        const [id, record] = Object.entries(read('db_players')).find(([, p]) => p.n === 'Jeremiyah Love');
        const onBoard = slug => {
            const board = Object.entries(read('db_boards')).find(([, b]) => b.g === slug)[0];
            return read(`db_boards/${board}/entries`)[id];
        };
        return { record: record.p, mine: onBoard('mine'), dan: onBoard('dan') };
    });
    const before = await stored();

    await openMore(page);
    await page.getByRole('menuitem', { name: /Edit Board/ }).click();
    await page.getByRole('button', { name: /Full Board/ }).click();
    const row = page.locator('.board-row').nth(2);
    await expect(row).toContainText('Love', { timeout: 30_000 });
    const card = page.locator('.board-row .player-card', { hasText: 'Love' }).first();
    // A round lower, in the first column: both ends on screen.
    const target = page.locator('.board-row').nth(4).locator('.slot-cell').first();
    await dragTo(page, card, target);

    await expect.poll(async () => JSON.stringify((await stored()).mine), { timeout: 20_000 })
        .not.toBe(JSON.stringify(before.mine));
    const after = await stored();
    expect(after.record).toBe(before.record);
    expect(after.dan).toEqual(before.dan);
    expect(after.mine.p).not.toBe(before.mine.p);

    await page.evaluate(() => localStorage.setItem('draft_board_focus', 'true'));
    await page.reload();
    await expect(page.locator('.board-row .player-card', { hasText: 'Love' }).first())
        .toBeVisible({ timeout: 30_000 });
    expect((await stored()).mine).toEqual(after.mine);
    await expect(row).not.toContainText('Love');
});

const read = (page, name) => inStore(page, (who) => {
    const get = key => JSON.parse(localStorage.getItem(key) || '{}');
    const players = get('db_players');
    const [id, record] = Object.entries(players).find(([, p]) => p.n === who);
    const entries = Object.entries(get('db_boards'))
        .map(([board, b]) => [b.g, get(`db_boards/${board}/entries`)[id]?.p]);
    const consensus = Object.entries(get('db_boards')).find(([, b]) => b.g === 'consensus')[0];
    const { r, i, w } = get(`db_boards/${consensus}/entries`)[id] ?? {};
    return { record: record.p, count: Object.keys(players).length, placed: [r, i, w], ...Object.fromEntries(entries) };
}, name);

const editPosition = async (card, value) => {
    await card.getByRole('button', { name: 'Edit name, position and school' }).click();
    await card.getByLabel('Position on this board').fill(value);
    await card.getByRole('button', { name: 'Save' }).click();
};

test('a veteran\'s position edited on his roster card is his own, and makes him nobody\'s prospect', async ({ page }) => {
    await openWarm(page, 'roster');
    await page.waitForSelector('.rv-slot-name', { timeout: 30_000 });
    const name = await page.locator('.rv-slot-name').first().innerText();
    const before = await read(page, name);

    await page.locator('.rv-slot-name').first().click();
    await editPosition(page.locator('.scouting-modal-box'), 'TE');

    await expect.poll(async () => (await read(page, name)).record, { timeout: 20_000 }).toBe('TE');
    const after = await read(page, name);
    expect(after.consensus).toBe(before.consensus);
    expect(after.count).toBe(before.count);
});

test('a card on the Draft opens on the board being looked at and edits only that one', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('draft_board_focus', 'true'));
    await openWarm(page, 'scouting');
    await pickBoard(page, 'Dan');
    await ownBoard(page);
    // The address names the board on screen, which is the new one.
    await page.goto(`/?view=draft&board=${new URL(page.url()).searchParams.get('board')}`);
    const love = page.locator('.board-row .player-card', { hasText: 'Love' }).first();
    await expect(love).toBeVisible({ timeout: 30_000 });
    const before = await read(page, 'Jeremiyah Love');

    await love.click({ button: 'right' });
    const card = page.locator('.scouting-modal-box');
    await expect(card.locator('.scouting-board-pager span')).toHaveText(/Mine.*Evaluation/i);
    await editPosition(card, 'WR');

    await expect.poll(async () => (await read(page, 'Jeremiyah Love')).mine, { timeout: 20_000 }).toBe('WR');
    const after = await read(page, 'Jeremiyah Love');
    expect(after.record).toBe(before.record);
    expect(after.consensus).toBe(before.consensus);
    expect(after.dan).toBe(before.dan);
});
