import { test } from '@playwright/test';
import { expect, openWarm } from './helpers';
import { ownBoard } from '../support/header';

/** What is typed about a player while adding them is on their card afterwards. */
test('scouting: a strength typed under Add Players is on the player', async ({ page }) => {
    await openWarm(page, 'scouting');
    await ownBoard(page);
    await page.getByRole('button', { name: '+ Add Players' }).click();
    const modal = page.locator('.add-prospects');
    await modal.getByPlaceholder('Player name').first().fill('Quill Ashgrove');
    await modal.getByPlaceholder('e.g. EDGE').first().fill('QB');
    await modal.getByRole('button', { name: /^Review/ }).click();
    await modal.getByRole('button', { name: /Add strength/ }).click();
    await modal.locator('.ap-bullet input').fill('Quick release');
    await modal.getByRole('button', { name: /to board$/ }).click();
    await expect(modal).toBeHidden({ timeout: 20_000 });

    const panel = page.locator('.side-panel.right-panel');
    await page.locator('.sg-row', { hasText: 'Quill Ashgrove' }).click();
    await expect(panel.getByText('Quick release')).toBeVisible({ timeout: 20_000 });
    await page.reload();
    await expect(panel.getByText('Quick release')).toBeVisible({ timeout: 45_000 });
});
