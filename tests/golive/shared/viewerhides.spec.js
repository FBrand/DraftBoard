/**
 * A viewer's own change to a record must not hide what is changed in it afterwards (rows S8 to S10, S23,
 * D1, D3, D4; inventory: "viewer's correction stays local and hides no later shared data").
 * Each case: the viewer changes something first, then an expert changes another field of the same
 * document. Both must show.
 */
import { collection, doc, patch, put, putAll } from '../../shared/emulator.mjs';
import { test, expect, open, loaded, pick } from '../../shared/harness';
import { more } from '../../support/header';

const LEAD = 'lead@example.com';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const headline = page => page.locator('.pick-info:visible').first();
const available = page => page.locator('.left-panel .player-card:not(.drafted)');
const rows = page => page.locator('.scouting-rank-list .scouting-rank-row');
const card = page => page.locator('.right-panel:visible').last();

/** The 2026 draft before its first pick, as the show's season. */
async function freshDraft() {
    const s = await season();
    await put('settings/show', { s });
    await putAll(Object.entries(await collection('players')).filter(([, p]) => p.y === 2026)
        .map(([id, p]) => [`players/${id}`,
            Object.fromEntries(Object.entries(p).filter(([k]) => !['y', 'k', 't', 'u', 'd'].includes(k)))]));
    await put(`draft_state/${s}`, { value: { currentPick: 1, ourPicksLeft: [9, 29], remotePicks: [] } });
}
async function lead(browser) {
    const it = await open(browser, { email: LEAD });
    await more(it.page, 'Run official Draft');
    await expect(it.page.locator('.lead-control')).toHaveText('You are leading', { timeout: 30_000 });
    return it;
}
async function viewer(browser, view = 'scouting') {
    const it = await open(browser, { view });
    await it.page.setViewportSize({ width: 1800, height: 1400 });
    await expect(rows(it.page).first()).toBeVisible({ timeout: 45_000 });
    await it.page.waitForTimeout(3000);
    return it;
}
const first = async page => (await rows(page).first().locator('.player-name').innerText()).trim();
const openHim = async (page, name) => {
    await page.waitForTimeout(1000);
    if (!await card(page).filter({ hasText: name.split(' ').at(-1) }).count()) {
        await rows(page).filter({ hasText: name }).first().locator('.scouting-rank-card').click();
    }
    await expect(card(page)).toContainText(name.split(' ').at(-1));
};
/** The viewer's own correction: his school. */
async function correct(page, name) {
    await openHim(page, name);
    await card(page).getByRole('button', { name: 'Edit name, position and school' }).click();
    await card(page).getByLabel('School', { exact: true }).fill('Viewer State');
    await card(page).getByRole('button', { name: 'Save', exact: true }).click();
    await expect(card(page)).toContainText('Viewer State');
    await page.waitForTimeout(2000);
}
const idOf = async name => Object.entries(await collection('players')).find(([, p]) => p.n === name)[0];
async function onDraft(page) {
    await page.goto('/?view=draft');
    await loaded(page);
    await expect(headline(page)).toBeVisible({ timeout: 45_000 });
    await page.waitForTimeout(4000);
}
async function onScouting(page, name) {
    await page.goto('/?view=scouting');
    await loaded(page);
    await expect(rows(page).first()).toBeVisible({ timeout: 45_000 });
    await openHim(page, name);
}

test.beforeEach(freshDraft);

