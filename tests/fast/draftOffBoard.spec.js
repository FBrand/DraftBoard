import { test, expect } from '@playwright/test';
import { openWarm } from './helpers';
import { boardOption } from '../support/header';

/** A player only one board has is drafted once, and then shows as taken. */
test('drafting a player added on another board takes him once', async ({ page }) => {
    await openWarm(page, 'scouting');
    await page.waitForSelector('.sg-row', { timeout: 30_000 });
    const settle = async () => {
        await page.waitForLoadState('load');
        await page.waitForSelector('.view-tabbar', { timeout: 45_000 });
    };
    const newBoard = async (name) => {
        await page.locator('button').filter({ hasText: /^More/ }).first().click();
        await page.locator('[role="menuitem"], .app-menu-item').filter({ hasText: /New Board/i }).first().click();
        await page.locator('.modal-overlay input.text-input, [role="dialog"] input').first().fill(name);
        await page.locator('button').filter({ hasText: /^Create Board$/ }).first().click();
        await expect(boardOption(page, name)).toHaveCount(1, { timeout: 20_000 });
    };

    await page.locator('.view-tabbar-actions .app-menu-trigger').click();
    await page.getByRole('menuitem', { name: /Seasons/i }).click();
    await page.locator('#season-year').fill('2027');
    await page.getByRole('button', { name: /Roll over/i }).click();
    await settle();
    await newBoard('Alpha');
    await newBoard('Beta');
    await page.getByRole('button', { name: '+ Add Players' }).click();
    const modal = page.locator('.add-prospects');
    await modal.getByPlaceholder('Player name').first().fill('Quill Ashgrove');
    await modal.getByPlaceholder('e.g. EDGE').first().fill('QB');
    await modal.getByRole('button', { name: /^Review/ }).click();
    await modal.getByRole('button', { name: /to board$/ }).click();
    await expect(modal).toBeHidden({ timeout: 20_000 });

    await page.goto('/?view=draft&board=alpha');
    await settle();
    const picks = () => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('db_players')))
        .filter(p => p.n === 'Quill Ashgrove').map(p => p.k ?? null));
    const card = page.locator('.center-board-container .player-card', { hasText: 'Ashgrove' }).first();
    await card.click({ timeout: 30_000 });
    await expect.poll(picks, { timeout: 20_000 }).toEqual([1]);

    await page.waitForTimeout(500);
    const again = page.locator('.center-board-container .player-card', { hasText: 'Ashgrove' });
    if (await again.count()) await again.first().click({ force: true });
    await page.waitForTimeout(500);
    expect(await picks()).toEqual([1]);
    await page.reload();
    await settle();
    await page.waitForTimeout(1200);
    expect(await picks()).toEqual([1]);
});
