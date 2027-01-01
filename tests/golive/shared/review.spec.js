/** The review step of Add Players: rows R1 to R5 of tests/golive/INVENTORY.md (SPEC §4). */
import { collection, put } from '../../shared/emulator.mjs';
import { test, expect, open, loaded } from '../../shared/harness';
import { more } from '../../support/header';

const ME = 'second@example.com';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const rows = page => page.locator('.scouting-rank-list .scouting-rank-row');
const modal = page => page.locator('.modal-content.add-prospects');
const items = page => modal(page).locator('.ap-item');
const who = (page, n = 0) => items(page).nth(n).getByRole('listbox', { name: 'Who is this' });
const add = page => modal(page).getByRole('button', { name: /^Add \d+ to board/ });
const back = page => modal(page).getByRole('button', { name: 'Back', exact: true });
const count = async () => Object.keys(await collection('players')).length;
const called = async name => Object.entries(await collection('players')).filter(([, p]) => p.n === name);

/** A board of one's own, and lines typed into Add Players, up to the review. */
async function review(browser, ...lines) {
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
    const size = await count();
    await it.page.getByRole('button', { name: '+ Add Players' }).click();
    for (const [n, [name, position, school]] of lines.entries()) {
        await modal(it.page).getByPlaceholder('Player name').nth(n).fill(name);
        await modal(it.page).getByPlaceholder('e.g. EDGE').nth(n).fill(position);
        await modal(it.page).getByPlaceholder('e.g. Georgia').nth(n).fill(school);
    }
    await modal(it.page).getByRole('button', { name: /^Review/ }).click();
    await expect(items(it.page)).toHaveCount(lines.length);
    return { ...it, size };
}
/* Nearly a player who is there, so that there is something to decide. */
const NEAR = ['Fernando Mendozza', 'QB', 'Indiana'];
const NEW = ['Ansel Quimby', 'QB', 'Nowhere State'];
const done = async (page) => {
    await add(page).click();
    await expect(modal(page)).toHaveCount(0, { timeout: 30_000 });
    await page.waitForTimeout(4000);
};
const candidate = page => who(page).getByRole('option', { name: /Fernando Mendoza/ }).first();
const fresh = page => who(page).getByRole('option', { name: 'New player' });

test.describe('R1 pick a match', () => {
    test('R1 happy: the chosen player is taken, nobody new is made', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:add-players', '@GUIDE:add-players'] }, async ({ browser }) => {
        const it = await review(browser, NEAR);
        await candidate(it.page).click();
        await done(it.page);
        expect(await count()).toBe(it.size);
        expect(await called('Fernando Mendozza')).toEqual([]);
    });
    test('R1 bad: while it is undecided nothing can be added', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:add-players', '@GUIDE:add-players'] }, async ({ browser }) => {
        const it = await review(browser, NEAR);
        await expect(add(it.page)).toBeDisabled();
        expect(await count()).toBe(it.size);
    });
    test('R1 bad: decided and then cancelled, nothing is written', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:add-players', '@GUIDE:add-players'] }, async ({ browser }) => {
        const it = await review(browser, NEAR);
        await candidate(it.page).click();
        await modal(it.page).locator('.close-button').click();
        await it.page.waitForTimeout(4000);
        expect(await count()).toBe(it.size);
    });
});

test.describe('R2 new player', () => {
    test('R2 happy: "New player" makes a record of its own beside the one it resembles', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:add-players', '@GUIDE:add-players'] }, async ({ browser }) => {
        const it = await review(browser, NEAR);
        await fresh(it.page).click();
        await done(it.page);
        await expect.poll(async () => (await called('Fernando Mendozza')).length).toBe(1);
        expect(await called('Fernando Mendoza')).toHaveLength(1);
    });
    test('R2 bad: a namesake from another school, taken as new, leaves the first one as he was', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:add-players', '@GUIDE:add-players'] }, async ({ browser }) => {
        const [[id, was]] = await called('Fernando Mendoza');
        const it = await review(browser, ['Fernando Mendoza', 'QB', 'Nowhere State']);
        await fresh(it.page).click();
        await done(it.page);
        const both = await called('Fernando Mendoza');
        expect(both).toHaveLength(2);
        expect(both.find(([i]) => i === id)[1]).toEqual(was);
    });
    test('R2 bad: back to typing and forward again, nothing is written and the line is as typed', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:add-players', '@GUIDE:add-players'] }, async ({ browser }) => {
        const it = await review(browser, NEAR);
        await fresh(it.page).click();
        await back(it.page).click();
        await expect(modal(it.page).getByPlaceholder('Player name').first()).toHaveValue('Fernando Mendozza');
        await modal(it.page).getByRole('button', { name: /^Review/ }).click();
        await expect(items(it.page)).toHaveCount(1);
        expect(await count()).toBe(it.size);
    });
});