for (const own of [true, false]) {
    test(own ? 'D1 bad: a player the viewer corrected is still picked for them when the lead takes him'
        : 'D1 happy: with no change of their own, the same is shown to them (a 1)', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
        const v = await viewer(browser);
        const name = await first(v.page);
        if (own) await correct(v.page, name);
        const l = await lead(browser);
        await available(l.page).filter({ hasText: name }).first().click();
        await expect(headline(l.page)).toContainText('#2');
        await l.page.waitForTimeout(3000);
        await onDraft(v.page);
        await expect.soft(headline(v.page)).toContainText('#2');
        await expect.soft(available(v.page).filter({ hasText: name })).toHaveCount(0);
        await onScouting(v.page, name);
        await expect(card(v.page)).toContainText(own ? 'Viewer State' : /./);
    });
}
for (const own of [true, false]) {
    test(own ? 'D4 bad: a pick undone after the viewer\'s correction is undone for them too'
        : 'D4 happy: with no change of their own, the same is shown to them (a 2)', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:draft', '@GUIDE:draft', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
        const l = await lead(browser);
        const v = await viewer(browser);
        const name = await first(v.page);
        await available(l.page).filter({ hasText: name }).first().click();
        await expect(headline(l.page)).toContainText('#2');
        await l.page.waitForTimeout(3000);
        await v.page.reload();
        await loaded(v.page);
        if (own) await correct(v.page, name);
        await l.page.getByRole('button', { name: 'Undo', exact: true }).click();
        await expect(headline(l.page)).toContainText('#1');
        await l.page.waitForTimeout(3000);
        await onDraft(v.page);
        await expect.soft(headline(v.page)).toContainText('#1');
        await expect(available(v.page).filter({ hasText: name })).toHaveCount(1);
    });
}
for (const own of [true, false]) {
    test(own ? 'D3 bad: a team traded after the viewer\'s correction shows for them'
        : 'D3 happy: with no change of their own, the same is shown to them (a 3)', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const v = await viewer(browser);
        const name = await first(v.page);
        const id = await idOf(name);
        await patch(`players/${id}`, { y: 2026, k: 1, d: 1, t: 'LV' });
        await v.page.reload();
        await loaded(v.page);
        if (own) await correct(v.page, name);
        await patch(`players/${id}`, { t: 'KC' });
        await onScouting(v.page, name);
        await expect.soft(card(v.page)).toContainText('KC');
        await expect(card(v.page)).toContainText(own ? 'Viewer State' : /./);
    });
}
for (const own of [true, false]) {
    test(own ? 'S8 bad: a player the viewer corrected takes the new name an expert gives him'
        : 'S8 happy: with no change of their own, the same is shown to them (a 4)', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:player-card', '@GUIDE:player-card'] }, async ({ browser }) => {
        const v = await viewer(browser);
        const name = await first(v.page);
        const id = await idOf(name);
        if (own) await correct(v.page, name);
        await patch(`players/${id}`, { n: 'Renamed Byexpert' });
        await onScouting(v.page, 'Byexpert');
        await expect(card(v.page)).toContainText(own ? 'Viewer State' : /./);
    });
}
for (const own of [true, false]) {
    test(own ? 'S9 bad: a player the viewer gave a matrix score takes the new name an expert gives him'
        : 'S9 happy: with no change of their own, the same is shown to them (a 5)', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:player-card', '@GUIDE:player-card'] }, async ({ browser }) => {
        const v = await viewer(browser);
        const name = await first(v.page);
        const id = await idOf(name);
        if (own) {
            await more(v.page, 'Copy this board');
            await v.page.getByLabel('Board Name').fill('Mine');
            await v.page.getByRole('button', { name: 'Create Board', exact: true }).click();
            await expect(v.page.locator('.new-board')).toHaveCount(0, { timeout: 30_000 });
            await v.page.waitForTimeout(3000);
            await openHim(v.page, name);
            const score = card(v.page).getByLabel('Athletic Matrix (Total)', { exact: true });
            await score.fill('77');
            await score.blur();
            await v.page.waitForTimeout(3000);
        }
        expect((await doc(`players/${id}`)).n).toBe(name);
        await patch(`players/${id}`, { n: 'Renamed Byexpert' });
        await v.page.reload();
        await loaded(v.page);
        await openHim(v.page, 'Byexpert');
        if (own) await expect(card(v.page).getByLabel('Athletic Matrix (Total)', { exact: true })).toHaveValue('77');
    });
}
