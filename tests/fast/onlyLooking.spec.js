import { test } from '@playwright/test';
import { expect, openCold, gotoTab, TABS } from './helpers';
import { versions } from '../support/kept';

/** The first start copies the shipped data in. After that, looking around stores nothing. */
test('looking at every stage writes no data', async ({ page }) => {
    await openCold(page, 'roster');
    await page.waitForSelector('.rv-slot-name', { timeout: 45_000 });
    await page.waitForTimeout(1500);
    const before = await versions(page);
    expect(Object.keys(before).length).toBeGreaterThan(100);

    for (const tab of Object.keys(TABS)) { await gotoTab(page, tab); await page.waitForTimeout(700); }
    expect(await versions(page), 'while walking the stages').toEqual(before);

    // And coming back later.
    await page.reload();
    for (const tab of Object.keys(TABS)) { await gotoTab(page, tab); await page.waitForTimeout(700); }
    expect(await versions(page), 'on a second visit').toEqual(before);
});
