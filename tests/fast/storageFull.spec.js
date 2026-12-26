import { test, expect } from '@playwright/test';
import { openWarm, gotoTab, trackErrors } from './helpers';

/** A browser with no room left: preferences are lost, the app is not. */
test('switching stages with full storage keeps the app on screen', async ({ page }) => {
    const errors = trackErrors(page);
    await openWarm(page, 'draft');
    await page.evaluate(() => {
        Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
    });
    for (const tab of ['roster', 'draft', 'fa', 'udfa', 'scouting', 'draft']) {
        await gotoTab(page, tab);
        await expect(page.locator('.view-tabbar')).toBeVisible();
        await expect(page.locator('.roster-view, .main-layout, .scouting-layout').first()).toBeVisible();
    }
    await page.getByRole('button', { name: /Full Board/ }).click();
    await expect(page.locator('.main-layout')).toBeVisible();
    expect(errors.filter(e => !/favicon/i.test(e)), errors.join('\n')).toEqual([]);
});
