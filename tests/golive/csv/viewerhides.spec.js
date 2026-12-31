/**
 * A visitor's own change to a record must not hide what a newer file changes in it (rows S8, S9).
 * The visitor changes something first, then the files change another field of the same record.
 */
import { test, expect } from '@playwright/test';
import { example, serve, open, loaded } from '../../csv/helpers';
import { more } from '../../support/header';

const rows = page => page.locator('.scouting-rank-list .scouting-rank-row');
const card = page => page.locator('.right-panel:visible').last();
const openHim = async (page, name) => {
    await page.waitForTimeout(1000);
    if (!await card(page).filter({ hasText: name.split(' ').at(-1) }).count()) {
        await rows(page).filter({ hasText: name }).first().locator('.scouting-rank-card').click();
    }
    await expect(card(page)).toContainText(name.split(' ').at(-1));
};
/** A newer folder: Fernando Mendoza renamed and on another team, in every file. */
async function newer(page, { name = 'Fernando Mendoza', team = 'LV' }) {
    const files = Object.fromEntries(Object.entries(example()).map(([path, text]) => [path,
        text.split('\n').map(line => (line.includes('Fernando Mendoza')
            ? line.replace('Fernando Mendoza', name).replace(/\bLV\b/, team) : line)).join('\n')]));
    await page.unroute('**/data/**');
    await serve(page, files);
    await page.reload();
    await loaded(page);
}
async function start(page) {
    await page.setViewportSize({ width: 1800, height: 1400 });
    await serve(page, example());
    await open(page, 'scouting');
    await expect(rows(page).first()).toBeVisible({ timeout: 45_000 });
    await page.waitForTimeout(2000);
}
async function correct(page) {
    await openHim(page, 'Fernando Mendoza');
    await card(page).getByRole('button', { name: 'Edit name, position and school' }).click();
    await card(page).getByLabel('School', { exact: true }).fill('Viewer State');
    await card(page).getByRole('button', { name: 'Save', exact: true }).click();
    await expect(card(page)).toContainText('Viewer State');
    await page.waitForTimeout(2000);
}

for (const own of [true, false]) {
    test(own ? 'S8 bad: a corrected player takes the new name a newer file gives him'
        : 'S8 happy: with no change of their own, the same is shown to them (a 1)', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:csv', '@GUIDE:csv', '@SPECS:player-card', '@GUIDE:player-card'] }, async ({ page }) => {
        await start(page);
        if (own) await correct(page);
        await newer(page, { name: 'Renamed Byfiles' });
        await openHim(page, 'Byfiles');
        await expect(card(page)).toContainText(own ? 'Viewer State' : /./);
    });
}
for (const own of [true, false]) {
    test(own ? 'S8 bad: a corrected player takes the new team a newer file gives him'
        : 'S8 happy: with no change of their own, the same is shown to them (a 2)', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:csv', '@GUIDE:csv', '@SPECS:player-card', '@GUIDE:player-card'] }, async ({ page }) => {
        await start(page);
        if (own) await correct(page);
        await newer(page, { team: 'KC' });
        await openHim(page, 'Fernando Mendoza');
        await expect.soft(card(page)).toContainText('KC');
        await expect(card(page)).toContainText(own ? 'Viewer State' : /./);
    });
}
for (const own of [true, false]) {
    test(own ? 'S9 bad: a player given a matrix score takes the new name a newer file gives him'
        : 'S9 happy: with no change of their own, the same is shown to them (a 3)', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:csv', '@GUIDE:csv', '@SPECS:player-card', '@GUIDE:player-card'] }, async ({ page }) => {
        await start(page);
        if (own) {
            await more(page, 'Copy this board');
            await page.getByLabel('Board Name').fill('Mine');
            await page.getByRole('button', { name: 'Create Board', exact: true }).click();
            await expect(page.locator('.new-board')).toHaveCount(0, { timeout: 30_000 });
            await page.waitForTimeout(2000);
            await openHim(page, 'Fernando Mendoza');
            const score = card(page).getByLabel('Athletic Matrix (Total)', { exact: true });
            await score.fill('77');
            await score.blur();
            await page.waitForTimeout(3000);
        }
        await newer(page, { name: 'Renamed Byfiles' });
        await openHim(page, 'Byfiles');
        if (own) await expect(card(page).getByLabel('Athletic Matrix (Total)', { exact: true })).toHaveValue('77');
    });
}
