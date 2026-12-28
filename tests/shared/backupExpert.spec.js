/** What the Backup dialog says to somebody whose work is in the database. */
import { test, expect, open } from './harness';

// X (L): stays until there is a backend with a sign-in and no database.
test('the Backup dialog tells an expert what only this browser holds', async ({ browser }) => {
    const { page } = await open(browser, { view: 'scouting', email: 'second@example.com' });
    await page.locator('.view-tabbar-actions .app-menu-trigger').click();
    await page.getByRole('menuitem', { name: 'Backup…' }).click();
    const dialog = page.locator('.backup-dialog');
    await expect(dialog).toContainText('Your boards, roster, free agency and remarks are saved in the database. Only in this browser: your own draft, your view settings and changes not sent yet.');
    await expect(dialog).toContainText('Clearing site data deletes only what is in this browser.');
    for (const untrue of ['deletes everything', 'starts empty', 'your copy', 'this data']) {
        await expect(dialog).not.toContainText(untrue);
    }
});
