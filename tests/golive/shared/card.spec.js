/** Opening the player card and editing from it: rows C1 and C2 of tests/golive/INVENTORY.md (SPEC §3, §5). */
import { collection, collectionGroup, put, putAll } from '../../shared/emulator.mjs';
import { test, expect, open, loaded } from '../../shared/harness';

const ME = 'second@example.com';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const shown = page => page.getByText(/s Evaluation/);
const close = page => page.locator('.close-btn:visible').last();
const players = async () => JSON.stringify(await collection('players'));
const nameOf = async card => (await card.locator('.player-name').first().innerText()).split('\n')[0].trim();

async function visit(browser, view, email = null) {
    await put('settings/show', { s: await season() });
    const it = await open(browser, { view, email });
    await it.page.setViewportSize({ width: 1900, height: 1300 });
    await it.page.waitForTimeout(4000);
    return it;
}
/** A long press: a finger down and left there. */
const hold = async (page, target) => {
    await target.dispatchEvent('touchstart', { touches: [], changedTouches: [], targetTouches: [] });
    await page.waitForTimeout(900);
    await target.dispatchEvent('touchend', { touches: [], changedTouches: [], targetTouches: [] });
};
async function aboutHim(page, name) {
    await expect(shown(page)).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('body')).toContainText(name);
}

/* The draft as seeded is over: the picks column and "Your Picks" are full. */
for (const [where, view, pickTarget] of [
    ['the picks column', 'draft', page => page.locator('.right-panel .player-card:visible').first()],
    ['Your Picks', 'draft', page => page.locator('.bottom-panel .bp-pick').first()],
    ['the board', 'draft', page => page.locator('.main-layout .player-card:visible').filter({ hasNot: page.locator('x') }).first()],
    ['the signed list', 'udfa', page => page.locator('.udfa-body .player-card:visible').first()],
]) {
    test(`C1 happy: a right-click in ${where} opens that player's card, and it closes`, { tag: ['@SPECS:player-card', '@GUIDE:player-card', '@SPECS:udfa', '@GUIDE:udfa'] }, async ({ browser }) => {
        const { page } = await visit(browser, view);
        const target = pickTarget(page);
        const name = await nameOf(target);
        await target.click({ button: 'right' });
        await aboutHim(page, name);
        await close(page).click();
        await expect(shown(page)).toHaveCount(0);
    });
}
test('C1 happy: a click on a taken pick opens the card', { tag: ['@SPECS:player-card', '@GUIDE:player-card'] }, async ({ browser }) => {
    const { page } = await visit(browser, 'draft');
    const target = page.locator('.right-panel .player-card:visible').first();
    const name = await nameOf(target);
    await target.click();
    await aboutHim(page, name);
});
test('C1 happy: a long press opens the card', { tag: ['@SPECS:player-card', '@GUIDE:player-card'] }, async ({ browser }) => {
    const { page } = await visit(browser, 'draft');
    const target = page.locator('.right-panel .player-card:visible').first();
    const name = await nameOf(target);
    await hold(page, target);
    await aboutHim(page, name);
});
test('C1 bad: opening and closing a card writes nothing', { tag: ['@SPECS:player-card', '@GUIDE:player-card'] }, async ({ browser }) => {
    const { page } = await visit(browser, 'draft', ME);
    const before = await players();
    await page.locator('.right-panel .player-card:visible').first().click();
    await expect(shown(page)).toBeVisible();
    await close(page).click();
    await page.waitForTimeout(4000);
    expect(await players()).toBe(before);
});
test('C1 bad: a player removed by somebody else is not offered a broken card', { tag: ['@SPECS:player-card', '@GUIDE:player-card'] }, async ({ browser }) => {
    const { page } = await visit(browser, 'draft', ME);
    const broken = [];
    page.on('pageerror', e => broken.push(String(e).slice(0, 200)));
    const target = page.locator('.right-panel .player-card:visible').first();
    const name = await nameOf(target);
    const [id, p] = Object.entries(await collection('players')).find(([, x]) => x.n === name);
    await put(`players/${id}`, { ...p, x: true });
    await page.waitForTimeout(6000);
    await page.locator('.right-panel .player-card:visible').first().click();
    await page.waitForTimeout(3000);
    expect(broken).toEqual([]);
});

/* The card from a depth chart: facts, and remarks; opinions stay with the board. */
async function rosterCard(browser, email) {
    const it = await visit(browser, 'roster', email);
    const slot = it.page.locator('.roster-grid .rv-slot.filled').first();
    await expect(slot).toBeVisible({ timeout: 45_000 });
    await slot.click({ button: 'right' });
    await expect(shown(it.page)).toBeVisible();
    return it;
}
const edit = page => page.locator('.scouting-edit-btn:visible').last();
const note = page => page.getByPlaceholder(/^Add notes/).last();
const remarks = async () => JSON.stringify(await collectionGroup('remarks'));

