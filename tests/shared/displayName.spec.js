/** What an expert is called: their first name until they say, then what they said, to everybody. */
import { collection, patch } from './emulator.mjs';
import { test, expect, open, loaded } from './harness';
import { more } from '../support/header';

const ONE = 'daniel@one.example.com';

// X (L): stays until there is a backend with a sign-in and no database.
test('a name an expert gives themselves is shown to everybody and stays', async ({ browser }) => {
    test.setTimeout(240_000);
    const { page, uid } = await open(browser, { email: ONE });
    const name = page.locator('.session-user-name');
    await expect(name).toHaveText('daniel');

    // What an earlier version stored, the whole address, was never chosen.
    await patch(`authors/${uid}`, { n: ONE });
    await patch(`author_names/${uid}`, { n: ONE });
    await page.reload();
    await loaded(page, ONE);
    await expect.poll(async () => (await collection('author_names'))[uid].n).toBe('daniel');

    await page.locator('.view-tabbar-actions .app-menu-trigger').click();
    await page.getByRole('menuitem', { name: 'Your Name' }).click();
    const box = page.locator('.modal-content', { hasText: 'Your name' });
    await box.locator('input').fill('Daniel the Scout');
    await box.getByRole('button', { name: 'Save' }).click();
    await expect(box).toHaveCount(0);
    await expect(name).toHaveText('Daniel the Scout');
    await more(page, 'Run official Draft');

    const viewer = await open(browser);
    await expect(viewer.page.locator('.lead-control')).toHaveText('Following Daniel the Scout', { timeout: 30_000 });
    await page.goto('/?view=roster');
    await loaded(page);
    await page.getByRole('button', { name: 'Maintain it' }).click();
    await page.getByRole('button', { name: 'Make official' }).click();
    await page.locator('.modal-content').getByRole('button', { name: 'Make official' }).click();
    await viewer.page.goto('/?view=roster');
    await expect(viewer.page.locator('.official-bar')).toContainText('by Daniel the Scout', { timeout: 30_000 });

    // Signing in again leaves it.
    await page.reload();
    await loaded(page);
    await expect(name).toHaveText('Daniel the Scout');
    await page.waitForTimeout(1500);
    expect((await collection('author_names'))[uid].n).toBe('Daniel the Scout');
});
