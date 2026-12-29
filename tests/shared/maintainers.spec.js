import { collection, doc } from './emulator.mjs';
import { test, expect, open } from './harness';

/** The shared board is its maintainer's: claiming it is what lets an expert edit, and others only read. */
// X (L): stays until there is a backend with a sign-in and no database.
test('one expert maintains the shared board and another cannot edit it', async ({ browser }) => {
    const [season] = Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026);
    const control = page => page.locator('.board-switcher.maintained');
    const entry = page => page.getByRole('menuitem', { name: 'Maintain shared board' });
    const openMenu = page => page.locator('.top-actions .app-menu-trigger').click();
    const addPlayers = page => page.getByRole('button', { name: '+ Add Players' });

    const { page: first, uid } = await open(browser, { view: 'scouting', email: 'first@example.com' });
    await expect(control(first)).toHaveText('Unmaintained', { timeout: 30_000 });
    await openMenu(first);
    await entry(first).click();
    await expect(control(first)).toHaveText('MAINTAINED BYYou', { timeout: 30_000 });
    await expect.poll(async () => (await doc(`maintainers/${season}_consensus`)).o).toBe(uid);

    const { page: second } = await open(browser, { view: 'scouting', email: 'second@example.com' });
    await expect(control(second)).toHaveText('MAINTAINED BYfirst', { timeout: 30_000 });
    await openMenu(second);
    await expect(second.getByRole('menuitem', { name: /Export Board CSV/ })).toBeVisible();
    await expect(entry(second)).toHaveCount(0);
    await expect(second.getByRole('menuitem', { name: 'Release shared board' })).toHaveCount(0);
    await second.keyboard.press('Escape');
    await second.locator('.sg-row').first().click();
    await expect(second.locator('.side-panel.right-panel').getByRole('button', { name: /Avoid/ })).toHaveCount(0);

    // Nothing is offered that would be dropped without a word.
    await addPlayers(second).click();
    await expect(second.locator('.add-prospects')).toContainText('not stored on it');
    await second.locator('.add-prospects .close-button').click();
    await second.locator('.view-tabbar button', { hasText: 'Draft Board' }).click();
    await second.getByRole('button', { name: /^More/ }).first().click();
    await expect(second.getByRole('menuitem', { name: /Export Picks/ })).toBeVisible();
    await expect(second.getByRole('menuitem', { name: /Edit Board/ })).toHaveCount(0);

    await first.locator('.sg-row').first().click();
    await expect(first.locator('.side-panel.right-panel').getByRole('button', { name: /Avoid/ }).first()).toBeVisible();
});
