import { readFileSync } from 'node:fs';
import { test } from '@playwright/test';
import { expect, openWarm } from './helpers';

/** Load Picks replaces the draft with what a file says. */
const more = async (page, item) => {
    await page.locator('button').filter({ hasText: /^More/ }).first().click();
    await page.locator('[role="menuitem"], .app-menu-item').filter({ hasText: item }).first().click();
};
const load = async (page, text) => {
    const chooser = page.waitForEvent('filechooser');
    await more(page, /Load Picks/);
    await (await chooser).setFiles({ name: 'picks.csv', mimeType: 'text/csv', buffer: Buffer.from(text) });
};
const headlineOf = page => page.locator('.pick-info:visible').first();

test('draft: Load Picks names everybody it leaves out, and changes none of them', async ({ page }) => {
    await openWarm(page, 'draft');
    await expect(headlineOf(page)).toContainText('DRAFT COMPLETE', { timeout: 30_000 });
    const veterans = () => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('db_players')))
        .filter(p => ['Trey Smith', 'Rashee Rice'].includes(p.n)));
    const before = await veterans();
    expect(before.map(p => p.y).sort(), 'the seed has them in earlier drafts').toEqual([2021, 2023]);

    await load(page, [
        'overall,player,position,team',
        '1,Trey Smith,IOL,KC', '2,Fernando Mendoza,QB,LV', '3,Rashee Rice,WR,KC',
    ].join('\n'));

    const said = page.getByText(/Left out, already in the league/);
    await expect(said).toContainText('Trey Smith (2021)');
    await expect(said).toContainText('Rashee Rice (2023)');
    await expect(said).not.toContainText('Mendoza');
    await expect(headlineOf(page)).toContainText('#3');
    expect(await veterans()).toEqual(before);
});

test('draft: a saved file with signings in it loads back at the right pick', async ({ page }) => {
    await openWarm(page, 'draft');
    await expect(headlineOf(page)).toContainText('DRAFT COMPLETE', { timeout: 30_000 });
    const download = page.waitForEvent('download');
    await more(page, /Save Picks/);
    const file = readFileSync(await (await download).path(), 'utf8');
    expect(file, 'a signing has no pick number').toMatch(/^(?:[^,]*,){4}UDFA,/m);
    // The small class leaves the last few picks out.
    const next = Math.max(...[...file.matchAll(/^(?:[^,]*,){4}(\d+),/gm)].map(m => Number(m[1]))) + 1;

    await more(page, /Reset Draft/);
    await page.getByRole('button', { name: 'Reset draft', exact: true }).click();
    await expect(headlineOf(page)).toContainText('#1');
    await load(page, file);
    await expect(headlineOf(page)).toContainText(`#${next}`);
});
