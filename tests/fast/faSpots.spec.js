import { test } from '@playwright/test';
import { expect, openWarm } from './helpers';

/** Free agency has no practice squad, so nobody may be put in one. */
test('free agency: taking a spot away hides nobody', async ({ page }) => {
    await openWarm(page, 'fa');
    await page.waitForSelector('.roster-grid', { timeout: 45_000 });
    const names = () => page.locator('.rv-slot-name').allInnerTexts();
    const before = (await names()).sort();
    const row = page.locator('.rv-pos-cell').first();
    await row.getByRole('button', { name: '-', exact: true }).click();
    await expect.poll(() => row.innerText()).toContain('1');
    await page.waitForTimeout(500);
    expect((await names()).sort()).toEqual(before);
});
