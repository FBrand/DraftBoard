import { test, expect } from '@playwright/test';
import { TABS, gotoTab, openWarm, trackErrors } from '../fast/helpers';

/** At 390px: every tab, and the big windows, each with a way out that a finger can reach. */
test('every tab and the main windows open on a phone, and close again', async ({ page }) => {
    const errors = trackErrors(page);
    await openWarm(page);
    for (const name of Object.keys(TABS)) {
        await gotoTab(page, name);
        await expect(page.locator('.view-tab.active')).toHaveText(TABS[name]);
        const wide = await page.evaluate(() => document.documentElement.scrollWidth);
        // Not innerWidth: on a phone that grows with a page that is too wide.
        expect(wide, `${name} is wider than the screen`).toBeLessThanOrEqual(page.viewportSize().width + 1);
    }
    for (const item of [/Seasons/, /Backup/]) {
        await page.locator('.view-tabbar-actions .app-menu-trigger').click();
        await page.getByRole('menuitem', { name: item }).first().click();
        const window_ = page.locator('.modal-overlay').last();
        await expect(window_).toBeVisible();
        const close = window_.getByRole('button', { name: /^(×|Close|Cancel)$/ }).first();
        await expect(close, `${item}: a way out on the screen`).toBeInViewport();
        await close.click();
        await expect(page.locator('.modal-overlay')).toHaveCount(0);
    }
    expect(errors, errors.join('\n')).toEqual([]);
});
