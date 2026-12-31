import { readFileSync } from 'node:fs';
import { test } from '@playwright/test';
import { expect, openWarm } from './helpers';
import { draftAlone } from '../support/ownDraft';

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

test('draft: a saved file with signings in it loads back at the right pick', async ({ page }) => {
    await openWarm(page, 'draft');
    await draftAlone(page);
    await expect(headlineOf(page)).toContainText('DRAFT COMPLETE', { timeout: 30_000 });
    const download = page.waitForEvent('download');
    await more(page, /Export Picks/);
    const file = readFileSync(await (await download).path(), 'utf8');
    expect(file, 'a signing has no pick number').toMatch(/^(?:[^,]*,){4}UDFA,/m);
    // The last picks left out of it, so that there is a next one to come back to.
    const shorter = file.split('\n').filter(l => !(Number(l.split(',')[4]) > 250)).join('\n');
    const next = 251;

    await more(page, /Reset Draft/);
    await page.getByLabel('Back up first').uncheck();
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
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

test('draft: two players on one pick number are not loaded until one is left out', async ({ page }) => {
    await openWarm(page, 'draft');
    await draftAlone(page);
    await expect(headlineOf(page)).toContainText('DRAFT COMPLETE', { timeout: 30_000 });
    await load(page, ['name,position,overall,team', 'Zeb Onenumber,QB,1,LV', 'Yan Othernumber,WR,1,NYJ'].join('\n'));
    const review = page.locator('.modal-content.add-prospects');
    const button = review.getByRole('button', { name: 'Import', exact: true });
    await expect(review.locator('.ap-status')).toHaveText(['pick 1 more than once', 'pick 1 more than once']);
    await expect(button).toBeDisabled();
    // Renaming a line keeps its number.
    await review.getByLabel('Player Name').first().fill('Zed Onenumber');
    await expect(button).toBeDisabled();
    await review.getByRole('button', { name: 'Leave this line out' }).first().click();
    await expect(button).toBeEnabled();
    await button.click();
    await expect(review).toHaveCount(0);
    await expect(headlineOf(page)).toContainText('#2');
});
