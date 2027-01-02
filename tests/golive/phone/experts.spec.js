/** Manage menu on a phone, by finger: row M2. */
import { collection, doc, inviteExpert, put } from '../../shared/emulator.mjs';
import { test, expect, open } from '../../shared/harness';

const ADMIN = 'boss@example.com';
const OTHER = 'other@example.com';
const invited = async () => Object.keys(await collection('email2author'));
const experts = page => page.locator('.modal-content.app-settings');
const form = page => page.getByPlaceholder('expert@example.com');
async function manage(browser, email) {
    await put(`admins/${ADMIN}`, { addedBy: 'test-harness' });
    await inviteExpert(OTHER);
    const { page } = await open(browser, { email });
    await page.locator('.view-tabbar-actions .app-menu-trigger').tap();
    await page.getByRole('menuitem', { name: /Manage Experts/ }).tap();
    await expect(experts(page)).toContainText(OTHER.split('@')[0], { timeout: 30_000 });
    return page;
}
const invite = async (page, email) => {
    await form(page).tap();
    await form(page).fill(email);
    await experts(page).locator('[type="submit"]').tap();
};

test.describe('M2 invite an expert', () => {
    test('happy: the invite is stored and listed', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ browser }) => {
        const page = await manage(browser, ADMIN);
        await invite(page, 'new@example.com');
        await expect(experts(page).getByRole('listitem').filter({ hasText: 'new@example.com' }))
            .toContainText('Invited', { timeout: 30_000 });
        expect((await doc('email2author/new@example.com')).invitedBy).toBe(ADMIN);
    });
    test('bad: a non-admin has no way to invite', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ browser }) => {
        const page = await manage(browser, OTHER);
        await expect(experts(page)).toContainText('Only an admin can invite or remove experts.', { timeout: 30_000 });
        await expect(form(page)).toHaveCount(0);
    });
    test('bad: something that is no address is not invited', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ browser }) => {
        const page = await manage(browser, ADMIN);
        const before = await invited();
        await invite(page, 'not an address');
        await page.waitForTimeout(2000);
        expect(await invited()).toEqual(before);
    });
});
