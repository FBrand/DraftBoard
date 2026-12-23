import { test, expect } from '@playwright/test';
import { openWarm, gotoTab } from './helpers';

/**
 * A removed player used to come back: his board entry outlived him, and both
 * Scouting and the Draft read their cast from entries.
 */
test('a player added by mistake and removed stays gone, in Scouting and the Draft', async ({ page }) => {
    await openWarm(page, 'scouting');
    await page.waitForSelector('.sg-row', { timeout: 30_000 });

    await page.getByRole('button', { name: '+ Add Players' }).click();
    const modal = page.locator('.add-prospects');
    await modal.getByPlaceholder('Player name').first().fill('Oswin Trebeck');
    await modal.getByPlaceholder('e.g. EDGE').first().fill('QB');
    await modal.getByRole('button', { name: /^Review/ }).click();
    await modal.getByRole('button', { name: /to board$/ }).click();

    const row = page.locator('.sg-row', { hasText: 'Oswin Trebeck' });
    await expect(row.first()).toBeVisible({ timeout: 20_000 });

    await row.first().click();
    const panel = page.locator('.side-panel.right-panel');
    await panel.locator('button').filter({ hasText: '✎' }).first().click();
    await panel.locator('button').filter({ hasText: /^Remove player$/ }).first().click();
    await panel.locator('button').filter({ hasText: /^Remove$/ }).first().click();
    await expect(row).toHaveCount(0, { timeout: 20_000 });

    await page.reload();
    await page.waitForSelector('.sg-row', { timeout: 45_000 });
    await expect(row).toHaveCount(0);

    await gotoTab(page, 'draft');
    const cards = page.locator('.center-board-container .player-card');
    await expect(cards.first()).toBeVisible({ timeout: 30_000 });
    await expect(cards.filter({ hasText: 'Trebeck' })).toHaveCount(0);
});
