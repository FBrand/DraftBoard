import { collection, patch, putAll } from './emulator.mjs';
import { test, expect, open } from './harness';
import { boardOption, pickBoard } from '../support/header';

/** Keeps every different thing the board shows from now on. */
const record = page => page.evaluate(() => {
    const grid = () => document.querySelector('.board-grid').innerText;
    window.shown = [grid()];
    new MutationObserver(() => { if (window.shown.at(-1) !== grid()) window.shown.push(grid()); })
        .observe(document.body, { childList: true, subtree: true, characterData: true });
});
const shown = page => page.evaluate(() => window.shown.length);

async function onDraft(browser) {
    const { page, traces } = await open(browser);
    await expect(page.locator('.board-grid [class*=card]').first()).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => traces.some(t => /\[trace\] (read|snapshot) boards\/b_consensus\S*\/entries/.test(t))).toBe(true);
    await page.waitForTimeout(2000);
    return page;
}

// X (L): a viewer's screen following live.
test('a viewer sees the board on screen change as the experts change it, fetched once a visit', async ({ browser }) => {
    const { page, traces } = await open(browser);
    for (const view of ['draft', 'udfa']) {
        traces.length = 0;
        await page.goto(`/?view=${view}`);
        await expect(page.locator('.board-grid')).toBeVisible({ timeout: 30_000 });
        await page.waitForTimeout(3000);
        expect(fetches(traces, 'b_consensus'), view).toBe(1);
    }
    // Away and back: the board is fetched again, once.
    await pickBoard(page, 'Dan');
    await page.waitForTimeout(2000);
    traces.length = 0;
    await pickBoard(page, 'Consensus');
    await page.waitForTimeout(2000);
    expect(fetches(traces, 'b_consensus'), 'back again').toBe(1);

    // Back on the draft, to watch the experts change it.
    await page.goto('/?view=draft');
    await expect(page.locator('.board-grid [class*=card]').first()).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(2000);
    const [board] = Object.keys(await collection('boards')).filter(id => id.startsWith('b_consensus'));
    // Kept by us and never ranked, so the board shows him, at the bottom.
    const [id] = Object.entries(await collection('players')).find(([, p]) => p.n === 'Jaydn Ott');
    const entry = (await collection(`boards/${board}/entries`))[id];
    await record(page);
    await patch(`boards/${board}/entries/${id}`, { ...entry, r: 1, i: 1 });
    await expect.poll(() => shown(page), { timeout: 30_000 }).toBe(2);
});

test('a first board switch goes from one board to the other, with nothing between', async ({ browser }) => {
    const page = await onDraft(browser);
    await record(page);
    await pickBoard(page, 'Dan');
    await expect.poll(() => shown(page)).toBeGreaterThan(1);
    await page.waitForTimeout(1500);
    expect(await shown(page)).toBe(2);
});

const fetches = (traces, board) => traces.filter(t => new RegExp(`^\\[trace\\] (read|snapshot) boards/${board}\\S*/entries `).test(t)).length;

for (const email of ['lead@example.com']) {
    test(`a visit fetches the board on screen once, for an expert`, async ({ browser }) => {
        const { page, traces } = await open(browser, { email });
        for (const view of ['draft', 'udfa']) {
            traces.length = 0;
            await page.goto(`/?view=${view}`);
            await expect(page.locator('.board-grid')).toBeVisible({ timeout: 30_000 });
            await page.waitForTimeout(3000);
            expect(fetches(traces, 'b_consensus'), view).toBe(1);
        }
        // Away and back: the board is fetched again, once.
        await pickBoard(page, 'Dan');
        await page.waitForTimeout(2000);
        traces.length = 0;
        await pickBoard(page, 'Consensus');
        await page.waitForTimeout(2000);
        expect(fetches(traces, 'b_consensus'), 'back again').toBe(1);
    });
}

test('a board taken out of a viewer\'s sight raises no alarm', async ({ browser }) => {
    const page = await onDraft(browser);
    await pickBoard(page, 'Dan');
    await page.waitForTimeout(1500);
    const [dan] = Object.entries(await collection('boards')).find(([, b]) => b.l === 'Dan');
    await patch(`boards/${dan}`, { v: 'private' });
    await expect(boardOption(page, 'Dan')).toHaveCount(0, { timeout: 30_000 });
    await page.waitForTimeout(3000);
    await expect(page.getByText(/could not (read|load|reach)/i)).toHaveCount(0);
});

test('a card opened right after the start has the board\'s rank', async ({ browser }) => {
    // Nobody taken, so the ranked players are on the board.
    const players = Object.entries(await collection('players')).filter(([, p]) => p.y === 2026);
    await putAll(players.map(([id, p]) => [`players/${id}`,
        Object.fromEntries(Object.entries(p).filter(([k]) => !['k', 't', 'u', 'd'].includes(k)))]));
    const { page } = await open(browser);
    // A right click opens the card; a left one would draft.
    await page.locator('.left-panel .player-card', { hasText: 'Fernando Mendoza' }).first().click({ button: 'right' });
    for (const label of ['Total Rank', 'Position Rank']) {
        await expect(page.locator('.scouting-readonly-field', { hasText: label }).locator('.scouting-readonly-value')).toHaveText('1');
    }
});
