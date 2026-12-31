/**
 * Somebody who has used the app: a roster of their own, a board, a private draft and a team of their own
 * choosing, then a new season. Rows M9 and M10 seen from Roster, Scouting and Draft of one used account.
 */
import { collection, put } from '../../shared/emulator.mjs';
import { test, expect, open, loaded, openSeasons, reloads } from '../../shared/harness';
import { more } from '../../support/header';

const ME = 'second@example.com';
const seasons = async () => Object.entries(await collection('seasons')).map(([id, s]) => ({ id, ...s }));
const chart = page => page.locator('.roster-body');
const headline = page => page.locator('.pick-info:visible').first();
const tab = (page, view) => async () => { await page.goto(`/?view=${view}`); await loaded(page, ME); await page.waitForTimeout(4000); };

const teamField = page => page.locator('.app-settings .settings-field', { has: page.locator('.settings-label:text-is("Team")') })
    .locator('input, textarea').first();

async function freshDraft(s) {
    for (const [id, p] of Object.entries(await collection('players')).filter(([, p]) => p.y === 2026)) {
        await put(`players/${id}`, Object.fromEntries(Object.entries(p).filter(([k]) => !['k', 't', 'u', 'd'].includes(k))));
    }
    await put(`draft_state/${s}`, { value: { currentPick: 1, ourPicksLeft: [] } });
}

/** 2026 lived in: team DEN, a man of my own on my roster, a board of my own, one private pick. */
async function history(browser) {
    const s = (await seasons()).find(x => x.y === 2026).id;
    await freshDraft(s);
    await put('settings/show', { s });
    const it = await open(browser, { view: 'scouting', email: ME });
    const { page } = it;
    await page.setViewportSize({ width: 1800, height: 1300 });
    await page.waitForTimeout(3000);

    await more(page, 'New Board');
    await page.getByLabel('Board Name').fill('Kept from 26');
    await page.getByLabel('Start From').selectOption('b_consensus_s_2026');
    await page.getByRole('button', { name: 'Create Board', exact: true }).click();
    await expect(page.locator('.new-board')).toHaveCount(0, { timeout: 30_000 });

    await more(page, 'Settings');
    await teamField(page).fill('DEN');
    await page.locator('.app-settings').getByRole('button', { name: 'Save', exact: true }).click();
    await page.waitForTimeout(4000);

    await tab(page, 'roster')();
    await page.locator('button', { hasText: '+ Sign Player' }).first().click();
    const sign = page.locator('.modal-content');
    await sign.getByLabel('Player Name').fill('Gary Gunner');
    await sign.getByLabel('Position', { exact: true }).fill('WR');
    await sign.getByRole('button', { name: 'Sign FA', exact: true }).click();
    await expect(sign).toHaveCount(0);
    await expect(chart(page)).toContainText('Gunner');
    await page.waitForTimeout(4000);

    await tab(page, 'draft')();
    await more(page, 'Run private Draft');
    const card = page.locator('.left-panel .player-card:not(.drafted)').nth(1);
    await expect(card).toBeVisible({ timeout: 45_000 });
    const picked = (await card.locator('.player-name').first().innerText()).trim();
    await card.click();
    await expect(headline(page)).toContainText('#2');
    await page.waitForTimeout(4000);
    return { ...it, picked };
}

async function rollOver(page) {
    await openSeasons(page);
    await page.locator('#season-year').fill('2031');
    await reloads(page, ME, () => page.getByRole('button', { name: /Roll over/i }).click());
    await page.waitForTimeout(6000);
}
async function lookBack(page) {
    await openSeasons(page);
    await reloads(page, ME, () => page.locator('.season-modal .season-row, .season-modal li', { hasText: '2026' }).first().locator('.season-open').click());
    await page.waitForTimeout(5000);
}

/* SPEC §5: the closing roster is what the next free agency starts from; the new roster has the rows, no players. */
test('M9 happy: in the new season free agency starts from my own closing roster', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
    test.setTimeout(240_000);
    const { page } = await history(browser);
    await rollOver(page);
    await tab(page, 'fa')();
    await expect(chart(page)).toContainText('Gunner', { timeout: 45_000 });
});
test('M9 happy: the new season\x27s draft starts at the first pick, with nothing taken', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
    test.setTimeout(240_000);
    const { page } = await history(browser);
    await rollOver(page);
    await tab(page, 'draft')();
    await expect(headline(page)).toContainText('#1', { timeout: 30_000 });
    await expect(page.locator('.right-panel')).not.toContainText('Kept from 26');
});
test('M9 happy: a new board of my own waits, and the old one is still to be had', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
    test.setTimeout(240_000);
    const { page, uid } = await history(browser);
    await rollOver(page);
    const s31 = (await seasons()).find(x => x.y === 2031).id;
    const mine = Object.values(await collection('boards')).filter(b => b.o === uid && !b.x);
    expect(mine.filter(b => b.s === s31)).toHaveLength(1);
    expect(mine.filter(b => b.l === 'Kept from 26')).toHaveLength(1);
});
test('M9 bad: looked back at, the old season has my board, my roster and my private pick', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
    test.setTimeout(300_000);
    const { page, picked } = await history(browser);
    await rollOver(page);
    await lookBack(page);
    await tab(page, 'roster')();
    await expect.soft(chart(page)).toContainText('Gunner', { timeout: 45_000 });
    await tab(page, 'scouting')();
    await page.locator('.board-switcher').getByRole('button', { name: /^Experts/ }).click();
    await page.getByRole('menuitem', { name: 'Kept from 26' }).click({ timeout: 8_000 });
    await expect.soft(page.locator('.scouting-layout')).toContainText(picked, { timeout: 45_000 });
    await tab(page, 'draft')();
    await expect.soft(headline(page)).toContainText('#2', { timeout: 30_000 });
});
test('M9 bad: the team I chose is still mine after the change of season', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
    test.setTimeout(240_000);
    const { page } = await history(browser);
    await rollOver(page);
    await tab(page, 'scouting')();
    await more(page, 'Settings');
    await expect(teamField(page)).toHaveValue('DEN');
});
