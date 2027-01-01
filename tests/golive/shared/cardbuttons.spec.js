/** The player card's own buttons: Remove player, the undrafted box and the remark's "+". */
import { collection, collectionGroup, put } from '../../shared/emulator.mjs';
import { test, expect, open, loaded } from '../../shared/harness';
import { ownBoard } from '../../support/header';

const ME = 'second@example.com';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const T = (...g) => g.flatMap(x => [`@SPECS:${x}`, `@GUIDE:${x}`]);
const rows = page => page.locator('.scouting-rank-list .scouting-rank-row');
const card = page => page.locator('.right-panel');
const named = async name => Object.values(await collection('players')).filter(p => p.n === name);
const remarks = async () => JSON.stringify((await collectionGroup('remarks')).map(r => r.fields));

async function him(browser) {
    await put('settings/show', { s: await season() });
    const it = await open(browser, { view: 'scouting', email: ME });
    const page = it.page;
    await page.setViewportSize({ width: 1900, height: 1300 });
    await ownBoard(page);
    await expect(rows(page).first().locator('.scouting-rank-num')).not.toHaveText('???', { timeout: 45_000 });
    await page.waitForTimeout(3000);
    const name = (await rows(page).first().locator('.player-name').first().innerText()).split('\n')[0].trim();
    await rows(page).first().locator('.scouting-rank-card').click();
    await expect(card(page)).toContainText(name.split(' ').at(-1));
    return { page, name };
}

/** Only somebody nobody has worked on can be removed: a new player, his ranking cleared again. */
async function untouched(browser) {
    const { page } = await him(browser);
    await page.getByRole('button', { name: '+ Add Players' }).click();
    const modal = page.locator('.modal-content.add-prospects');
    await modal.getByPlaceholder('Player name').first().fill('Golive Remove');
    await modal.getByPlaceholder(/^e\.g\. [A-Z]{1,4}$/).first().fill('QB');
    await modal.getByRole('button', { name: /^Review/ }).click();
    await modal.getByRole('button', { name: /^Add \d+ to board/ }).click();
    await expect(modal).toHaveCount(0, { timeout: 30_000 });
    await page.waitForTimeout(4000);
    await rows(page).filter({ hasText: 'Golive Remove' }).locator('.scouting-rank-card').click();
    await expect(card(page)).toContainText('Remove');
    const clear = card(page).getByRole('button', { name: 'Clear evaluations' });
    if (await clear.count()) {
        await clear.click();
        await card(page).getByRole('button', { name: 'Clear', exact: true }).click();
    }
    await expect(card(page).getByRole('button', { name: 'Remove player' })).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(3000);
    return page;
}

test.describe('C3 remove a player', () => {
    const ask = page => card(page).getByRole('button', { name: 'Remove player' });
    const listed = page => rows(page).filter({ hasText: 'Golive Remove' });
    test('happy: gone, and still gone after a reload', { tag: T('player-card', 'merge') }, async ({ browser }) => {
        const page = await untouched(browser);
        await ask(page).click();
        await card(page).getByRole('button', { name: 'Remove', exact: true }).click();
        await expect(listed(page)).toHaveCount(0, { timeout: 30_000 });
        await page.waitForTimeout(4000);
        await page.reload();
        await loaded(page, ME);
        await expect(rows(page).first().locator('.scouting-rank-num')).not.toHaveText('???', { timeout: 45_000 });
        await expect(listed(page)).toHaveCount(0);
    });
    test('bad: "Keep" leaves the player where they were', { tag: T('player-card') }, async ({ browser }) => {
        const page = await untouched(browser);
        const before = JSON.stringify(await named('Golive Remove'));
        await ask(page).click();
        await card(page).getByRole('button', { name: 'Keep', exact: true }).click();
        await page.waitForTimeout(2000);
        await expect(ask(page)).toBeVisible();
        expect(JSON.stringify(await named('Golive Remove'))).toBe(before);
    });
    test('bad: asked but not answered removes nobody', { tag: T('player-card') }, async ({ browser }) => {
        const page = await untouched(browser);
        await ask(page).click();
        await page.reload();
        await loaded(page, ME);
        await page.waitForTimeout(3000);
        expect((await named('Golive Remove')).length).toBe(1);
    });
});

