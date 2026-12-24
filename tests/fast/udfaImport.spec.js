import { test } from '@playwright/test';
import { expect, openWarm } from './helpers';

test('udfa: a file is reviewed, then everybody in it is signed and stored as undrafted', async ({ page }) => {
    await openWarm(page, 'udfa');
    const players = () => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('db_players')))
        .filter(p => ['Aldo Quimby', 'Brice Harrowgate'].includes(p.n)));

    await page.locator('button').filter({ hasText: /^More/ }).first().click();
    const chooser = page.waitForEvent('filechooser');
    await page.locator('[role="menuitem"], .app-menu-item').filter({ hasText: /Import Signed UDFAs/ }).first().click();
    await (await chooser).setFiles({
        name: 'udfa.csv', mimeType: 'text/csv',
        buffer: Buffer.from('name,position,school,team\nAldo Quimby,WR,Iowa,KC\nBrice Harrowgate,QB,Utah,\n'),
    });
    const dialog = page.locator('.modal-content.add-prospects');
    await expect(dialog).toContainText('2 players in this file');
    expect(await players(), 'nobody exists before the file is confirmed').toEqual([]);
    await dialog.getByRole('button', { name: 'Import', exact: true }).click();

    // y draft year, u undrafted, k pick number.
    await expect.poll(async () => (await players()).map(p => [p.n, p.y, p.u, p.k ?? null]).sort())
        .toEqual([['Aldo Quimby', 2026, true, null], ['Brice Harrowgate', 2026, true, null]]);
});
