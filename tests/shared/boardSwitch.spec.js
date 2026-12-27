import { collection, patch } from './emulator.mjs';
import { test, expect, open } from './harness';
import { pickBoard } from '../support/header';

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

test('a viewer sees the board on screen change as the experts change it', async ({ browser }) => {
    const page = await onDraft(browser);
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
