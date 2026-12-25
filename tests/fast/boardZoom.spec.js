import { test } from '@playwright/test';
import { expect, openWarm } from './helpers';

/** On a phone the board can be shrunk to show more of its columns. */
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test('draft: a phone can zoom the board out and back', async ({ page }) => {
    await openWarm(page, 'draft');
    const board = page.locator('.center-board-container');
    const card = board.locator('.player-card').first();
    await expect(card).toBeVisible({ timeout: 30_000 });
    const width = async () => (await card.boundingBox()).width;
    const before = await width();
    const shown = async () => (await board.boundingBox()).width;
    const wide = await shown();

    for (let i = 0; i < 4; i += 1) await page.getByRole('button', { name: 'Zoom out' }).click();
    await expect(page.locator('.board-zoom')).toContainText('60%');
    expect(await width()).toBeLessThan(before * 0.7);
    // The board shrinks inside its space; the space stays.
    expect(await shown()).toBe(wide);

    for (let i = 0; i < 4; i += 1) await page.getByRole('button', { name: 'Zoom in' }).click();
    expect(Math.abs(await width() - before)).toBeLessThan(2);
});
