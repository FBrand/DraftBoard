/**
 * Choosing a board, a player and their card's evaluations, and the address that names them:
 * rows S1, S3 and A1 of tests/golive/INVENTORY.md (SPEC §6 visibility, §9 linkable).
 */
import { collection, doc, patch, put } from '../../shared/emulator.mjs';
import { test, expect, open, loaded } from '../../shared/harness';
import { pickBoard, showing, board } from '../../support/header';

const ME = 'second@example.com';
const DAN = 'b_2026_dan';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const rows = page => page.locator('.scouting-rank-list .scouting-rank-row');
const names = async (page, n = 4) => (await rows(page).locator('.player-name').allInnerTexts()).slice(0, n).map(t => t.trim());
const card = page => page.locator('.right-panel:visible').last();
const param = (page, key) => new URL(page.url()).searchParams.get(key);
const next = page => card(page).getByRole('button', { name: '›' }).or(card(page).locator('button', { hasText: '›' })).first();
const prev = page => card(page).locator('button', { hasText: '‹' }).first();

async function visit(browser, address = '', email = null) {
    await put('settings/show', { s: await season() });
    const it = await open(browser, { view: 'scouting', email });
    await it.page.setViewportSize({ width: 1800, height: 1400 });
    if (address) {
        await it.page.goto(`/?view=scouting&${address}`);
        await loaded(it.page, email);
    }
    await expect(rows(it.page).first()).toBeVisible({ timeout: 45_000 });
    await it.page.waitForTimeout(3000);
    return it;
}
const open1 = page => rows(page).first().locator('.scouting-rank-card').click();
/** The matrix link stands beside matrix scores: give the first ranked player one. */
async function scored() {
    const [id, p] = Object.entries(await collection('players')).find(([, x]) => x.n === 'Fernando Mendoza');
    await put(`players/${id}`, { ...p, m: 80 });
}

test.describe('S1 switch board', () => {
    test('happy: the chosen board is shown, named in the address and kept after a reload', { tag: ['@SPECS:navigation', '@GUIDE:navigation', '@SPECS:ranking', '@GUIDE:ranking', '@SPECS:boards', '@GUIDE:boards'] }, async ({ browser }) => {
        const { page } = await visit(browser);
        await pickBoard(page, 'Dan');
        await showing(page, 'Dan');
        expect(param(page, 'board')).toBe(DAN);
        await page.waitForTimeout(2000);
        const list = await names(page);
        await page.reload();
        await loaded(page);
        await showing(page, 'Dan');
        await expect.poll(() => names(page)).toEqual(list);
    });
    test('bad: another\'s private board is not offered, and its address does not show it', { tag: ['@SPECS:navigation', '@GUIDE:navigation', '@SPECS:ranking', '@GUIDE:ranking', '@SPECS:boards', '@GUIDE:boards'] }, async ({ browser }) => {
        await patch(`boards/${DAN}`, { v: 'private' });
        const { page } = await visit(browser, `board=${DAN}`);
        await expect(board(page)).not.toContainText('Dan');
        await expect(rows(page).first()).toBeVisible();
    });
    test('bad: an address naming no board still shows one', { tag: ['@SPECS:navigation', '@GUIDE:navigation', '@SPECS:ranking', '@GUIDE:ranking', '@SPECS:boards', '@GUIDE:boards'] }, async ({ browser }) => {
        const { page } = await visit(browser, 'board=no_such_board');
        await showing(page, 'Consensus');
    });
});

