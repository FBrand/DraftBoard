/** The later rows on a phone, by finger: F1, F8, S3, S13, T2, C1, C2 and R4 of tests/golive/INVENTORY.md. */
import { collection, collectionGroup, put } from '../../shared/emulator.mjs';
import { test, expect, open, loaded } from '../../shared/harness';

const ME = 'second@example.com';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const modal = page => page.locator('.modal-content.add-prospects');
const items = page => modal(page).locator('.ap-item');
const count = async () => Object.keys(await collection('players')).length;
const shown = page => page.getByText(/s Evaluation/);
const close = page => page.locator('.close-btn:visible').last();

async function expert(browser, view) {
    await put('settings/show', { s: await season() });
    const it = await open(browser, { view, email: ME });
    expect(await it.page.evaluate(() => navigator.maxTouchPoints), 'this must run with a touchscreen').toBeGreaterThan(0);
    await it.page.waitForTimeout(4000);
    return it;
}
const more = async (page, name) => {
    await page.locator('.top-panel').getByRole('button', { name: /^More/ }).tap();
    await page.getByRole('menuitem', { name }).tap();
};
async function adding(browser) {
    const it = await expert(browser, 'scouting');
    await more(it.page, 'New Board');
    await it.page.getByLabel('Board Name').fill('Mine');
    await it.page.getByRole('button', { name: 'Create Board', exact: true }).tap();
    await expect(it.page.locator('.new-board')).toHaveCount(0, { timeout: 30_000 });
    await it.page.waitForTimeout(3000);
    await it.page.getByRole('button', { name: '+ Add Players' }).tap();
    return { ...it, size: await count() };
}
const upload = (page, text) => modal(page).locator('input[type=file]').setInputFiles({ name: 'p.csv', mimeType: 'text/csv', buffer: Buffer.from(text) });
const TWO = 'name,position,school\nAnsel Quimby,QB,Nowhere State\nBerta Zumthor,WR,Elsewhere\n';

test('S13 happy: a file is reviewed and the last button added with a finger', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:phone', '@GUIDE:phone', '@SPECS:add-players', '@GUIDE:add-players', '@SPECS:files', '@GUIDE:files'] }, async ({ browser }) => {
    const it = await adding(browser);
    await upload(it.page, TWO);
    await expect(items(it.page)).toHaveCount(2);
    await modal(it.page).getByRole('button', { name: /^Add \d+ to board/ }).tap();
    await expect.poll(count, { timeout: 30_000 }).toBe(it.size + 2);
});
test('R4 bad: a line left out by finger is not added', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:phone', '@GUIDE:phone', '@SPECS:add-players', '@GUIDE:add-players'] }, async ({ browser }) => {
    const it = await adding(browser);
    await upload(it.page, TWO);
    await items(it.page).first().locator('button', { hasText: '×' }).first().tap();
    await expect(items(it.page)).toHaveCount(1);
    await modal(it.page).getByRole('button', { name: /^Add \d+ to board/ }).tap();
    await expect.poll(count, { timeout: 30_000 }).toBe(it.size + 1);
});
test('T2 bad: the review of nothing typed says why and adds nobody', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:phone', '@GUIDE:phone', '@SPECS:add-players', '@GUIDE:add-players'] }, async ({ browser }) => {
    const it = await adding(browser);
    await modal(it.page).getByRole('button', { name: /^Review/ }).tap();
    await expect(modal(it.page)).toContainText('Add at least one player');
    expect(await count()).toBe(it.size);
});
test('F8 happy: a pasted depth chart is reviewed and imported with a finger', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:files', '@GUIDE:files'] }, async ({ browser }) => {
    const { page } = await expert(browser, 'roster');
    const row = (pos, name) => `<tr><td>${pos}</td><td>1</td><td><a>${name}</a></td></tr>`;
    await more(page, 'Paste Depth Chart Source');
    await page.locator('textarea.roster-paste-textarea').fill(`<table class="table-bordered"><tr><th>Pos</th><th>No</th><th>P</th></tr>${row('QB', 'Quimby, Aldo')}</table>`);
    await page.getByRole('button', { name: 'Process' }).tap();
    await modal(page).getByRole('button', { name: 'Import', exact: true }).tap();
    await expect(page.locator('.roster-body')).toContainText('Aldo Quimby', { timeout: 30_000 });
});
test('F1 happy: the chart is shown to everyone, chosen by finger, and kept', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:chart-versions', '@GUIDE:chart-versions'] }, async ({ browser }) => {
    const { page } = await expert(browser, 'roster');
    const select = page.locator('select:has(option[value="public"])').first();
    await select.selectOption('public');
    await page.waitForTimeout(4000);
    await page.reload();
    await loaded(page, ME);
    await expect(page.locator('select:has(option[value="public"])').first()).toHaveValue('public', { timeout: 30_000 });
});
test('C1 happy: a long press on a Roster player opens the card, and its close button is reached', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:player-card', '@GUIDE:player-card'] }, async ({ browser }) => {
    const { page } = await expert(browser, 'roster');
    const slot = page.locator('.roster-grid .rv-slot.filled').first();
    await expect(slot).toBeVisible({ timeout: 45_000 });
    await slot.tap();
    await expect(shown(page)).toBeVisible({ timeout: 15_000 });
    await close(page).tap();
    await expect(shown(page)).toHaveCount(0);
});
test('C2 happy: a note written on the card by finger is stored', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:player-card', '@GUIDE:player-card'] }, async ({ browser }) => {
    const { page } = await expert(browser, 'roster');
    await page.locator('.roster-grid .rv-slot.filled').first().tap();
    await page.locator('.scouting-edit-btn:visible').last().tap();
    const note = page.getByPlaceholder(/^Add notes/).last();
    await note.fill('Written on a phone');
    await note.press('Enter');
    await expect.poll(async () => JSON.stringify(await collectionGroup('remarks')), { timeout: 30_000 }).toContain('Written on a phone');
});
test('S3 happy: a tap on a name in Scouting opens the card, named in the address', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ browser }) => {
    const { page } = await expert(browser, 'scouting');
    await page.locator('.sg-row').first().tap();
    await expect(shown(page)).toBeVisible({ timeout: 15_000 });
    await expect.poll(() => new URL(page.url()).searchParams.get('player')).toBeTruthy();
});
