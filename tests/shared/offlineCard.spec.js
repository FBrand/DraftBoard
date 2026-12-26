import { test, expect, open } from './harness.js';

test('a card opened while offline leaves no banner once the connection is back', async ({ browser }) => {
    const { page, traces } = await open(browser, { view: 'scouting' });
    await expect(page.locator('.sg-row').first()).toBeVisible({ timeout: 60_000 });
    // Every board is in, or going offline really would leave something missing.
    await expect(page.locator('.boards-loading')).toHaveCount(0, { timeout: 60_000 });
    for (const board of ['b_2026_dan', 'b_2026_ryan']) {
        await expect.poll(() => traces.some(line => line.includes(`boards/${board}/entries`)), { timeout: 60_000 }).toBe(true);
    }
    await expect(page.getByText('something is missing here')).toHaveCount(0);

    await page.context().setOffline(true);
    await page.locator('.sg-row').first().click();
    await expect.poll(() => traces.some(line => line.includes('Could not read evaluations/')), { timeout: 60_000 }).toBe(true);
    await page.context().setOffline(false);
    // Time for a banner to be drawn: its absence is what is being asked.
    await page.waitForTimeout(1000);

    await expect(page.locator('.side-panel.right-panel')).toBeVisible();
    await expect(page.getByText('something is missing here')).toHaveCount(0);
});
