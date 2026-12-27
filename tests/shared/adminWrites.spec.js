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

test('a first sign-in writes the author record and the name', async ({ browser }) => {
    const { uid } = await open(browser, { email: 'first@example.com' });
    expect((await doc(`authors/${uid}`)).e).toBe('first@example.com');
    expect(await doc(`author_names/${uid}`)).toEqual({ n: 'first@example.com' });
});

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

test('without a connection nothing is done, then or later', async ({ browser }) => {
    test.setTimeout(400_000);
    const { page, row, invite } = await experts(browser);
    const refused = () => expect(page.getByText('Nothing was changed.', { exact: false })).toBeVisible({ timeout: 90_000 });
    const unchanged = async () => {
        expect(await invites()).not.toContain('late@example.com');
        expect(await invites()).toContain('other@example.com');
        expect(await doc('admins/other@example.com')).toBeNull();
    };
    await page.context().setOffline(true);
    await invite('late@example.com');
    await refused();
    await row('other@example.com').getByRole('button', { name: 'Make admin' }).click();
    await refused();
    await row('other@example.com').getByRole('button', { name: 'Revoke' }).click();
    await refused();
    await page.context().setOffline(false);
    // A queued write would be sent now, by the page as it stands.
    await page.waitForTimeout(15_000);
    await unchanged();
    await page.reload({ waitUntil: 'commit' });
    await page.waitForSelector('.view-tabbar', { timeout: 60_000 });
    await page.waitForTimeout(5_000);
    await unchanged();
});

test('an invite whose answer is lost is reported as what is in the database', async ({ browser }) => {
    const { page, row, invite } = await experts(browser);
    let lost = 0;
    await page.route(/documents:commit/, async (route) => {
        if (!route.request().postData()?.includes('email2author') || lost) return route.continue();
        lost += 1;
        await route.fetch();
        return route.abort();
    });
    await invite('lost@example.com');
    await expect(row('lost@example.com')).toContainText('Invited', { timeout: 60_000 });
    expect(lost).toBe(1);
    expect(await invites()).toContain('lost@example.com');
});
