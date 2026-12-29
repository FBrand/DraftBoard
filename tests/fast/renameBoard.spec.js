import { test, expect } from '@playwright/test';
import { openWarm } from './helpers';
import { more } from '../support/header';
import { listed, newBoard } from '../support/viewer';

test('a board is renamed from Scouting, and keeps its link', async ({ page }) => {
    await openWarm(page, 'scouting', { full: true });
    const tab = name => listed(page, name);
    // A visitor renames only a board made here.
    await newBoard(page, 'Mine');
    const link = page.url();
    await more(page, 'Rename Board…');
    const dialog = page.locator('.rv-inline-dialog');
    await dialog.getByRole('textbox').fill('Renamed');
    await dialog.getByRole('button', { name: 'Rename', exact: true }).click();
    await expect(tab('Renamed')).toHaveCount(1);
    await page.reload();
    await expect(tab('Renamed')).toHaveCount(1, { timeout: 30_000 });
    await expect(page).toHaveURL(link);
});
