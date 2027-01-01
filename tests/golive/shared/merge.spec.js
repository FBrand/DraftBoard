/**
 * Folding a duplicate, which cannot be undone. Row S10 of tests/golive/INVENTORY.md.
 * The two records are the first two of one's own board; their picks are set for each case.
 * A pick is never left vacant (SPEC §6), and a pick counts only on a record not folded away.
 */
import { collection, collectionGroup, put } from '../../shared/emulator.mjs';
import { test, expect, open, loaded } from '../../shared/harness';
import { more } from '../../support/header';

/* Each of these takes up to 75 s alone, and more than the usual limit late in a long run. */
test.describe.configure({ timeout: 300_000 });

const LEAD = 'lead@example.com';
const OTHER = 'second@example.com';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const rows = page => page.locator('.scouting-rank-list .scouting-rank-row');
const card = page => page.locator('.right-panel:visible').last();
const players = () => collection('players');
/* Who holds which pick, as the draft reads it: only records not folded into another. */
const held = async () => Object.values(await players()).filter(p => p.y === 2026 && p.k != null && !p.g)
    .sort((a, b) => a.k - b.k).map(p => `${p.k} ${p.n}`);

/** `picks` gives the pick of the first and of the second (null: not picked); a third takes what is left of 1 to 3. */
async function ready(browser, email, picks, { lead = false } = {}) {
    const s = await season();
    await put('settings/show', { s });
    for (const [id, p] of Object.entries(await players()).filter(([, p]) => p.y === 2026)) {
        await put(`players/${id}`, Object.fromEntries(Object.entries(p).filter(([k]) => !['k', 't', 'u', 'd'].includes(k))));
    }
    await put(`draft_state/${s}`, { value: { currentPick: 1, ourPicksLeft: [2, 40] } });
    const it = await open(browser, { view: 'scouting', email });
    await it.page.setViewportSize({ width: 1800, height: 1400 });
    await more(it.page, 'New Board');
    await it.page.getByLabel('Board Name').fill('Mine');
    await it.page.getByLabel('Start From').selectOption('b_consensus_s_2026');
    await it.page.getByRole('button', { name: 'Create Board', exact: true }).click();
    await expect(it.page.locator('.new-board')).toHaveCount(0, { timeout: 30_000 });
    await expect(rows(it.page).first()).toBeVisible({ timeout: 45_000 });
    await it.page.waitForTimeout(3000);
    const [keep, fold, third] = (await rows(it.page).locator('.player-name').allInnerTexts()).map(t => t.trim());
    const free = [1, 2, 3].filter(k => !picks.includes(k));
    for (const [name, k] of [[keep, picks[0]], [fold, picks[1]], [third, picks.some(Boolean) ? free[0] : null]]) {
        const [id, p] = Object.entries(await players()).find(([, p]) => p.n === name);
        if (k) await put(`players/${id}`, { ...p, k, d: 1 });
    }
    const taken = (await held()).length;
    await put(`draft_state/${s}`, { value: { currentPick: taken + 1, ourPicksLeft: [2, 40] } });
    if (lead) {
        await it.page.goto('/?view=draft');
        await loaded(it.page, email);
        await more(it.page, 'Run official Draft');
        await expect(it.page.locator('.lead-control')).toHaveText('You are leading', { timeout: 30_000 });
    }
    await it.page.goto('/?view=scouting');
    await loaded(it.page, email);
    await expect(rows(it.page).first()).toBeVisible({ timeout: 45_000 });
    await it.page.waitForTimeout(3000);
    const id = Object.entries(await collection('boards')).find(([, b]) => b.l === 'Mine')[0];
    await it.page.goto(`/?view=scouting&board=${id}`);
    await loaded(it.page, email);
    await it.page.waitForTimeout(3000);
    return { ...it, keep, fold, s };
}
async function openCard(it, name) {
    if (!await card(it.page).filter({ hasText: name.split(' ').at(-1) }).count()) {
        await rows(it.page).filter({ hasText: name }).first().locator('.scouting-rank-card').click();
    }
}
/** Asks for the fold; says whether there was anything to ask with. */
async function fold(it) {
    await openCard(it, it.keep);
    await card(it.page).getByRole('button', { name: 'Edit name, position and school' }).click();
    await card(it.page).getByLabel('Fold a duplicate into this player').fill(it.fold);
    const offer = card(it.page).locator('.scouting-base-edit .ap-link', { hasText: it.fold }).first();
    await it.page.waitForTimeout(1500);
    if (!await offer.count() || !await offer.isEnabled()) return;
    await offer.click();
    const confirm = it.page.getByRole('button', { name: 'Merge', exact: true });
    if (await confirm.count() && await confirm.isEnabled()) await confirm.click();
    await it.page.waitForTimeout(8000);
}
const foldedAway = async it => !!Object.values(await players()).find(p => p.n === it.fold)?.g;
const clock = async it => (await collection('draft_state'))[it.s].value;
/** The name is found, is off, says why about a pick, and nothing has been folded. */
async function offOfferedWithReason(it) {
    await openCard(it, it.keep);
    await card(it.page).getByRole('button', { name: 'Edit name, position and school' }).click();
    await card(it.page).getByLabel('Fold a duplicate into this player').fill(it.fold);
    const offer = card(it.page).locator('.scouting-base-edit .ap-link', { hasText: it.fold }).first();
    await expect(offer).toBeDisabled();
    await expect(card(it.page).locator('.scouting-base-edit')).toContainText(/pick/i);
    expect(await foldedAway(it)).toBe(false);
}

