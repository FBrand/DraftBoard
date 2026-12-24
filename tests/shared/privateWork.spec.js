import { test, expect, open, loaded } from './harness';

/**
 * What a viewer changes is theirs: it stays in their browser, and it is still
 * there when they come back.
 */
test('a viewer\'s own changes survive a reload', async ({ browser }) => {
    const { page } = await open(browser, { view: 'scouting' });
    const row = page.locator('.sg-row').first();
    await row.click();
    const panel = page.locator('.side-panel.right-panel');
    await panel.getByPlaceholder(/Add strength/i).fill('Seen on my own');
    await panel.getByPlaceholder(/Add strength/i).press('Enter');
    await expect(panel.getByText('Seen on my own')).toBeVisible();
    await page.waitForTimeout(500);

    await page.reload();
    await loaded(page);
    await page.locator('.sg-row').first().click();
    await expect(panel.getByText('Seen on my own')).toBeVisible();
});
