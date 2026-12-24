import { test } from '@playwright/test';
import { expect, openWarm } from './helpers';

test('seasons: the year to roll over to is the next one, and can be changed', async ({ page }) => {
    await openWarm(page, 'scouting');
    await page.locator('.view-tabbar-actions .app-menu-trigger').click();
    await page.getByRole('menuitem', { name: /Seasons/i }).click();
    const year = page.locator('#season-year');
    await expect(year).toHaveValue('2027');
    const go = page.getByRole('button', { name: /Roll over/i });
    await expect(go).toBeEnabled();
    // Emptied, it stays empty rather than springing back to a year nobody typed.
    await year.fill('');
    await expect(year).toHaveValue('');
    await expect(go).toBeDisabled();
});
