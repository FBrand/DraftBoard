/**
 * Scouting: finding players, adding them, folding a duplicate, and undo across a board switch.
 * Rows S2, S10, S12 and S14 of tests/golive/INVENTORY.md.
 */
import { collection, put } from '../../shared/emulator.mjs';
import { test, expect, open, loaded } from '../../shared/harness';
import { more, pickBoard } from '../../support/header';
import { dragTo } from '../../fast/helpers';

const ME = 'second@example.com';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const rows = page => page.locator('.scouting-rank-list .scouting-rank-row');
const names = async (page, n = 6) => (await rows(page).locator('.player-name').allInnerTexts()).slice(0, n).map(t => t.trim());
const card = page => page.locator('.right-panel:visible').last();
const search = page => page.getByLabel('Search players by name or position');
const called = async name => Object.values(await collection('players')).filter(p => p.n === name);
const modal = page => page.locator('.modal-content.add-prospects');

/** A board of one's own, copied from the consensus. */
async function own(browser) {
    await put('settings/show', { s: await season() });
    const it = await open(browser, { view: 'scouting', email: ME });
    await it.page.setViewportSize({ width: 1800, height: 1400 });
    await more(it.page, 'New Board');
    await it.page.getByLabel('Board Name').fill('Mine');
    await it.page.getByLabel('Start From').selectOption('b_consensus_s_2026');
    await it.page.getByRole('button', { name: 'Create Board', exact: true }).click();
    await expect(it.page.locator('.new-board')).toHaveCount(0, { timeout: 30_000 });
    await expect(rows(it.page).first()).toBeVisible({ timeout: 45_000 });
    await it.page.waitForTimeout(3000);
    const id = Object.entries(await collection('boards')).find(([, b]) => b.l === 'Mine')[0];
    return { ...it, id };
}
/** A draft that has not begun: nobody on any record as picked. */
async function undrafted() {
    for (const [id, p] of Object.entries(await collection('players')).filter(([, p]) => p.y === 2026)) {
        await put(`players/${id}`, Object.fromEntries(Object.entries(p).filter(([k]) => !['k', 't', 'u', 'd'].includes(k))));
    }
}
async function again(page) {
    await page.reload();
    await loaded(page, ME);
    await expect(rows(page).first()).toBeVisible({ timeout: 45_000 });
}

test.describe('S2 search and filter', () => {
    test('happy: the search narrows the ranking to the name, and clearing brings all back', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ browser }) => {
        const { page } = await own(browser);
        const all = await rows(page).count();
        const [first] = await names(page, 1);
        await search(page).fill(first.toUpperCase());
        await expect(rows(page)).toHaveCount(1);
        await search(page).fill('');
        await expect(rows(page)).toHaveCount(all);
    });
    test('bad: a search nobody matches says so', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ browser }) => {
        const { page } = await own(browser);
        await search(page).fill('zzzzqq');
        await expect(page.locator('.left-panel')).toContainText('No players matching');
    });
    test('bad: dragging while searching keeps everybody the search hides where they were', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ browser }) => {
        const { page } = await own(browser);
        const before = await names(page, 40);
        await search(page).fill('QB');
        const shown = await names(page, 3);
        expect(shown.length).toBe(3);
        await dragTo(page, rows(page).nth(2), rows(page).nth(0));
        await page.waitForTimeout(3000);
        await search(page).fill('');
        const after = await names(page, 40);
        const others = list => list.filter(n => n !== shown[2]);
        expect(after.indexOf(shown[2])).toBe(before.indexOf(shown[0]));
        expect(others(after).slice(0, 39)).toEqual(others(before).slice(0, 39));
    });
});

test.describe('S12 add a player', () => {
    async function enter(page, name) {
        await page.getByRole('button', { name: '+ Add Players' }).click();
        await modal(page).getByPlaceholder('Player name').first().fill(name);
        await modal(page).getByPlaceholder('e.g. EDGE').first().fill('QB');
        await modal(page).getByPlaceholder('e.g. Georgia').first().fill('Nowhere State');
        await modal(page).getByRole('button', { name: /^Review/ }).click();
    }
    const add = page => modal(page).getByRole('button', { name: /^Add \d+ to board/ });

    test('happy: a new player is added once and is still there after a reload', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:add-players', '@GUIDE:add-players'] }, async ({ browser }) => {
        const { page } = await own(browser);
        await enter(page, 'Ansel Quimby');
        await add(page).click();
        await expect(modal(page)).toHaveCount(0, { timeout: 30_000 });
        await expect.poll(async () => (await called('Ansel Quimby')).length, { timeout: 30_000 }).toBe(1);
        await again(page);
        await search(page).fill('Quimby');
        await expect(rows(page)).toHaveCount(1);
    });
    test('bad: Cancel after the review writes nothing', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:add-players', '@GUIDE:add-players'] }, async ({ browser }) => {
        const { page } = await own(browser);
        const size = Object.keys(await collection('players')).length;
        await enter(page, 'Ansel Quimby');
        await modal(page).locator('.close-button').click();
        await page.waitForTimeout(4000);
        expect(Object.keys(await collection('players')).length).toBe(size);
    });
    test('bad: two clicks on Add make one player', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:add-players', '@GUIDE:add-players'] }, async ({ browser }) => {
        const { page } = await own(browser);
        await enter(page, 'Ansel Quimby');
        await add(page).dblclick();
        await page.waitForTimeout(6000);
        expect((await called('Ansel Quimby')).length).toBe(1);
    });
    test('bad: a name with blanks and markup around it is stored trimmed and shown as written', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:add-players', '@GUIDE:add-players'] }, async ({ browser }) => {
        const { page } = await own(browser);
        await enter(page, '   Ansel <b>Quimby</b>   ');
        await add(page).click();
        await expect.poll(async () => (await called('Ansel <b>Quimby</b>')).length, { timeout: 30_000 }).toBe(1);
        await search(page).fill('Quimby');
        await expect(rows(page)).toContainText('Ansel <b>Quimby</b>');
    });
});

