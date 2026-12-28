import { test, expect } from '@playwright/test';
import { openWarm, gotoTab, closeCardModal } from './helpers';
import { inStore } from '../support/kept';
import { openMore } from '../support/header';

/**
 * The report of 28 October: roll over, make a board, add players, rank two,
 * and the board stayed blank.
 */
const NAMES = ['Aldo Quimby', 'Brice Harrowgate', 'Cyrus Vantreight'];

test('a new season lists what was added to it: all in Scouting, the placed in the Draft', async ({ page }) => {
    await openWarm(page, 'scouting');
    await page.waitForSelector('.sg-row', { timeout: 30_000 });
    const settle = async () => {
        await page.waitForLoadState('load');
        await page.waitForSelector('.view-tabbar', { timeout: 45_000 });
    };

    await page.locator('.view-tabbar-actions .app-menu-trigger').click();
    await page.getByRole('menuitem', { name: /Seasons/i }).click();
    await page.locator('#season-year').fill('2027');
    await page.getByRole('button', { name: /Roll over/i }).click();
    await settle();

    await page.locator('button').filter({ hasText: /^More/ }).first().click();
    await page.locator('[role="menuitem"], .app-menu-item').filter({ hasText: /New Board/i }).first().click();
    await page.locator('.modal-overlay input.text-input, [role="dialog"] input').first().fill('Dan 2027');
    await page.locator('button').filter({ hasText: /^Create Board$/ }).first().click();

    await page.getByRole('button', { name: '+ Add Players' }).click();
    const modal = page.locator('.add-prospects');
    for (let i = 0; i < NAMES.length; i += 1) {
        await modal.getByPlaceholder('Player name').nth(i).fill(NAMES[i]);
        await modal.getByPlaceholder('e.g. EDGE').nth(i).fill('QB');
        await modal.getByPlaceholder('e.g. EDGE').nth(i).press('Enter');
        // Focus moves to the next row a frame later; typing before it lands there.
        await expect(modal.getByPlaceholder('Player name').nth(i + 1)).toBeFocused();
    }
    await modal.getByRole('button', { name: /^Review/ }).click();
    await modal.getByRole('button', { name: /to board$/ }).click();

    const row = name => page.locator('.sg-row', { hasText: name });
    for (const name of NAMES) await expect(row(name)).toBeVisible({ timeout: 20_000 });

    // Rank two of them from their cards.
    for (const [i, name] of NAMES.slice(0, 2).entries()) {
        await closeCardModal(page);
        await row(name).first().click();
        const round = page.getByRole('spinbutton', { name: 'Round', exact: true });
        await round.fill(String(i + 1));
        await round.blur();
        await expect(row(name)).not.toContainText('???', { timeout: 20_000 });
    }

    await page.reload();
    await settle();
    await page.waitForSelector('.sg-row', { timeout: 30_000 });
    await expect(page.locator('.sg-row')).toHaveCount(3);
    await expect(page.locator('.sg-row').filter({ hasText: '???' })).toHaveCount(1);

    await gotoTab(page, 'draft');
    const card = name => page.locator('.center-board-container .player-card', { hasText: name.split(' ')[1] });
    for (const name of NAMES.slice(0, 2)) await expect(card(name).first()).toBeVisible({ timeout: 20_000 });
    await expect(card(NAMES[2])).toHaveCount(0);
    const counts = await inStore(page, () => {
        const players = Object.values(JSON.parse(localStorage.getItem('db_players')));
        return players.filter(p => ['Aldo Quimby', 'Brice Harrowgate', 'Cyrus Vantreight'].includes(p.n)).length;
    });
    expect(counts).toBe(3);

    // An older season's places are that year's: no board is made or copied from there.
    await gotoTab(page, 'scouting');
    const copyItem = page.getByRole('menuitem', { name: 'Copy this board…' });
    await openMore(page);
    await expect(copyItem).toBeVisible();
    await page.keyboard.press('Escape');
    await page.evaluate(() => localStorage.setItem('viewed_season_v1', 's_2026'));
    await page.reload();
    await settle();
    await openMore(page);
    await expect(page.getByRole('menuitem', { name: /Export Board CSV/ })).toBeVisible();
    await expect(copyItem).toHaveCount(0);
    await expect(page.getByRole('menuitem', { name: 'New Board…' })).toHaveCount(0);
});