test.describe('C5 add a remark with "+"', () => {
    const field = async page => {
        const input = card(page).getByPlaceholder(/^Add /).first();
        const line = input.locator('xpath=..');
        return { input, plus: line.getByRole('button', { name: '+' }) };
    };
    test('happy: added and still there after a reload', { tag: T('player-card', 'ranking') }, async ({ browser }) => {
        const { page } = await him(browser);
        const { input, plus } = await field(page);
        await input.fill('Golive plus');
        await plus.click();
        await expect(input).toHaveValue('');
        await page.waitForTimeout(4000);
        expect(await remarks()).toContain('Golive plus');
        await page.reload();
        await loaded(page, ME);
        await expect(card(page)).toContainText('Golive plus', { timeout: 45_000 });
    });
    test('bad: with nothing typed nothing is added', { tag: T('player-card') }, async ({ browser }) => {
        const { page } = await him(browser);
        const before = await remarks();
        const { input, plus } = await field(page);
        await input.fill('   ');
        await plus.click();
        await page.waitForTimeout(3000);
        expect(await remarks()).toBe(before);
    });
    test('bad: two clicks add it once', { tag: T('player-card') }, async ({ browser }) => {
        const { page } = await him(browser);
        const { input, plus } = await field(page);
        await input.fill('Golive twice');
        await plus.dblclick();
        await page.waitForTimeout(4000);
        expect((await remarks()).split('Golive twice')).toHaveLength(2);
    });
});

test.describe('C4 the undrafted box', () => {
    const box = page => page.locator('.scouting-udfa-toggle input:visible').last();
    const slot = (page, n = 0) => page.locator('.roster-grid .rv-slot.filled').nth(n);
    const pencil = page => page.locator('.scouting-edit-btn:visible').last();
    async function rosterCard(browser) {
        await put('settings/show', { s: await season() });
        const { page } = await open(browser, { view: 'roster', email: ME });
        await page.setViewportSize({ width: 1900, height: 1300 });
        await expect(slot(page)).toBeVisible({ timeout: 45_000 });
        await page.waitForTimeout(3000);
        await slot(page).click({ button: 'right' });
        await expect(pencil(page)).toBeVisible({ timeout: 30_000 });
        return page;
    }
    const undrafted = async () => Object.values(await collection('players')).filter(p => p.u === true).length;
    test('happy: ticked, it is kept after a reload', { tag: T('player-card', 'udfa') }, async ({ browser }) => {
        const page = await rosterCard(browser);
        const before = await undrafted();
        await pencil(page).click();
        await box(page).check();
        await expect.poll(undrafted, { timeout: 30_000 }).toBe(before + 1);
        await page.reload();
        await loaded(page, ME);
        await expect(slot(page)).toBeVisible({ timeout: 45_000 });
        await page.waitForTimeout(3000);
        /* The address keeps the card open over the reload: a second right-click would close it. */
        const shown = page.locator('.scouting-fact-badge:visible, .scouting-udfa-toggle input:checked').first();
        if (!await pencil(page).count()) await slot(page).click({ button: 'right' });
        await expect(shown).toBeVisible({ timeout: 45_000 });
    });
    test('bad: without the pencil there is no box to tick', { tag: T('player-card', 'udfa') }, async ({ browser }) => {
        const page = await rosterCard(browser);
        await expect(page.locator('.scouting-udfa-toggle')).toHaveCount(0);
    });
    test('bad: ticked and unticked leaves as many undrafted as before', { tag: T('player-card', 'udfa') }, async ({ browser }) => {
        const page = await rosterCard(browser);
        const before = await undrafted();
        await pencil(page).click();
        await box(page).check();
        await expect.poll(undrafted, { timeout: 30_000 }).toBe(before + 1);
        await box(page).uncheck();
        await expect.poll(undrafted, { timeout: 30_000 }).toBe(before);
    });
});
