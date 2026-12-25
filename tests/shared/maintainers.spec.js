import { collection, doc } from './emulator.mjs';
import { test, expect, open } from './harness';

/** The shared board is its maintainer's: claiming it is what lets an expert edit, and others only read. */
test('one expert maintains the shared board and another cannot edit it', async ({ browser }) => {
    const [season] = Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026);
    const control = page => page.locator('.lead-control', { hasText: 'shared board' });
    const addPlayers = page => page.getByRole('button', { name: '+ Add Players' });

    const { page: first, uid } = await open(browser, { view: 'scouting', email: 'first@example.com' });
    await expect(control(first)).toContainText('Nobody maintains the shared board', { timeout: 30_000 });
    await first.getByRole('button', { name: 'Maintain it' }).click();
    await expect(control(first)).toContainText('You maintain the shared board', { timeout: 30_000 });
    await expect.poll(async () => (await doc(`maintainers/${season}_consensus`)).o).toBe(uid);

    const { page: second } = await open(browser, { view: 'scouting', email: 'second@example.com' });
    await expect(control(second)).toContainText('maintains the shared board', { timeout: 30_000 });
    await expect(second.getByRole('button', { name: 'Maintain it' })).toHaveCount(0);
    await second.locator('.sg-row').first().click();
    await expect(second.locator('.side-panel.right-panel').getByRole('button', { name: /Avoid/ })).toHaveCount(0);

    await first.locator('.sg-row').first().click();
    await expect(first.locator('.side-panel.right-panel').getByRole('button', { name: /Avoid/ }).first()).toBeVisible();
});
