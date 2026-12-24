import { test } from '@playwright/test';
import { expect, openWarm } from './helpers';

const openSettings = async (page) => {
    await page.locator('.top-panel .app-menu-trigger').click();
    await page.getByRole('menuitem', { name: /Settings/i }).click();
    await expect(page.locator('.app-settings')).toBeVisible();
};
const save = async (page) => {
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('.app-settings')).toBeHidden();
};

test('settings: the line-up table is edited by ticking, and kept', async ({ page }) => {
    await openWarm(page, 'scouting');
    await openSettings(page);
    const tick = (name, spot) => page.getByRole('checkbox', { name: `${name} at ${spot}`, exact: true });

    // A spot nobody can fill, and a name that can go nowhere, are said out loud.
    await tick('QB', 'QB').uncheck();
    await expect(page.locator('.lineup-warning').filter({ hasText: 'can stand nowhere' })).toContainText('QB');
    await tick('QB', 'QB').check();

    // A name of one's own.
    const add = page.getByPlaceholder('Another name').last();
    await add.fill('star');
    await add.press('Enter');
    await tick('STAR', 'CB.N').check();
    await save(page);

    await page.reload();
    await page.waitForSelector('.sg-row', { timeout: 45_000 });
    await openSettings(page);
    await expect(tick('STAR', 'CB.N')).toBeChecked();
    await expect(tick('QB', 'QB')).toBeChecked();
});
