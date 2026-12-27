import { readFileSync } from 'node:fs';
import { test } from '@playwright/test';
import { expect, openWarm } from './helpers';
import { draftAlone, ownPicks } from '../support/ownDraft';
import { inStore } from '../support/kept';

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
/** Every row of the file is shown first; nothing happens until it is confirmed. */
const confirm = page => page.locator('.modal-content.add-prospects').getByRole('button', { name: 'Import', exact: true }).click();

test('draft: Load Picks names everybody it leaves out, and changes none of them', async ({ page }) => {
    await openWarm(page, 'draft');
    await draftAlone(page);
    await expect(headlineOf(page)).toContainText('DRAFT COMPLETE', { timeout: 30_000 });
    const veterans = () => inStore(page, () => Object.entries(JSON.parse(localStorage.getItem('db_players')))
        .filter(([, p]) => ['Trey Smith', 'Rashee Rice', 'Fernando Mendoza'].includes(p.n))
        .sort((a, b) => a[1].n.localeCompare(b[1].n)));
    const before = await veterans();
    const [mendoza, rice, smith] = before.map(([id]) => id);
    expect(before.map(([, p]) => p.y), 'the seed has two of them in earlier drafts').toEqual([2026, 2023, 2021]);

    await load(page, [
        'id,name,overall,team',
        `${smith},Trey Smith,1,KC`, `${mendoza},Fernando Mendoza,2,LV`, `${rice},Rashee Rice,3,KC`,
    ].join('\n'));
    await confirm(page);

    const said = page.getByText(/Left out, already in the league/);
    await expect(said).toContainText('Trey Smith (2021)');
    await expect(said).toContainText('Rashee Rice (2023)');
    await expect(said).not.toContainText('Mendoza');
    await expect(headlineOf(page)).toContainText('#3');
    // The file is this person's own draft: it moves Mendoza's pick there and changes no player.
    expect((await ownPicks(page)).find(p => p.playerId === mendoza)?.pickNumber).toBe(2);
    expect(await veterans()).toEqual(before);
});

test('draft: a saved file with signings in it loads back at the right pick', async ({ page }) => {
    await openWarm(page, 'draft');
    await draftAlone(page);
    await expect(headlineOf(page)).toContainText('DRAFT COMPLETE', { timeout: 30_000 });
    const download = page.waitForEvent('download');
    await more(page, /Save Picks/);
    const file = readFileSync(await (await download).path(), 'utf8');
    expect(file, 'a signing has no pick number').toMatch(/^(?:[^,]*,){4}UDFA,/m);
    // The last picks left out of it, so that there is a next one to come back to.
    const shorter = file.split('\n').filter(l => !(Number(l.split(',')[4]) > 250)).join('\n');
    const next = 251;

    await more(page, /Reset Draft/);
    await page.getByRole('button', { name: 'Reset draft', exact: true }).click();
    await expect(headlineOf(page)).toContainText('#1');
    await load(page, shorter);
    await confirm(page);
    await expect(headlineOf(page)).toContainText(`#${next}`);
});

test('draft: Load Picks asks for nothing it does not keep', async ({ page }) => {
    await openWarm(page, 'draft');
    await draftAlone(page);
    await expect(headlineOf(page)).toContainText('DRAFT COMPLETE', { timeout: 30_000 });
    // His record says QB, the file something else.
    await load(page, ['name,position,school,overall,team', 'Fernando Mendoza,WR,Indiana,1,LV'].join('\n'));
    const review = page.locator('.modal-content.add-prospects');
    await review.locator('.review-candidate .up-match', { hasText: 'Fernando Mendoza' }).click();
    await expect(review.getByLabel('Position', { exact: true })).toHaveValue('QB');
    await expect(review.getByLabel('Position on this board')).toHaveCount(0);
});
