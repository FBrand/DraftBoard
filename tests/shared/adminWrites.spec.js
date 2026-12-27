/** What an admin does to who is an expert: done now, or not at all. */
import { collection, doc, inviteExpert, put } from './emulator.mjs';
import { test, expect, open } from './harness';

const ADMIN = 'boss@example.com';
const invites = async () => Object.keys(await collection('email2author'));

async function experts(browser) {
    await put(`admins/${ADMIN}`, { addedBy: 'test-harness' });
    await inviteExpert('other@example.com');
    await put('authors/other-uid', { n: 'Other', e: 'other@example.com' });
    const { page, uid } = await open(browser, { email: ADMIN });
    await page.locator('.view-tabbar-actions .app-menu-trigger').click();
    await page.getByRole('menuitem', { name: /Manage Experts/i }).click();
    const row = email => page.getByRole('listitem').filter({ hasText: email });
    const invite = async (email) => {
        await page.getByPlaceholder('expert@example.com').fill(email);
        await page.locator('.expert-invite [type="submit"]').click();
    };
    await expect(row('other@example.com')).toBeVisible({ timeout: 30_000 });
    return { page, uid, row, invite };
}

// X (L): stays until there is a backend with a sign-in and no database.
test('an admin invites, makes an admin, takes it back, removes and reinstates', async ({ browser }) => {
    const { page, row, invite } = await experts(browser);
    await invite('new@example.com');
    await expect(row('new@example.com')).toContainText('Invited', { timeout: 30_000 });
    expect((await doc('email2author/new@example.com')).invitedBy).toBe(ADMIN);

    // Invited again: the first invite stands, which nobody may rewrite.
    const { invitedAt } = await doc('email2author/new@example.com');
    await invite('new@example.com');
    await expect(page.getByText(/new@example.com invited/)).toBeVisible({ timeout: 30_000 });
    expect((await doc('email2author/new@example.com')).invitedAt).toBe(invitedAt);

    await row('other@example.com').getByRole('button', { name: 'Make admin' }).click();
    await expect(row('other@example.com')).toContainText('Remove admin', { timeout: 30_000 });
    expect((await doc('admins/other@example.com')).addedBy).toBe(ADMIN);
    await row('other@example.com').getByRole('button', { name: 'Remove admin' }).click();
    await expect(row('other@example.com')).toContainText('Make admin', { timeout: 30_000 });
    expect(await doc('admins/other@example.com')).toBeNull();

    await row('other@example.com').getByRole('button', { name: 'Make admin' }).click();
    await expect(row('other@example.com')).toContainText('Remove admin', { timeout: 30_000 });
    await row('other@example.com').getByRole('button', { name: 'Revoke' }).click();
    await expect(row('other@example.com')).toContainText('Revoked', { timeout: 30_000 });
    expect(await invites()).not.toContain('other@example.com');
    expect(await doc('admins/other@example.com')).toBeNull();
    expect(await doc('authors/other-uid')).toMatchObject({ n: 'Other', e: 'other@example.com', x: true });

    await row('other@example.com').getByRole('button', { name: 'Reinstate' }).click();
    await expect(row('other@example.com')).toContainText('Active', { timeout: 30_000 });
    expect(await invites()).toContain('other@example.com');
    expect((await doc('authors/other-uid')).x).toBeNull();
});

