/** Draft on a phone, by finger: rows D1, D4, D8, D10, D11. Shared build. */
import { collection, doc, patch, put, putAll } from '../../shared/emulator.mjs';
import { test, expect, open, loaded } from '../../shared/harness';
import { pickBoard } from '../../support/header';

const LEAD = 'lead@example.com';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const headline = page => page.locator('.pick-info:visible').first();
const available = page => page.locator('.left-panel .player-card:not(.drafted)');
const nameOf = async card => (await card.locator('.player-name').first().innerText()).trim();
const taken = async () => Object.values(await collection('players'))
    .filter(p => p.y === 2026 && p.k != null).sort((a, b) => a.k - b.k).map(p => `${p.k} ${p.n}`);
const leader = async () => (await doc(`draft_state/${await season()}`)).o ?? null;
const openMore = page => page.locator('.top-panel').getByRole('button', { name: /^More/ }).tap();
const item = (page, name) => page.getByRole('menuitem', { name });
const more = async (page, name) => { await openMore(page); await item(page, name).tap(); };
const rankings = page => page.getByRole('button', { name: 'Toggle Rankings' });
const undo = page => page.getByRole('button', { name: 'Undo', exact: true });

async function freshDraft() {
    const s = await season();
    await put('settings/show', { s });
    await putAll(Object.entries(await collection('players')).filter(([, p]) => p.y === 2026)
        .map(([id, p]) => [`players/${id}`,
            Object.fromEntries(Object.entries(p).filter(([k]) => !['y', 'k', 't', 'u', 'd'].includes(k)))]));
    await put(`draft_state/${s}`, { value: { currentPick: 1, ourPicksLeft: [9, 29], remotePicks: [] } });
}
test.beforeEach(freshDraft);

async function lead(browser) {
    const it = await open(browser, { email: LEAD });
    expect(await it.page.evaluate(() => navigator.maxTouchPoints), 'this must run with a touchscreen').toBeGreaterThan(0);
    await more(it.page, 'Run official Draft');
    await expect.poll(leader).toBe(it.uid);
    await expect(it.page.locator('.lead-control')).toHaveText('You are leading', { timeout: 30_000 });
    return it;
}
/** Takes a player with a finger, the list opened and put away again. */
async function tapPick(page) {
    await rankings(page).tap();
    const card = available(page).nth(1);
    const name = await nameOf(card);
    await card.tap();
    await rankings(page).tap();
    return name;
}

test.describe('D1 pick', () => {
    test('happy: a tap takes the player, kept after a reload', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        const name = await tapPick(page);
        await expect.poll(taken).toEqual([`1 ${name}`]);
        await page.reload();
        await loaded(page, LEAD);
        await expect(headline(page)).toContainText('#2');
    });
    test('bad: a follower\x27s tap takes nobody', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:phone', '@GUIDE:phone', '@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
        const { page: leading } = await lead(browser);
        await expect(leading.locator('.lead-control')).toHaveText('You are leading');
        const { page } = await open(browser);
        await tapPick(page);
        await expect(page.getByRole('status')).toContainText('You are following the official draft');
        expect(await taken()).toEqual([]);
    });
    test('bad: a long press opens the card and takes nobody', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        await rankings(page).tap();
        await expect(page.locator('.left-sidebar-wrapper.mobile-open')).toBeVisible();
        await page.waitForTimeout(600);
        const box = await available(page).nth(1).boundingBox();
        const cdp = await page.context().newCDPSession(page);
        const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
        await page.waitForTimeout(900);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await expect(page.locator('.scouting-modal-box')).toBeVisible();
        await page.waitForTimeout(2000);
        expect(await taken()).toEqual([]);
    });
});

test.describe('D4 undo', () => {
    test('happy: a tap on Undo takes the pick back', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:draft', '@GUIDE:draft', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        await tapPick(page);
        await expect(headline(page)).toContainText('#2');
        await undo(page).tap();
        await expect.poll(taken).toEqual([]);
        await expect(headline(page)).toContainText('#1');
    });
    test('bad: with nothing to take back it does nothing', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:draft', '@GUIDE:draft', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        await undo(page).tap();
        await page.waitForTimeout(2000);
        await expect(headline(page)).toContainText('#1');
        expect(await taken()).toEqual([]);
    });
    test('bad: a follower\x27s Undo is off', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:phone', '@GUIDE:phone', '@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
        const { page: leading } = await lead(browser);
        await expect(leading.locator('.lead-control')).toHaveText('You are leading');
        const { page } = await open(browser);
        await expect(undo(page)).toBeDisabled();
    });
});

test.describe('D8 the lead', () => {
    test('happy: run and stop by finger', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        await more(page, 'Stop running official Draft');
        await expect.poll(leader, { timeout: 30_000 }).toBe(null);
    });
    test('bad: another expert is offered no way to take it', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
        const { uid } = await lead(browser);
        const { page } = await open(browser, { email: 'second@example.com' });
        await openMore(page);
        await expect(item(page, 'Run private Draft')).toBeVisible();
        await expect(item(page, 'Run official Draft')).toHaveCount(0);
        expect(await leader()).toBe(uid);
    });
});

