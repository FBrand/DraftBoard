/** A40, on screen: what has not reached the database stays its author's. */
import { doc, remove } from './emulator.mjs';
import { test, expect, open, loaded, signIn } from './harness';
import { openHim, openRemarks } from '../support/fileExtras';

const MINE = 'second@example.com';

// X (L): stays until there is a backend with a sign-in and no database.
test('signing out with a refused change asks first, and the next expert sees nothing of it', async ({ browser }) => {
    const { page, uid } = await open(browser, { view: 'scouting', email: MINE });
    await openHim(page);
    // The page writes them into the season's list by itself: before the removal, or it counts too.
    await expect.poll(async () => (await doc('seasons/s_2026/members/all'))?.[uid]).toBe(true);
    // Removed while the page is open: the database refuses what they write next.
    await remove(`email2author/${MINE}`);
    // No look for it on the card: a refused write leaves the screen at once.
    const field = await openRemarks(page);
    await field.fill('Refused remark');
    await field.press('Enter');
    const bar = page.locator('.sync-status');
    await expect(bar).toContainText(/the database refused/, { timeout: 30_000 });

    await page.getByRole('button', { name: 'Sign out' }).click();
    const asked = page.locator('.modal-content', { hasText: 'Sign out with unsaved changes?' });
    await expect(asked).toContainText('1 change has not reached the database');
    await asked.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.locator('.session-user-name')).toHaveText(MINE.split('@')[0]);

    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.evaluate(() => { window.__same = true; });
    await asked.getByRole('button', { name: 'Sign out' }).click();
    await page.waitForFunction(() => !window.__same, null, { timeout: 60_000 });
    await loaded(page);
    await expect(bar).toHaveCount(0);

    await signIn(page, 'lead@example.com');
    await expect(page.locator('.session-user-name')).toHaveText('lead');
    await openHim(page);
    await expect(bar).toHaveCount(0);
    await expect(page.getByText('Refused remark')).toHaveCount(0);
});
