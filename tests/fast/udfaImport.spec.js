import { test } from '@playwright/test';
import { expect, openWarm, gotoTab } from './helpers';
import { draftAlone, ownPicks } from '../support/ownDraft';
import { inStore } from '../support/kept';

test('udfa: a file is reviewed, then everybody in it is signed', async ({ page }) => {
    await openWarm(page, 'draft');
    await draftAlone(page);
    await gotoTab(page, 'udfa');
    const players = () => inStore(page, () => Object.values(JSON.parse(localStorage.getItem('db_players')))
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

    // Numbered past the last pick of the draft, which is what makes a signing undrafted.
    await expect.poll(async () => (await ownPicks(page)).filter(p => p.pickNumber > 257).map(p => p.name))
        .toEqual(expect.arrayContaining(['Aldo Quimby', 'Brice Harrowgate']));
    expect(await players()).toHaveLength(2);
});
