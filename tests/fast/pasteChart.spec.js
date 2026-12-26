import { test } from '@playwright/test';
import { expect, openWarm } from './helpers';
import { inStore } from '../support/kept';

const table = rows => `<table class="table-bordered"><tr><th>Pos</th><th>No</th><th>Player 1</th></tr>${rows}</table>`;
const row = (pos, name, cls = '') => `<tr><td>${pos}</td><td>1</td><td><a class="${cls}">${name}</a></td></tr>`;
const HTML = table(row('QB', 'Quimby, Aldo', 'lc_gold')) + table(row('LB', 'Harrowgate, Brice')) + table(row('PT', 'Nobody, Norbert'));

test('roster: a pasted depth chart is reviewed before anybody is stored', async ({ page }) => {
    await openWarm(page, 'roster');
    await page.waitForSelector('.roster-grid', { timeout: 45_000 });
    const made = () => inStore(page, () => Object.values(JSON.parse(localStorage.getItem('db_players')))
        .filter(p => ['Aldo Quimby', 'Brice Harrowgate'].includes(p.n)).length);

    await page.locator('.top-actions button').last().click();
    await page.locator('[role="menuitem"], .app-menu-item').filter({ hasText: /Paste Depth Chart/ }).first().click();
    await page.locator('textarea').fill(HTML);
    await page.getByRole('button', { name: 'Process' }).click();

    const dialog = page.locator('.modal-content.add-prospects');
    await expect(dialog.locator('.ap-item')).toHaveCount(3);
    expect(await made(), 'stored before anybody confirmed').toBe(0);
    await dialog.getByRole('button', { name: 'Import', exact: true }).click();

    await expect.poll(made).toBe(2);
    await expect(page.locator('.rv-slot-name', { hasText: 'Aldo Quimby' })).toHaveCount(1);
});
