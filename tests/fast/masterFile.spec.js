import { test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { expect, openCold, gotoTab } from './helpers';
import { answerReview, review } from '../support/review';
import { pickPersonal } from '../support/header';

/** A file exported by the app on master: a tag, a board, a roster move and two picks. It names players the app cannot match for certain. */
const choose = async (page, onOpen = () => {}) => {
    await openCold(page, 'roster');
    await expect(page.locator('.rv-slot.filled').first()).toBeVisible({ timeout: 30_000 });
    await onOpen();
    const chooser = page.waitForEvent('filechooser');
    await page.locator('.view-tabbar-actions .app-menu-trigger').click();
    await page.getByRole('menuitem', { name: 'Import Full Session…' }).click();
    await (await chooser).setFiles({ name: 'master.json', mimeType: 'application/json', buffer: readFileSync('tests/fixtures/sessions/master.json') });
};

const kept = page => page.evaluate(async () => {
    const request = r => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    const db = await request(indexedDB.open((await indexedDB.databases()).find(d => d.name.startsWith('draftboard_')).name));
    const records = await request(db.transaction('records').objectStore('records').getAll());
    return JSON.stringify([records, { ...localStorage }]);
});

test('a file of the old app asks about every uncertain player, and writes nothing if cancelled', async ({ page }) => {
    let before;
    await choose(page, async () => { before = await kept(page); });
    const modal = await review(page);
    await expect(modal.locator('.ap-hint')).toContainText('Importing replaces your current draft, roster');
    // Nothing is chosen for anybody who has a candidate.
    const open = modal.locator('.ap-item').filter({ has: page.locator('[role="option"]').nth(1) });
    await expect(open.first()).toBeVisible();
    expect(await open.locator('[role="option"][aria-selected="true"]').count()).toBe(0);
    await expect(modal.getByRole('button', { name: 'Import', exact: true })).toBeDisabled();
    await modal.getByRole('button', { name: 'Cancel' }).click();
    await expect(modal).toHaveCount(0);
    expect(await kept(page)).toBe(before);
});

test('a file of the old app brings its work to this one', async ({ page }) => {
    await choose(page);
    await page.evaluate(() => { window.__same = true; });
    await answerReview(page);
    // Their corrections to players are theirs to tick.
    await expect(page.getByRole('checkbox', { name: /player corrections from the old app/ })).not.toBeChecked();
    await expect(page.getByRole('listitem').filter({ hasText: 'Niles King: position DE to LB' })).toBeVisible();
    await page.getByRole('button', { name: 'Replace everything' }).click();
    await page.waitForFunction(() => !window.__same, null, { timeout: 60_000 });

    // Said where their tag went: not on the board they will look at first.
    await expect(page.getByText('Your changes to Consensus are in a copy: Consensus (mine).')).toBeVisible({ timeout: 30_000 });

    await gotoTab(page, 'roster');
    await expect(page.locator('.roster-ir'), 'their chart').toContainText('Tyquan Thornton', { timeout: 30_000 });

    await gotoTab(page, 'draft');
    await expect(page.locator('.pick-section'), 'their draft').toContainText('#3', { timeout: 30_000 });
    await gotoTab(page, 'scouting');
    // What they changed on the show's board is their copy of it, beside their own board.
    await pickPersonal(page, 'Consensus (mine)');
    await expect(page.locator('.sg-row', { hasText: 'Fernando Mendoza' }).getByTitle('Avoid')).toHaveCount(1, { timeout: 30_000 });
    await pickPersonal(page, 'Mine');
});
