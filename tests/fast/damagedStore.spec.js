import { test } from '@playwright/test';
import { expect, openWarm, gotoTab } from './helpers';

test('stored data that will not parse is said out loud, and kept', async ({ page }) => {
    await openWarm(page, 'scouting');
    await page.waitForSelector('.sg-row', { timeout: 45_000 });
    // Half a file, as a full disk or a killed tab leaves it.
    const half = await page.evaluate(() => {
        const text = localStorage.getItem('db_players').slice(0, 5000);
        localStorage.setItem('db_players', text);
        return text;
    });
    await page.reload();
    await page.waitForSelector('.view-tabbar', { timeout: 45_000 });
    await expect(page.getByText(/could not be read \(db_players\)/i)).toBeVisible({ timeout: 20_000 });

    // Working on writes the collection again; what was there has to outlive that.
    await gotoTab(page, 'scouting');
    await page.getByRole('button', { name: '+ Add Players' }).click();
    const modal = page.locator('.add-prospects');
    await modal.getByPlaceholder('Player name').first().fill('Aldo Quimby');
    await modal.getByPlaceholder('e.g. EDGE').first().fill('QB');
    await modal.getByRole('button', { name: /^Review/ }).click();
    await modal.getByRole('button', { name: /to board$/ }).click();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('db_players')?.includes('Aldo Quimby'))).toBe(true);
    expect(await page.evaluate(() => localStorage.getItem('damaged_db_players'))).toBe(half);
});
