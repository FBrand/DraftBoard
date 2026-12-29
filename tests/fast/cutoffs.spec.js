import { test } from '@playwright/test';
import { expect, gotoTab, openWarm } from './helpers';

/** Nothing in a side column is wider than the column, at the two common desktop widths. */
const outside = (page, part, column) => page.evaluate(([p, c]) => [...document.querySelectorAll(p)]
    .filter(el => el.getBoundingClientRect().width > 0)
    .map(el => Math.round(el.getBoundingClientRect().right - el.closest(c).getBoundingClientRect().right))
    .filter(over => over > 0), [part, column]);

for (const width of [1440, 1920]) {
    test(`at ${width}px the search boxes and the signed players fit their columns`, async ({ page }) => {
        test.skip(page.viewportSize().width < 800, 'the columns are beside each other on a desktop only');
        await page.setViewportSize({ width, height: 900 });
        await openWarm(page, 'draft', { full: true });
        for (const [tab, part, column] of [
            ['draft', '.search-input', '.side-panel'],
            ['scouting', '.search-input', '.side-panel'],
            ['udfa', '.udfa-signed-card .player-card', '.udfa-signed-panel'],
        ]) {
            await gotoTab(page, tab);
            await expect(page.locator(part).first()).toBeVisible({ timeout: 30_000 });
            expect.soft(await outside(page, part, column), `${tab}: ${part}`).toEqual([]);
        }
    });
}
