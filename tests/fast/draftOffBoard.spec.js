import { test, expect } from '@playwright/test';
import { openWarm } from './helpers';
import { boardOption } from '../support/header';
import { ownPicks } from '../support/ownDraft';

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
    const picks = async () => (await ownPicks(page, 's_2027')).filter(p => p.name === 'Quill Ashgrove').map(p => p.pickNumber);
    // Unranked on Alpha, so not on its board: drafted by name.
    await expect(page.locator('.board-grid')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.center-board-container .player-card', { hasText: 'Ashgrove' })).toHaveCount(0);
    const draftByName = async () => {
        await page.getByRole('button', { name: '+ Draft Unranked Player' }).click({ timeout: 30_000 });
        const form = page.locator('.modal-content');
        await form.locator('.ap-f-name').fill('Quill Ashgrove');
        await form.locator('.ap-f-position').fill('QB');
        // No school on either side, so the person says it is him.
        await form.getByRole('option', { name: /Quill Ashgrove/ }).click({ timeout: 30_000 });
        await form.getByRole('button', { name: 'Draft', exact: true }).click({ timeout: 30_000 });
    };
    await draftByName();
    await expect.poll(picks, { timeout: 20_000 }).toEqual([1]);

    await draftByName();
    await page.waitForTimeout(500);
    expect(await picks()).toEqual([1]);
    await page.reload();
    await settle();
    await page.waitForTimeout(1200);
    expect(await picks()).toEqual([1]);
});
