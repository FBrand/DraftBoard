import { test } from '@playwright/test';
import { expect, openWarm, gotoTab, TABS } from './helpers';

test('every stage opens on the full example folder', async ({ page }) => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await openWarm(page, null, { full: true });
    for (const tab of Object.keys(TABS)) await gotoTab(page, tab);
    await gotoTab(page, 'roster');
    await expect(page.locator('.rv-slot-name').first()).toBeVisible();
    await gotoTab(page, 'scouting');
    await expect.poll(() => page.locator('.sg-row').count()).toBeGreaterThan(300);
    expect(errors).toEqual([]);
});