for (const [who, email, lead] of [['the lead', LEAD, true], ['another expert', OTHER, false]]) {
    test(`S10 happy: ${who} folds two that neither has a pick`, { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:merge', '@GUIDE:merge', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
        const it = await ready(browser, email, [null, null], { lead });
        await fold(it);
        expect(await foldedAway(it)).toBe(true);
    });
    test(`S10 happy: ${who} folds where only the kept one has a pick, which stays`, { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:merge', '@GUIDE:merge', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
        const it = await ready(browser, email, [1, null], { lead });
        const was = await held();
        const state = await clock(it);
        await fold(it);
        expect(await foldedAway(it)).toBe(true);
        expect(await held()).toEqual(was);
        expect(await clock(it)).toEqual(state);
    });
    test(`S10 bad: ${who} folding two picks into one is refused and told why`, { tag: ['@SPECS:merge', '@GUIDE:merge', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
        const it = await ready(browser, email, [1, 2], { lead });
        const was = await held();
        const state = await clock(it);
        await offOfferedWithReason(it);
        expect(await held()).toEqual(was);
        expect(await clock(it)).toEqual(state);
    });
}

test('S10 happy: the lead folds where only the folded one has a pick, and the pick moves over', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:merge', '@GUIDE:merge', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
    const it = await ready(browser, LEAD, [null, 2], { lead: true });
    const was = await held();
    const state = await clock(it);
    await fold(it);
    expect(await held()).toEqual(was.map(line => line.replace(it.fold, it.keep)));
    expect(await clock(it)).toEqual(state);
});
test('S10 bad: another expert, where only the folded one has a pick, is refused and told why', { tag: ['@SPECS:merge', '@GUIDE:merge'] }, async ({ browser }) => {
    const it = await ready(browser, OTHER, [null, 2]);
    const was = await held();
    await offOfferedWithReason(it);
    expect(await held()).toEqual(was);
});
test('S10 happy: another expert folds the one without a pick into the one with it, and the pick stays', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:merge', '@GUIDE:merge'] }, async ({ browser }) => {
    const it = await ready(browser, OTHER, [1, null]);
    const was = await held();
    await fold(it);
    expect(await foldedAway(it)).toBe(true);
    expect(await held()).toEqual(was);
});
for (const [who, email, lead] of [['the lead', LEAD, true], ['another expert', OTHER, false]]) {
    test(`S10 bad: ${who} is refused where one has a pick and the other signed undrafted that year`, { tag: ['@SPECS:merge', '@GUIDE:merge', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
        const it = await ready(browser, email, [1, null], { lead });
        const [id, p] = Object.entries(await players()).find(([, x]) => x.n === it.fold);
        await put(`players/${id}`, { ...p, u: true, t: 'KC' });
        await it.page.reload();
        await loaded(it.page, email);
        await it.page.waitForTimeout(3000);
        const was = await held();
        await offOfferedWithReason(it);
        expect(await held()).toEqual(was);
    });
}
test('S10 happy: what was written about the folded one shows on the kept one', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:merge', '@GUIDE:merge'] }, async ({ browser }) => {
    const it = await ready(browser, OTHER, [null, null]);
    await openCard(it, it.fold);
    const box = card(it.page).getByPlaceholder(/^Add /).first();
    await box.fill('Golive remark');
    await box.press('Enter');
    await expect.poll(async () => JSON.stringify(await collectionGroup('remarks')), { timeout: 30_000 }).toContain('Golive remark');
    await rows(it.page).filter({ hasText: it.fold }).first().locator('.scouting-rank-card').click();
    await fold(it);
    await it.page.reload();
    await loaded(it.page, OTHER);
    await expect(rows(it.page).first()).toBeVisible({ timeout: 45_000 });
    await it.page.waitForTimeout(5000);
    await openCard(it, it.keep);
    await expect(card(it.page)).toContainText('Golive remark', { timeout: 30_000 });
});
