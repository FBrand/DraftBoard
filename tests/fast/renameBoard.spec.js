import { test, expect } from '@playwright/test';
import { openWarm } from './helpers';
import { boardOption, pickBoard, more } from '../support/header';

test('a board is renamed from Scouting, and keeps its link', async ({ page }) => {
    await openWarm(page, 'scouting', { full: true });
    const tab = name => boardOption(page, name);
    await pickBoard(page, 'Dan');
    await more(page, 'Rename Board…');
    const dialog = page.locator('.rv-inline-dialog');
    await dialog.getByRole('textbox').fill('Daniel');
    await dialog.getByRole('button', { name: 'Rename', exact: true }).click();
    await expect(tab('Daniel')).toHaveCount(1);
    await page.reload();
    await expect(tab('Daniel')).toHaveCount(1, { timeout: 30_000 });
    await expect(page).toHaveURL(/board=dan\b/);
});
