/** Publishing is offered only where it works: not in a season the show has left. */
import { put } from './emulator.mjs';
import { test, expect, open, loaded } from './harness';

// X (L): stays until there is a backend with a sign-in and no database.
test('a maintainer whose season the show has left is not offered "Make official"', async ({ browser }) => {
    test.setTimeout(240_000);
    const { page } = await open(browser, { view: 'roster', email: 'keeper@example.com' });
    const button = page.locator('.official-bar').getByRole('button', { name: 'Make official' });
    const views = ['roster', 'fa'];
    const show = async (view) => {
        await page.goto(`/?view=${view}`);
        await loaded(page, 'keeper@example.com');
        await expect(page.getByText(/You maintain the official/)).toBeVisible({ timeout: 30_000 });
    };
    for (const view of views) {
        await page.goto(`/?view=${view}`);
        await loaded(page, 'keeper@example.com');
        await page.getByRole('button', { name: 'Maintain it' }).click();
        await show(view);
        await expect(button).toBeVisible();
    }

    // The show moves on; this expert stays in 2026.
    await put('seasons/s_2027', { y: 2027, t: 'open' });
    await put('settings/show', { s: 's_2027' });
    for (const view of views) {
        await show(view);
        await expect(page.locator('.official-bar')).toBeVisible();
        await expect.configure({ soft: true })(button, view).toHaveCount(0);
    }
});
