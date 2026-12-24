import { test, expect, open, loaded } from './harness';

/**
 * What a viewer changes is theirs: it stays in their browser, and it is still
 * there when they come back.
 */
test('a viewer\'s own changes survive a reload', async ({ browser }) => {
    const { page } = await open(browser, { view: 'scouting' });
    // By name: the list is still filling, and its first row changes.
    const him = page.locator('.sg-row', { hasText: 'Fernando Mendoza' });
    const panel = page.locator('.side-panel.right-panel');
    await him.first().click({ timeout: 30_000 });
    await expect(panel).toContainText('Fernando Mendoza');
    await panel.getByPlaceholder(/Add strength/i).fill('Seen on my own');
    await panel.getByPlaceholder(/Add strength/i).press('Enter');
    await expect(panel.getByText('Seen on my own')).toBeVisible();
    await page.waitForTimeout(500);

    await page.reload();
    await loaded(page);
    // Still selected: the address carries him.
    await expect(panel).toContainText('Fernando Mendoza', { timeout: 30_000 });
    await expect(panel.getByText('Seen on my own')).toBeVisible();
});
