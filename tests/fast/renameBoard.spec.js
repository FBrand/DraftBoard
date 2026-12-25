import { test, expect } from '@playwright/test';
import { openWarm } from './helpers';

test('a board is renamed from Scouting, and keeps its link', async ({ page }) => {
    await openWarm(page, 'scouting', { full: true });
    const tab = name => page.locator('.switcher-btn', { hasText: name });
    await tab('Dan').click();
    await page.getByRole('button', { name: 'Rename Board' }).click();
    const dialog = page.locator('.rv-inline-dialog');
    await dialog.getByRole('textbox').fill('Daniel');
    await dialog.getByRole('button', { name: 'Rename', exact: true }).click();
    await expect(tab('Daniel')).toBeVisible();
    await page.reload();
    await expect(tab('Daniel')).toBeVisible({ timeout: 30_000 });
    await expect(page).toHaveURL(/board=dan\b/);
});
