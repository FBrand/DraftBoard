import { test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { expect, openCold, gotoTab } from './helpers';

/** A file exported by the app on master: a tag, a board, a roster move and two picks. */
test('a file of the old app brings its work to this one', async ({ page }) => {
    await openCold(page, 'roster');
    await expect(page.locator('.rv-slot.filled').first()).toBeVisible({ timeout: 30_000 });

    const chooser = page.waitForEvent('filechooser');
    await page.locator('.view-tabbar-actions .app-menu-trigger').click();
    await page.getByRole('menuitem', { name: 'Import Full Session…' }).click();
    await (await chooser).setFiles({ name: 'master.json', mimeType: 'application/json', buffer: readFileSync('tests/fixtures/sessions/master.json') });
    await page.evaluate(() => { window.__same = true; });
    // It may ask first who is meant by a name the file gives no id.
    await page.getByRole('button', { name: /Replace everything|^Import/ }).first().click();
    await page.waitForFunction(() => !window.__same, null, { timeout: 60_000 });

    await gotoTab(page, 'roster');
    await expect(page.locator('.roster-ir'), 'their chart').toContainText('Tyquan Thornton', { timeout: 30_000 });
    await gotoTab(page, 'draft');
    await expect(page.locator('.pick-section'), 'their draft').toContainText('#3', { timeout: 30_000 });
    await gotoTab(page, 'scouting');
    await expect(page.locator('.sg-row', { hasText: 'Fernando Mendoza' }).getByTitle('Avoid')).toHaveCount(1, { timeout: 30_000 });
    // With four boards the personal ones are in a menu.
    await page.locator('.top-panel').getByRole('button', { name: /^Experts ▾$/ }).click();
    await expect(page.getByRole('menuitem', { name: 'Mine', exact: true })).toBeVisible();
});
