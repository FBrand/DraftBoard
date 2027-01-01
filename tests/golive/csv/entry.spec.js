/** The later rows on the CSV build, where the browser holds everything: F8, S3, S13, C1 and C2 of tests/golive/INVENTORY.md. */
import { test, expect } from '@playwright/test';
import { open, loaded } from '../../csv/helpers';
import { more } from '../../support/header';

const modal = page => page.locator('.modal-content.add-prospects');
const items = page => modal(page).locator('.ap-item');
const shown = page => page.getByText(/s Evaluation/);
const chart = page => page.locator('.roster-body');
const row = (pos, name) => `<tr><td>${pos}</td><td>1</td><td><a>${name}</a></td></tr>`;
const SOURCE = `<table class="table-bordered"><tr><th>Pos</th><th>No</th><th>P</th></tr>${row('QB', 'Quimby, Aldo')}</table>`;

async function roster(page) {
    await open(page, 'roster');
    await expect(page.locator('.rv-slot.filled').first()).toBeVisible({ timeout: 45_000 });
}
const reload = async (page) => { await page.reload(); await loaded(page); await page.waitForTimeout(3000); };
const paste = async (page, text) => {
    await more(page, 'Paste Depth Chart Source');
    await page.locator('textarea.roster-paste-textarea').fill(text);
    await page.getByRole('button', { name: 'Process' }).click();
};

test('F8 happy: a pasted chart is reviewed, imported and kept', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:files', '@GUIDE:files'] }, async ({ page }) => {
    await roster(page);
    await paste(page, SOURCE);
    await modal(page).getByRole('button', { name: 'Import', exact: true }).click();
    await expect(chart(page)).toContainText('Aldo Quimby', { timeout: 30_000 });
    await reload(page);
    await expect(chart(page)).toContainText('Aldo Quimby', { timeout: 30_000 });
});
test('F8 bad: words that are no chart change nothing and say so', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:files', '@GUIDE:files'] }, async ({ page }) => {
    await roster(page);
    const before = await page.locator('.rv-slot-name').allInnerTexts();
    await paste(page, 'just words');
    await expect(page.locator('body')).toContainText('Could not parse');
    expect(await page.locator('.rv-slot-name').allInnerTexts()).toEqual(before);
});
test('C1 happy: a right-click opens the card, and it closes', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:player-card', '@GUIDE:player-card'] }, async ({ page }) => {
    await roster(page);
    await page.locator('.roster-grid .rv-slot.filled').first().click({ button: 'right' });
    await expect(shown(page)).toBeVisible();
    await page.locator('.close-btn:visible').last().click();
    await expect(shown(page)).toHaveCount(0);
});
test('C2 happy: a note written on the card is kept after a reload', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:player-card', '@GUIDE:player-card'] }, async ({ page }) => {
    await roster(page);
    const open_ = () => page.locator('.roster-grid .rv-slot.filled').first().click({ button: 'right' });
    await open_();
    await page.locator('.scouting-edit-btn:visible').last().click();
    const note = page.getByPlaceholder(/^Add notes/).last();
    await note.fill('Kept in this browser');
    await note.press('Enter');
    await page.waitForTimeout(3000);
    await reload(page);
    if (!await shown(page).count()) await open_();
    await expect(page.locator('body')).toContainText('Kept in this browser', { timeout: 15_000 });
});
test('S3 happy: a click on a name opens the card, and it is open after a reload', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ page }) => {
    await open(page, 'scouting');
    await page.locator('.sg-row').first().click();
    await expect(shown(page)).toBeVisible({ timeout: 30_000 });
    await reload(page);
    await expect(shown(page)).toBeVisible({ timeout: 30_000 });
});
test('S13 happy: a file of players is reviewed, added to one\x27s own board and kept', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:add-players', '@GUIDE:add-players', '@SPECS:boards', '@GUIDE:boards', '@SPECS:files', '@GUIDE:files'] }, async ({ page }) => {
    await open(page, 'scouting');
    await more(page, 'New Board');
    await page.getByLabel('Board Name').fill('Mine');
    await page.getByRole('button', { name: 'Create Board', exact: true }).click();
    await expect(page.locator('.new-board')).toHaveCount(0, { timeout: 30_000 });
    await page.getByRole('button', { name: '+ Add Players' }).click();
    await modal(page).locator('input[type=file]').setInputFiles({ name: 'p.csv', mimeType: 'text/csv', buffer: Buffer.from('name,position,school\nAnsel Quimby,QB,Nowhere State\n') });
    await expect(items(page)).toHaveCount(1);
    await modal(page).getByRole('button', { name: /^Add \d+ to board/ }).click();
    await expect(modal(page)).toHaveCount(0);
    await reload(page);
    await expect(page.locator('.scouting-layout')).toContainText('Ansel Quimby', { timeout: 30_000 });
});