test.describe('S10 fold a duplicate', () => {
    async function merging(it) {
        const [keep, other] = await names(it.page, 2);
        await rows(it.page).first().locator('.scouting-rank-card').click();
        await card(it.page).getByRole('button', { name: 'Edit name, position and school' }).click();
        await card(it.page).getByLabel('Fold a duplicate into this player').fill(other);
        return { keep, other };
    }
    const offer = (page, name) => card(page).locator('.scouting-base-edit .ap-link', { hasText: name });

    /* docs/PLAN-SAME-PICK: two records that each hold a pick are not folded; the name is off, with the reason. */
    test('bad: two drafted records are not offered for folding, and both stay', { tag: ['@SPECS:merge', '@GUIDE:merge'] }, async ({ browser }) => {
        const it = await own(browser);
        const { keep, other } = await merging(it);
        await expect(offer(it.page, other).first()).toBeDisabled();
        await expect(card(it.page).locator('.scouting-base-edit')).toContainText(/pick/i);
        await again(it.page);
        for (const name of [keep, other]) {
            await search(it.page).fill(name);
            await expect(rows(it.page)).toHaveCount(1);
        }
    });
    for (const drafted of [false]) {
        test(`happy: after confirming, two undrafted records become one`, { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:merge', '@GUIDE:merge'] }, async ({ browser }) => {
            await undrafted();
            const it = await own(browser);
            const said = [];
            it.page.on('console', m => { if (m.type() === 'error') said.push(m.text().slice(0, 200)); });
            it.page.on('pageerror', e => said.push(String(e).slice(0, 200)));
            const { keep, other } = await merging(it);
            await offer(it.page, other).first().click();
            await it.page.getByRole('button', { name: 'Merge', exact: true }).click();
            await it.page.waitForTimeout(8000);
            console.log('PROBE', drafted, JSON.stringify(said.slice(0, 4)));
            await again(it.page);
            await search(it.page).fill(other);
            await expect(rows(it.page)).toHaveCount(0);
            await search(it.page).fill(keep);
            await expect(rows(it.page)).toHaveCount(1);
        });
    }
    test('bad: Cancel keeps both', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:merge', '@GUIDE:merge'] }, async ({ browser }) => {
        /* Two drafted records are refused by the database anyway, so Cancel is tried on two that are not. */
        await undrafted();
        const it = await own(browser);
        const { other } = await merging(it);
        const was = JSON.stringify(await collection('players'));
        await offer(it.page, other).first().click();
        const asked = it.page.locator('.rv-inline-dialog', { hasText: 'Fold ' });
        await asked.getByRole('button', { name: 'Cancel', exact: true }).click();
        await expect(asked).toHaveCount(0);
        await it.page.waitForTimeout(4000);
        expect(JSON.stringify(await collection('players'))).toBe(was);
    });
    test('bad: the player is not offered as a duplicate of themselves', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:merge', '@GUIDE:merge'] }, async ({ browser }) => {
        const it = await own(browser);
        const { keep } = await merging(it);
        await card(it.page).getByLabel('Fold a duplicate into this player').fill(keep);
        await it.page.waitForTimeout(2000);
        await expect(offer(it.page, keep)).toHaveCount(0);
    });
});

test('S14 bad: Undo after a look at another board takes nothing back there, and mine is still right', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:ranking', '@GUIDE:ranking', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
    const it = await own(browser);
    const before = await names(it.page);
    const theirs = JSON.stringify(await collection('boards/b_consensus_s_2026/entries'));
    await dragTo(it.page, rows(it.page).nth(2), rows(it.page).nth(0));
    await expect.poll(() => names(it.page)).not.toEqual(before);
    const moved = await names(it.page);
    await it.page.waitForTimeout(3000);
    await pickBoard(it.page, 'Consensus');
    await it.page.waitForTimeout(3000);
    const undo = it.page.getByRole('button', { name: 'Undo', exact: true });
    if (await undo.isEnabled()) await undo.click();
    await it.page.getByRole('button', { name: /^Experts/ }).click();
    await it.page.getByRole('menuitem', { name: 'Mine' }).or(it.page.getByRole('button', { name: 'Mine', exact: true })).first().click();
    await expect.poll(() => names(it.page)).toEqual(moved);
    expect(JSON.stringify(await collection('boards/b_consensus_s_2026/entries'))).toBe(theirs);
});
