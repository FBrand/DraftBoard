/**
 * The player card's boxes: a box nobody typed in stores nothing, and shows what is stored.
 * Rows S5, S8 and S9 of tests/golive/INVENTORY.md.
 */
import { collection, doc, patch, put } from '../../shared/emulator.mjs';
import { test, expect, open, loaded } from '../../shared/harness';
import { more } from '../../support/header';
import { dragTo } from '../../fast/helpers';

const ME = 'second@example.com';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const rows = page => page.locator('.scouting-rank-list .scouting-rank-row');
const card = page => page.locator('.right-panel:visible').filter({ has: page.locator('input, .scouting-edit-btn, .scouting-controls-tags') }).last();
const box = (page, label) => card(page).getByLabel(label, { exact: true });
const open1 = (page, n = 0) => rows(page).nth(n).locator('.scouting-rank-card').click();

/** Into each box the card has and out again, typing nothing. */
async function through(page, how) {
    const inputs = card(page).locator('input[type=number]:visible, .scouting-fact-grid input:not([type=checkbox]):visible');
    const n = await inputs.count();
    expect(n).toBeGreaterThan(0);
    for (let i = 0; i < n; i += 1) {
        if (how === 'click') await inputs.nth(i).click();
        else await inputs.nth(i).focus();
        if (how === 'click') await card(page).locator('h2, h3, .scouting-prospect-note').first().click();
        else await page.keyboard.press('Tab');
        await page.waitForTimeout(300);
    }
    await page.waitForTimeout(4000);
}

/** A board of one's own, copied from the consensus, its first player's card open. */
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
    const who = (await rows(it.page).first().locator('.player-name').innerText()).trim();
    const [pid] = Object.entries(await collection('players')).find(([, p]) => p.n === who);
    const entry = async () => { const { e, ...rest } = (await doc(`boards/${id}/entries/${pid}`)) ?? {}; return JSON.stringify(rest); };
    const player = async () => JSON.stringify(await doc(`players/${pid}`));
    await open1(it.page);
    return { ...it, id, pid, who, entry, player };
}
/** The same card in a second tab: somebody else at work, or the same person at another screen. */
async function elsewhere(it) {
    const second = await it.page.context().newPage();
    await second.setViewportSize({ width: 1800, height: 1400 });
    await second.goto(`/?view=scouting&board=${it.id}`);
    await loaded(second, ME);
    await expect(rows(second).first()).toBeVisible({ timeout: 45_000 });
    await second.waitForTimeout(3000);
    if (!await card(second).filter({ hasText: it.who.split(' ').at(-1) }).count()) await rows(second).filter({ hasText: it.who }).locator('.scouting-rank-card').click();
    return second;
}
const typed = async (page, label, text) => {
    await box(page, label).fill(text);
    await box(page, label).blur();
    await page.waitForTimeout(3000);
};

for (const how of ['Tab', 'click']) {
    test(`S5 bad: the open player is dragged down the ranking, then ${how} through the boxes leaves him there`, async ({ browser }) => {
        const it = await own(browser);
        await dragTo(it.page, rows(it.page).nth(0), rows(it.page).nth(12));
        await it.page.waitForTimeout(4000);
        const was = await it.entry();
        await through(it.page, how);
        expect(await it.entry()).toBe(was);
    });
    test(`S5 bad: round and tier set at another screen, then ${how} through the boxes keeps them`, async ({ browser }) => {
        const it = await own(browser);
        const second = await elsewhere(it);
        await typed(second, 'Round', '5');
        await typed(second, 'Tier', '1');
        const was = await it.entry();
        expect(JSON.parse(was)).toMatchObject({ r: 5 });
        await it.page.waitForTimeout(3000);
        const shown = [await box(it.page, 'Round').inputValue(), await box(it.page, 'Tier').inputValue()];
        await through(it.page, how);
        expect.soft(shown).toEqual(['5', '1']);
        expect(await it.entry()).toBe(was);
    });
    test(`S5 bad: after a reload, ${how} through the boxes changes nothing`, async ({ browser }) => {
        const it = await own(browser);
        const was = await it.entry();
        await it.page.reload();
        await loaded(it.page, ME);
        await expect(rows(it.page).first()).toBeVisible({ timeout: 45_000 });
        await it.page.waitForTimeout(5000);
        await through(it.page, how);
        expect(await it.entry()).toBe(was);
    });
}

test('S5 bad: a matrix score somebody else types while the card is open survives a Tab through it', async ({ browser }) => {
    const it = await own(browser);
    const second = await elsewhere(it);
    await typed(second, 'Athletic Matrix (Total)', '55');
    const was = await it.player();
    expect(was).toContain('55');
    await it.page.waitForTimeout(3000);
    const shown = await box(it.page, 'Athletic Matrix (Total)').inputValue();
    await through(it.page, 'Tab');
    expect.soft(shown).toBe('55');
    expect(await it.player()).toBe(was);
});

/* Facts are corrected on the Roster: the card opens with the right button, the pencil unlocks it. */
async function rosterCard(browser, context) {
    const it = context
        ? await (async () => { const page = await context.newPage(); await page.goto('/?view=roster'); await loaded(page, ME); return { page }; })()
        : await open(browser, { view: 'roster', email: ME });
    await it.page.setViewportSize({ width: 2000, height: 1400 });
    const player = it.page.locator('.roster-grid .rv-slot.filled').first();
    await expect(player).toBeVisible({ timeout: 45_000 });
    await it.page.waitForTimeout(3000);
    await player.locator('.player-card, .rv-player-name').first().or(player).first().click({ button: 'right' });
    await card(it.page).locator('.scouting-edit-btn').first().click();
    await expect(box(it.page, 'Team')).toBeVisible();
    return it;
}

test('S9 bad: a fact somebody else types while the card is open survives a Tab through it', async ({ browser }) => {
    await put('settings/show', { s: await season() });
    const it = await rosterCard(browser);
    const second = await rosterCard(browser, it.page.context());
    await typed(second.page, 'Team', 'XYZ');
    const players = async () => JSON.stringify(Object.values(await collection('players')).filter(p => JSON.stringify(p).includes('XYZ')));
    const was = await players();
    expect(was).not.toBe('[]');
    await it.page.waitForTimeout(3000);
    const shown = await box(it.page, 'Team').inputValue();
    await through(it.page, 'Tab');
    expect.soft(shown).toBe('XYZ');
    expect(await players()).toBe(was);
});
