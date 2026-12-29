/** What the help shows an expert and an admin, and that its links scroll each time. */
import { put } from './emulator.mjs';
import { test, expect, open } from './harness';

// X (L): stays until there is a backend with a sign-in and no database.
test('an admin has the Admin tab from the draft screen, and a link scrolls at every click', async ({ browser }) => {
    test.setTimeout(240_000);
    await put('admins/boss@example.com', { addedBy: 'test-harness' });
    const { page } = await open(browser, { email: 'boss@example.com' });
    const help = page.getByRole('dialog', { name: 'Help' });

    await page.goto('/?help=admin');
    await expect(help.locator('h1')).toHaveText('Admin', { timeout: 60_000 });
    await expect(help.getByRole('button', { name: 'Admin' })).toBeVisible();

    await help.getByRole('button', { name: /Free Agency/ }).click();
    const body = help.locator('.help-body');
    const top = () => body.evaluate(el => el.scrollTop);
    const link = help.getByRole('link', { name: /For experts/ });
    await link.click();
    await expect.poll(top).toBeGreaterThan(0);
    const there = await top();
    await body.evaluate((el) => { el.scrollTop = 0; });
    await link.click();
    await expect.poll(top).toBe(there);
});

// X (L): stays until there is a backend with a sign-in and no database.
test('a signed-out reader has no expert text until asking for it, and never the Admin tab', async ({ browser }) => {
    const { page } = await open(browser);
    await page.goto('/?help=basics');
    const help = page.getByRole('dialog', { name: 'Help' });
    await expect(help.locator('h1')).toHaveText('Basics', { timeout: 60_000 });
    await help.getByRole('button', { name: /Free Agency/ }).click();
    await expect(help).not.toContainText('For experts');
    await help.getByRole('button', { name: 'Basics' }).click();
    await help.getByRole('link', { name: 'Show expert help' }).click();
    await help.getByRole('button', { name: /Free Agency/ }).click();
    await expect(help).toContainText('For experts');
    await expect(help.getByRole('button', { name: 'Admin' })).toHaveCount(0);
});
