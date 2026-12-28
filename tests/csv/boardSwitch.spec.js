/** A board switch goes from one board to the other, with nothing between. */
import { test, expect } from '@playwright/test';
import { pickBoard } from '../support/header';
import { settled } from '../support/viewer';

/** Keeps every different thing the board shows from now on. */
const record = page => page.evaluate(() => {
    const grid = () => document.querySelector('.board-grid').innerText;
    window.shown = [grid()];
    new MutationObserver(() => { if (window.shown.at(-1) !== grid()) window.shown.push(grid()); })
        .observe(document.body, { childList: true, subtree: true, characterData: true });
});

for (const view of ['draft', 'udfa']) {
    test(`a first board switch shows nothing between the two: ${view}`, async ({ page }) => {
        await page.goto(`/?view=${view}`);
        await settled(page);
        await expect(page.locator('.board-grid [class*=card]').first()).toBeVisible({ timeout: 30_000 });
        await page.waitForTimeout(2000);
        await record(page);
        await pickBoard(page, 'Dan');
        await page.waitForTimeout(1500);
        const frames = await page.evaluate(() => window.shown);
        expect(frames.length, frames.map(f => f.slice(0, 120)).join('\n---\n')).toBe(2);
    });
}
