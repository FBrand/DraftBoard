import { test, expect } from '@playwright/test';
import { openWarm } from './helpers';
import { draftAlone } from '../support/ownDraft';

test('undo takes back the latest pick, again and again, across a reload', async ({ page }) => {
    await openWarm(page, 'draft', { full: true });
    await draftAlone(page);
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

test('reset says how many players it clears, and leaves the page where it is', async ({ page }) => {
    await openWarm(page, 'draft', { full: true });
    await draftAlone(page);
    const headline = page.locator('.pick-info:visible').first();
    await expect(headline).toContainText('DRAFT COMPLETE', { timeout: 30_000 });
    await page.evaluate(() => { window.stayed = true; });

    await page.locator('button').filter({ hasText: /^More/ }).first().click();
    await page.locator('[role="menuitem"], .app-menu-item').filter({ hasText: /Reset Draft/ }).first().click();
    await expect(page.getByText(/clears \d{3} picks/)).toBeVisible();
    await page.getByLabel('Back up first').uncheck();
    await page.getByRole('button', { name: 'Reset', exact: true }).click();

    await expect(headline).toContainText('#1');
    expect(await page.evaluate(() => window.stayed)).toBe(true);
    await page.reload();
    await expect(headline).toContainText('#1', { timeout: 30_000 });
});