test.describe('R3 a match\'s card', () => {
    const show = page => who(page).getByRole('button', { name: 'Card', exact: true }).first().click();
    test('R3 happy: it opens over the review and names the player', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:add-players', '@GUIDE:add-players'] }, async ({ browser }) => {
        const it = await review(browser, NEAR);
        await show(it.page);
        /* A second window over the review's, about him. */
        await expect(it.page.getByText(/s Evaluation/)).toBeVisible();
        await expect(it.page.locator('body')).toContainText('Position Rank');
    });
    test('R3 bad: closed with Escape, the review and what was chosen stay', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:add-players', '@GUIDE:add-players'] }, async ({ browser }) => {
        const it = await review(browser, NEAR);
        await candidate(it.page).click();
        await show(it.page);
        await expect(it.page.getByText(/s Evaluation/)).toBeVisible();
        await it.page.keyboard.press('Escape');
        await expect(it.page.getByText(/s Evaluation/)).toHaveCount(0);
        await expect(items(it.page)).toHaveCount(1);
        await expect(candidate(it.page)).toHaveAttribute('aria-selected', 'true');
    });
    test('R3 bad: looking at the card decides nothing', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:add-players', '@GUIDE:add-players'] }, async ({ browser }) => {
        const it = await review(browser, NEAR);
        await show(it.page);
        await it.page.keyboard.press('Escape');
        await expect(add(it.page)).toBeDisabled();
    });
});

test.describe('R4 leave a line out', () => {
    const out = (page, n) => items(page).nth(n).getByTitle('Remove this player').click();
    test('R4 happy: the line left out is not added, the other is', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:add-players', '@GUIDE:add-players'] }, async ({ browser }) => {
        const it = await review(browser, NEW, ['Berta Zumthor', 'WR', 'Elsewhere']);
        await out(it.page, 1);
        await done(it.page);
        await expect.poll(async () => (await called('Ansel Quimby')).length).toBe(1);
        expect(await called('Berta Zumthor')).toEqual([]);
    });
    test('R4 bad: with every line left out nothing can be added', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:add-players', '@GUIDE:add-players'] }, async ({ browser }) => {
        const it = await review(browser, NEW);
        await out(it.page, 0);
        await expect(add(it.page).or(modal(it.page).getByRole('button', { name: /^Add 0/ }))).toBeDisabled();
        expect(await count()).toBe(it.size);
    });
    test('R4 bad: back and forth, a line left out stays out', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:add-players', '@GUIDE:add-players'] }, async ({ browser }) => {
        const it = await review(browser, NEW, ['Berta Zumthor', 'WR', 'Elsewhere']);
        await out(it.page, 1);
        await back(it.page).click();
        await modal(it.page).getByRole('button', { name: /^Review/ }).click();
        await expect(items(it.page)).toHaveCount(1);
    });
});

test.describe('R5 back and confirm', () => {
    test('R5 happy: what was changed in the review is what is added', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:add-players', '@GUIDE:add-players'] }, async ({ browser }) => {
        const it = await review(browser, NEW);
        await items(it.page).first().getByLabel('School', { exact: true }).fill('Changed State');
        await done(it.page);
        await expect.poll(async () => (await called('Ansel Quimby')).map(([, p]) => JSON.stringify(p)).join()).toContain('Changed State');
    });
    test('R5 bad: one line undecided holds back the whole list', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:add-players', '@GUIDE:add-players'] }, async ({ browser }) => {
        const it = await review(browser, NEW, NEAR);
        await expect(add(it.page)).toBeDisabled();
        expect(await count()).toBe(it.size);
    });
    test('R5 bad: two clicks on Add add the list once', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:add-players', '@GUIDE:add-players'] }, async ({ browser }) => {
        const it = await review(browser, NEW);
        await add(it.page).dblclick();
        await it.page.waitForTimeout(6000);
        expect(await called('Ansel Quimby')).toHaveLength(1);
    });
});

/* The card over the review has its own page around it. */
test.describe('R3b close a match\'s card', () => {
    const tags = { tag: ['@SPECS:player-card', '@GUIDE:player-card', '@SPECS:add-players', '@GUIDE:add-players'] };
    const shown = async browser => {
        const it = await review(browser, NEAR);
        await who(it.page).getByRole('button', { name: 'Card', exact: true }).first().click();
        await expect(it.page.getByText(/s Evaluation/)).toBeVisible();
        return it;
    };
    test('happy: a click beside the card closes it and the review stays', tags, async ({ browser }) => {
        const it = await shown(browser);
        await it.page.mouse.click(5, 700);
        await expect(it.page.getByText(/s Evaluation/)).toHaveCount(0);
        await expect(modal(it.page)).toBeVisible();
    });
    test('bad: a click on the card itself keeps it open', tags, async ({ browser }) => {
        const it = await shown(browser);
        await it.page.getByText(/s Evaluation/).click();
        await expect(it.page.getByText(/s Evaluation/)).toBeVisible();
    });
    test('bad: closing it adds nobody', tags, async ({ browser }) => {
        const it = await shown(browser);
        await it.page.mouse.click(5, 700);
        await it.page.waitForTimeout(3000);
        expect(await count()).toBe(it.size);
    });
});