test.describe('D8 the lead, a viewer', () => {
    test('bad: a viewer is offered neither to run nor to stop it', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:phone', '@GUIDE:phone', '@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
        const { uid } = await lead(browser);
        const { page } = await open(browser);
        await expect(headline(page)).toContainText('#1');
        await openMore(page);
        await expect(item(page, 'Run private Draft')).toBeVisible();
        await expect(item(page, 'Run official Draft')).toHaveCount(0);
        await expect(item(page, 'Stop running official Draft')).toHaveCount(0);
        expect(await leader()).toBe(uid);
    });
});

/** Press, hold past the drag delay, move, lift. */
async function fingerDrag(page, from, to) {
    const cdp = await page.context().newCDPSession(page);
    const centre = async l => { const b = await l.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
    const a = await centre(from);
    const b = await centre(to);
    const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [p] : [] });
    await touch('touchStart', a);
    await page.waitForTimeout(350);
    for (let i = 1; i <= 14; i++) {
        await touch('touchMove', { x: a.x + (b.x - a.x) * i / 14, y: a.y + (b.y - a.y) * i / 14 });
        await page.waitForTimeout(40);
    }
    await page.waitForTimeout(200);
    await touch('touchEnd');
    await page.waitForTimeout(1000);
}
const entries = async () => JSON.stringify(await collection('boards/b_2026_dan/entries'));
async function asDan(browser) {
    const { page, uid } = await open(browser, { email: 'dan@example.com' });
    await patch('boards/b_2026_dan', { o: uid });
    await more(page, 'Run private Draft');
    await pickBoard(page, 'Dan');
    await openMore(page);
    await expect(item(page, /Edit Board/)).toBeVisible({ timeout: 30_000 });
    await page.keyboard.press('Escape');
    return page;
}
/** A card and a cell of another row, both on the screen as it is. */
async function dragDown(page) {
    await expect(page.locator('.board-row .player-card').first()).toBeAttached();
    const found = await page.evaluate(() => {
        const seen = el => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top > 220 && r.bottom < innerHeight - 150; };
        const rows = [...document.querySelectorAll('.board-row')];
        const cards = [...document.querySelectorAll('.board-row .player-card')];
        const card = cards.findIndex(seen);
        if (card < 0) return null;
        const home = cards[card].closest('.board-row');
        const row = rows.findIndex(r => r !== home && seen(r.querySelector('.slot-cell')));
        return row < 0 ? null : { card, row };
    });
    expect(found, 'no card and second row on screen').toBeTruthy();
    const who = await nameOf(page.locator('.board-row .player-card').nth(found.card));
    const beside = await nameOf(page.locator('.board-row').nth(found.row).locator('.player-card').first());
    await fingerDrag(page, page.locator('.board-row .player-card').nth(found.card),
        page.locator('.board-row').nth(found.row).locator('.slot-cell').first());
    return { who, beside };
}
/** Round and tier of a player on Dan's board. */
const entry = async who => {
    const [id] = Object.entries(await collection('players')).find(([, p]) => p.n === who);
    const { r, i } = (await collection('boards/b_2026_dan/entries'))[id];
    return { r, i };
};

test.describe('D10 edit the board', () => {
    test('happy: a finger drags a card to another row', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:chart-rows', '@GUIDE:chart-rows', '@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const page = await asDan(browser);
        await more(page, /Edit Board/);
        const { who, beside } = await dragDown(page);
        const there = await entry(beside);
        await expect.poll(() => entry(who), { timeout: 30_000 }).toEqual(there);
    });
    test('bad: without "Edit Board" the same gesture moves nobody', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const page = await asDan(browser);
        const before = await entries();
        await dragDown(page);
        await page.waitForTimeout(3000);
        expect(await entries()).toBe(before);
    });
});

test.describe('D10 edit the board, not their own', () => {
    test('bad: another board is not offered for editing', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const page = await asDan(browser);
        await pickBoard(page, 'Ryan');
        await openMore(page);
        await expect(item(page, 'Export Picks')).toBeVisible();
        await expect(item(page, /Edit Board/)).toHaveCount(0);
    });
});

test.describe('D11 panels, full board', () => {
    test('happy: the panels open and close by finger', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const { page } = await open(browser);
        await rankings(page).tap();
        await expect(page.locator('.left-sidebar-wrapper.mobile-open')).toBeVisible();
        await rankings(page).tap();
        await expect(page.locator('.left-sidebar-wrapper.mobile-open')).toHaveCount(0);
        await page.getByRole('button', { name: 'Toggle Picks' }).tap();
        await expect(page.locator('.right-sidebar-wrapper.mobile-open')).toBeVisible();
    });
    test('bad: the tabs still work with a panel open', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const { page } = await open(browser);
        await rankings(page).tap();
        await page.getByRole('button', { name: /Scouting/ }).tap();
        await expect(page.locator('.sg-row').first()).toBeVisible();
        await page.getByRole('button', { name: /Draft Board/ }).tap();
        await expect(headline(page)).toBeVisible();
    });
    test('bad: a card opened from a panel lies over it and closes', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const { page } = await open(browser);
        await rankings(page).tap();
        await available(page).first().click({ button: 'right' });
        await expect(page.locator('.scouting-modal-box')).toBeVisible();
        await page.locator('.modal-overlay').tap({ position: { x: 5, y: 5 } });
        await expect(page.locator('.scouting-modal-box')).toHaveCount(0);
    });
});
