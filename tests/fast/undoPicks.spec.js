import { test, expect } from '@playwright/test';
import { openWarm } from './helpers';

test('undo takes back the latest pick, again and again, across a reload', async ({ page }) => {
    await openWarm(page, 'draft', { full: true });
    const headline = page.locator('.pick-info:visible').first();
    const undo = async (pick) => {
        await page.locator('.undo-pill:visible').first().click();
        await expect(headline).toContainText(`#${pick}`);
    };
    await expect(headline).toContainText('DRAFT COMPLETE', { timeout: 30_000 });
    for (const pick of [257, 256, 255]) await undo(pick);

    await page.reload();
    await page.waitForSelector('.view-tabbar', { timeout: 45_000 });
    await expect(headline).toContainText('#255', { timeout: 30_000 });
    for (const pick of [254, 253]) await undo(pick);
});
