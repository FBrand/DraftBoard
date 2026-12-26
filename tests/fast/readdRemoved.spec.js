import { test } from '@playwright/test';
import { expect, openWarm } from './helpers';
import { inStore } from '../support/kept';

/** Adding somebody again is bringing him back, so there is nothing left to restore. */
test('scouting: a removed player who is added again is back, and not still listed as removed', async ({ page }) => {
    await openWarm(page, 'scouting');
    await page.waitForSelector('.sg-row', { timeout: 45_000 });
    const row = page.locator('.sg-row', { hasText: 'Oswin Trebeck' });
    const add = async () => {
        await page.getByRole('button', { name: '+ Add Players' }).click();
        const dialog = page.locator('.modal-content.add-prospects');
        await dialog.getByPlaceholder('Player name').first().fill('Oswin Trebeck');
        await dialog.getByPlaceholder('e.g. EDGE').first().fill('QB');
        await dialog.getByPlaceholder('e.g. Georgia').first().fill('Iowa');
        await dialog.getByRole('button', { name: /^Review/ }).click();
        await dialog.getByRole('button', { name: /to board$/ }).click();
        await expect(row.first()).toBeVisible();
    };
    const removedCount = async () => {
        await page.locator('button').filter({ hasText: /^More/ }).first().click();
        await expect(page.getByText('Settings…')).toBeVisible();
        const n = await page.getByText(/Restore \d+ Removed/).count();
        await page.keyboard.press('Escape');
        return n;
    };

    await add();
    await row.first().click();
    const panel = page.locator('.side-panel.right-panel');
    await panel.locator('button').filter({ hasText: '✎' }).first().click();
    await panel.locator('button').filter({ hasText: /^Remove player$/ }).first().click();
    await panel.locator('button').filter({ hasText: /^Remove$/ }).first().click();
    await expect(row).toHaveCount(0);
    expect(await removedCount()).toBe(1);

    await add();
    expect(await inStore(page, () => Object.values(JSON.parse(localStorage.getItem('db_players'))).filter(p => p.n === 'Oswin Trebeck').length), 'the same record').toBe(1);
    await page.reload();
    await expect(row.first()).toBeVisible({ timeout: 45_000 });
    expect(await removedCount(), 'he is back').toBe(0);
});
