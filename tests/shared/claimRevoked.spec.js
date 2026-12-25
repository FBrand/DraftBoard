import { collection, inviteExpert, patch, put } from './emulator.mjs';
import { test, expect, open } from './harness';

test('a removed expert\'s board is up for claiming at once, without a reload', async ({ browser }) => {
    const [dan] = Object.entries(await collection('boards')).find(([, b]) => b.g === 'dan');
    await inviteExpert('leaving@example.com');
    await put('admins/admin@example.com', { addedBy: 'test-harness' });
    await put('authors/leaving-uid', { n: 'Leaving', e: 'leaving@example.com' });
    await patch(`boards/${dan}`, { o: 'leaving-uid' });
    const { page } = await open(browser, { view: 'scouting', email: 'admin@example.com' });
    await page.locator('.switcher-btn', { hasText: 'Dan' }).click();
    const claim = page.getByRole('button', { name: /Claim This Board/i });
    await page.waitForTimeout(1500);
    await expect(claim).toHaveCount(0);

    await page.locator('.view-tabbar-actions .app-menu-trigger').click();
    await page.getByRole('menuitem', { name: /Manage Experts/i }).click();
    await page.getByRole('listitem').filter({ hasText: 'leaving@example.com' }).getByRole('button', { name: 'Revoke' }).click();
    await expect.poll(async () => Object.keys(await collection('email2author'))).not.toContain('leaving@example.com');
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(claim).toBeVisible();
});
