/** What the Backup window says to somebody whose work is in the database. */
import { test, expect, open } from './harness';
import { openBackup } from '../support/header';

// X (L): stays until there is a backend with a sign-in and no database.
test('the Backup window offers an expert a copy of the database, and says nothing about this browser', async ({ browser }) => {
    const { page } = await open(browser, { view: 'scouting', email: 'second@example.com' });
    await openBackup(page);
    const dialog = page.locator('.backup-dialog');
    await expect(dialog).toContainText('Save a copy of the database content you see as a file.');
    await expect(dialog).toContainText('The file includes the invited experts’ e-mail addresses, but not other experts’ private boards.');
    await expect(dialog).toContainText('No backup downloaded yet.');
    for (const local of [/browser/i, /permanent storage/i, /home screen/i, /site data/i]) await expect(dialog).not.toContainText(local);
    for (const name of ['Import backup', 'Download backup', 'Close']) await expect(dialog.getByRole('button', { name })).toBeVisible();
});

test('an older file is offered to an expert as settings only, not as a replacement of their work', async ({ browser }) => {
    const { page } = await open(browser, { view: 'scouting', email: 'second@example.com' });
    await openBackup(page);
    const file = { format: 'draftboard-session', version: 1, data: { own_draft_s: '{}' } };
    await page.locator('.backup-dialog input[type="file"]')
        .setInputFiles({ name: 'old.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
    await expect(page.getByText('This is an older file: as an expert, only its settings are taken from it. What you have stays.', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Import settings' })).toBeVisible();
    await expect(page.getByText(/replaces your current/)).toHaveCount(0);
});