test('C2 happy: a school corrected from the Roster\'s card is stored and there after a reload', { tag: ['@SPECS:player-card', '@GUIDE:player-card'] }, async ({ browser }) => {
    const { page } = await rosterCard(browser, ME);
    await edit(page).click();
    await page.getByLabel('School', { exact: true }).last().fill('Card State');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(players, { timeout: 30_000 }).toContain('Card State');
    await page.reload();
    await loaded(page, ME);
    const slot = page.locator('.roster-grid .rv-slot.filled').first();
    await expect(slot).toBeVisible({ timeout: 45_000 });
    if (!await shown(page).count()) await slot.click({ button: 'right' });
    await expect(page.locator('body')).toContainText('Card State', { timeout: 30_000 });
});
test('C2 happy: a note written on the card is stored', { tag: ['@SPECS:player-card', '@GUIDE:player-card'] }, async ({ browser }) => {
    const { page } = await rosterCard(browser, ME);
    /* The card opens to be read; the pencil opens it to be written. */
    await edit(page).click();
    await note(page).fill('Noted from the roster');
    await note(page).press('Enter');
    await expect.poll(remarks, { timeout: 30_000 }).toContain('Noted from the roster');
});
test('C2 bad: cancelled, a correction is not stored', { tag: ['@SPECS:player-card', '@GUIDE:player-card'] }, async ({ browser }) => {
    const { page } = await rosterCard(browser, ME);
    const before = await players();
    await edit(page).click();
    await page.getByLabel('School', { exact: true }).last().fill('Card State');
    await page.getByRole('button', { name: 'Cancel', exact: true }).last().click();
    await page.waitForTimeout(4000);
    expect(await players()).toBe(before);
});
test('C2 bad: from a depth chart no round, tier or tag of a board can be set', { tag: ['@SPECS:player-card', '@GUIDE:player-card'] }, async ({ browser }) => {
    const { page } = await rosterCard(browser, ME);
    await expect(page.locator('.scouting-tag-btn:visible')).toHaveCount(0);
    await expect(page.locator('.scouting-group-fields input:visible')).toHaveCount(0);
});
test('C2 bad: a blank note is not stored', { tag: ['@SPECS:player-card', '@GUIDE:player-card'] }, async ({ browser }) => {
    const { page } = await rosterCard(browser, ME);
    const before = await remarks();
    await edit(page).click();
    await note(page).fill('   ');
    await note(page).press('Enter');
    await page.waitForTimeout(4000);
    expect(await remarks()).toBe(before);
});

/* The card from the draft: the board's take can be set where the board is one's own. */
async function draftCard(browser) {
    const s = await season();
    await put('boards/b_card_mine', { s, l: 'Mine', o: '' });
    await put('settings/show', { s });
    const it = await open(browser, { email: ME });
    const [, b] = Object.entries(await collection('boards')).find(([id]) => id === 'b_2026_dan');
    await put('boards/b_card_mine', { ...b, l: 'Mine', o: it.uid, a: it.uid, v: 'expert' });
    await putAll(Object.entries(await collection('boards/b_2026_dan/entries')).map(([id, e]) => [`boards/b_card_mine/entries/${id}`, e]));
    await it.page.setViewportSize({ width: 1900, height: 1300 });
    await it.page.goto('/?view=draft&board=b_card_mine');
    await loaded(it.page, ME);
    await it.page.waitForTimeout(4000);
    await it.page.locator('.right-panel .player-card:visible').first().click();
    await expect(shown(it.page)).toContainText('Mine');
    return it;
}
const tag = page => page.locator('.scouting-tag-btn:visible').nth(1);
const entries = async () => JSON.stringify(await collection('boards/b_card_mine/entries'));

test('C2 happy: on the draft screen a tag set on the card goes to one\'s own board and stays', { tag: ['@SPECS:player-card', '@GUIDE:player-card', '@SPECS:boards', '@GUIDE:boards'] }, async ({ browser }) => {
    const { page } = await draftCard(browser);
    await edit(page).click();
    const label = await tag(page).innerText();
    await tag(page).click();
    await expect(page.locator('.scouting-tag-btn.active:visible')).toHaveText(label);
    await page.waitForTimeout(3000);
    await page.reload();
    await loaded(page, ME);
    await page.waitForTimeout(4000);
    if (!await shown(page).count()) await page.locator('.right-panel .player-card:visible').first().click();
    await expect(page.locator('.scouting-tag-btn.active:visible').first()).toHaveText(label, { timeout: 30_000 });
});
test('C2 bad: on a board that is another\'s, the card offers no tag to set', { tag: ['@SPECS:player-card', '@GUIDE:player-card'] }, async ({ browser }) => {
    const { page } = await visit(browser, 'draft', ME);
    await page.goto('/?view=draft&board=b_2026_dan');
    await loaded(page, ME);
    await page.waitForTimeout(4000);
    await page.locator('.right-panel .player-card:visible').first().click();
    await expect(shown(page)).toBeVisible();
    if (await edit(page).count()) await edit(page).click();
    await expect(page.locator('.scouting-tag-btn:visible:enabled')).toHaveCount(0);
});
