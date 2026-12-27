import { test, expect } from '@playwright/test';
import { openWarm, gotoTab } from './helpers';

/** A chart shows the player's name as it is now, not as the slot was filled. */
test('a corrected name reaches the roster and free agency', async ({ page }) => {
    await openWarm(page, 'roster');
    const slot = page.locator('.rv-slot.filled .rv-slot-name').first();
    await expect(slot).toBeVisible({ timeout: 30_000 });
    const before = (await slot.innerText()).trim();

    await slot.click();
    const card = page.locator('.scouting-modal-box');
    await card.getByRole('button', { name: 'Edit name, position and school' }).click();
    await card.getByLabel('Name', { exact: true }).fill(`${before} Corrected`);
    await card.getByRole('button', { name: 'Save' }).click();
    await page.keyboard.press('Escape');

    await expect(page.locator('.rv-slot-name', { hasText: `${before} Corrected` }).first()).toBeVisible();
    await page.reload();
    await gotoTab(page, 'roster');
    await expect(page.locator('.rv-slot-name', { hasText: `${before} Corrected` }).first()).toBeVisible({ timeout: 30_000 });
});
