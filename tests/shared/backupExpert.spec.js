/** What the Backup dialog says to somebody whose work is in the database. */
import { test, expect, open } from './harness';

// X (L): stays until there is a backend with a sign-in and no database.
test('the Backup dialog tells an expert what only this browser holds', async ({ browser }) => {
    const { page } = await open(browser, { view: 'scouting', email: 'second@example.com' });
    await page.locator('.view-tabbar-actions .app-menu-trigger').click();
    await page.getByRole('menuitem', { name: 'Backup…' }).click();
    const dialog = page.locator('.backup-dialog');
    await expect(dialog).toContainText('Your work, your own drafts and your settings are saved in the database. Only in this browser: changes not sent yet, which tab you have open and whether focus mode is on.');
    await expect(dialog).toContainText('Clearing site data deletes only changes not sent yet.');
    for (const untrue of ['deletes everything', 'starts empty', 'your copy', 'this data']) {
        await expect(dialog).not.toContainText(untrue);
    }
});