test.describe('S3 the player\'s card', () => {
    test('happy: a click opens it, named in the address, and it is open again after a reload', { tag: ['@SPECS:navigation', '@GUIDE:navigation', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ browser }) => {
        const { page } = await visit(browser);
        const [first] = await names(page, 1);
        await open1(page);
        await expect(card(page)).toContainText(first);
        expect(param(page, 'player')).toBeTruthy();
        await page.reload();
        await loaded(page);
        await expect(card(page)).toContainText(first, { timeout: 45_000 });
    });
    test('happy: the arrows page through the boards\' evaluations and come round', { tag: ['@SPECS:navigation', '@GUIDE:navigation', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ browser }) => {
        const { page } = await visit(browser);
        await open1(page);
        const title = () => card(page).getByText(/Evaluation/i).first().innerText();
        const start = await title();
        await next(page).click();
        await expect.poll(title).not.toBe(start);
        await prev(page).click();
        await expect.poll(title).toBe(start);
        for (let i = 0; i < 3; i += 1) await next(page).click();
        await expect.poll(title).toBe(start);
    });
    test('bad: closed, it stays closed after a reload', { tag: ['@SPECS:navigation', '@GUIDE:navigation', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ browser }) => {
        const { page } = await visit(browser);
        await open1(page);
        await card(page).locator('.close-btn').click();
        await expect.poll(() => param(page, 'player')).toBeFalsy();
        await page.reload();
        await loaded(page);
        await page.waitForTimeout(3000);
        await expect(page.locator('.right-panel:visible .close-btn')).toHaveCount(0);
    });
    test('bad: removed by somebody else while the card is open, the page still works', { tag: ['@SPECS:navigation', '@GUIDE:navigation', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ browser }) => {
        const { page } = await visit(browser, '', ME);
        const broken = [];
        page.on('pageerror', e => broken.push(String(e).slice(0, 200)));
        const [first] = await names(page, 1);
        await open1(page);
        const [id, player] = Object.entries(await collection('players')).find(([, p]) => p.n === first);
        await put(`players/${id}`, { ...player, x: true });
        await page.waitForTimeout(6000);
        await page.reload();
        await loaded(page, ME);
        await page.waitForTimeout(5000);
        await expect(rows(page).first()).toBeVisible();
        expect(broken).toEqual([]);
    });
});

test.describe('A1 the address', () => {
    test('happy: ?board and ?player open that board with that card', { tag: ['@SPECS:navigation', '@GUIDE:navigation', '@SPECS:player-card', '@GUIDE:player-card'] }, async ({ browser }) => {
        const first = await visit(browser);
        await pickBoard(first.page, 'Dan');
        await first.page.waitForTimeout(3000);
        const who = (await names(first.page, 3))[2];
        await rows(first.page).nth(2).locator('.scouting-rank-card').click();
        await expect.poll(() => param(first.page, 'player')).toBeTruthy();
        const id = param(first.page, 'player');
        const { page } = await visit(browser, `board=${DAN}&player=${id}`);
        await showing(page, 'Dan');
        await expect(card(page)).toContainText(who);
    });
    test('bad: unknown ?player and ?help open the app all the same', { tag: ['@SPECS:navigation', '@GUIDE:navigation'] }, async ({ browser }) => {
        const broken = [];
        const { page } = await visit(browser);
        page.on('pageerror', e => broken.push(String(e).slice(0, 200)));
        await page.goto('/?view=scouting&player=nobody&help=nonsense');
        await loaded(page);
        await expect(rows(page).first()).toBeVisible({ timeout: 45_000 });
        expect(broken).toEqual([]);
    });
    test('happy: ?matrixUrl with a web address is what the matrix link leads to', { tag: ['@SPECS:navigation', '@GUIDE:navigation'] }, async ({ browser }) => {
        await scored();
        const { page } = await visit(browser, 'matrixUrl=https://example.com/matrix');
        await open1(page);
        await expect(card(page).locator('a[href*="example.com/matrix"]')).toHaveCount(1);
    });
    test('bad: ?matrixUrl that runs script is refused', { tag: ['@SPECS:navigation', '@GUIDE:navigation'] }, async ({ browser }) => {
        await scored();
        const { page } = await visit(browser, 'matrixUrl=javascript:alert(1)');
        await open1(page);
        await expect(card(page).locator('a.scouting-matrix-credit')).toHaveAttribute('href', /^https?:/);
        await expect(page.locator('a[href^="javascript:"]')).toHaveCount(0);
    });
});
