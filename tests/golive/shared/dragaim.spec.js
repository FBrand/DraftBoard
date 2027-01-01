/**
 * Every target of the Scouting board and ranking list, with a card in the hand: what lights up is
 * under the pointer. Row S4 of tests/golive/INVENTORY.md. Nothing is dropped.
 */
import { collection, patch, put } from '../../shared/emulator.mjs';
import { test, expect, open } from '../../shared/harness';
import { more, pickBoard } from '../../support/header';

const ME = 'second@example.com';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];

/** A board of one's own, copied from the consensus, everything on screen. */
async function board(browser) {
    await put('settings/show', { s: await season() });
    const it = await open(browser, { view: 'scouting', email: ME });
    await it.page.setViewportSize({ width: 2400, height: 2600 });
    await more(it.page, 'New Board');
    await it.page.getByLabel('Board Name').fill('Aim');
    await it.page.getByLabel('Start From').selectOption('b_consensus_s_2026');
    await it.page.getByRole('button', { name: 'Create Board', exact: true }).click();
    await expect(it.page.locator('.new-board')).toHaveCount(0, { timeout: 30_000 });
    await it.page.waitForTimeout(3000);
    return it;
}

/** Takes `source` by its middle and visits the middle of every target; says where the light was elsewhere. */
async function sweep(page, source, targets, lit) {
    /* A card held in the outer fifth of a list that scrolls makes it move under the pointer: not aimed there. */
    const [top, bottom] = await source.evaluate((el) => {
        let box = el.parentElement;
        while (box && !(box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
        if (!box) return [0, innerHeight - 40];
        const r = box.getBoundingClientRect();
        return [r.top + r.height * 0.2, Math.min(r.bottom - r.height * 0.2, innerHeight - 40)];
    });
    const boxes = await page.locator(targets).evaluateAll(els => els.map((el) => {
        const r = el.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height, text: el.innerText.replace(/\s+/g, ' ').slice(0, 30) };
    }).filter(b => b.w > 0 && b.x < innerWidth));
    const reached = boxes.filter(b => b.y > top && b.y < bottom);
    const s = await source.boundingBox();
    await page.mouse.move(s.x + s.width / 2, s.y + s.height / 2);
    await page.mouse.down();
    await page.mouse.move(s.x + s.width / 2 + 12, s.y + s.height / 2 + 12, { steps: 4 });
    const missed = [];
    for (const b of reached) {
        await page.mouse.move(b.x, b.y, { steps: 3 });
        await page.waitForTimeout(50);
        const on = await page.locator(lit).evaluateAll((els, p) => els.map((el) => {
            const r = el.getBoundingClientRect();
            return { inside: p.x >= r.x && p.x <= r.right && p.y >= r.y && p.y <= r.bottom, text: el.innerText.replace(/\s+/g, ' ').slice(0, 30) };
        }), b);
        /* The card in the hand lies over its own place: pointing back at it may light nothing. */
        if (!on.some(o => o.inside)) missed.push(`at "${b.text || 'empty'}" (${Math.round(b.x)},${Math.round(b.y)}) lit: ${on.map(o => o.text || 'empty').join(' + ') || 'nothing'}`);
    }
    await page.keyboard.press('Escape');
    await page.mouse.up();
    return { visited: reached.length, missed };
}

/* The board is dragged on the draft screen, by its owner, on a draft of their own. */
test('D10 bad: on the draft board, every cell and card pointed at is the one that lights up', { tag: ['@SPECS:player-card', '@GUIDE:player-card', '@SPECS:ranking', '@GUIDE:ranking', '@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
    test.setTimeout(10 * 60_000);
    await put('settings/show', { s: await season() });
    const { page, uid } = await open(browser, { email: 'dan@example.com' });
    await page.setViewportSize({ width: 2400, height: 2600 });
    await patch('boards/b_2026_dan', { o: uid });
    await more(page, 'Run private Draft');
    await pickBoard(page, 'Dan');
    await more(page, /Edit Board/);
    await page.getByRole('button', { name: /Full Board/ }).click();
    const cards = page.locator('.board-draggable');
    await expect(cards.first()).toBeVisible({ timeout: 45_000 });
    const found = await sweep(page, cards.first(), '.slot-cell, .board-draggable', '.board-cell-over, .board-card-over');
    console.log(`board: ${found.missed.length} of ${found.visited} targets missed`);
    expect(found.visited).toBeGreaterThan(20);
    expect(found.missed.slice(0, 15), `${found.missed.length} of ${found.visited}`).toEqual([]);
});

test('S4 bad: in the ranking list, every row pointed at is the one that lights up', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:ranking', '@GUIDE:ranking', '@SPECS:chart-rows', '@GUIDE:chart-rows', '@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
    test.setTimeout(10 * 60_000);
    const { page } = await board(browser);
    const rows = page.locator('.scouting-rank-list .scouting-rank-row');
    await expect(rows.first()).toBeVisible({ timeout: 45_000 });
    const found = await sweep(page, rows.first(), '.scouting-rank-list .scouting-rank-row', '.scouting-rank-row.drag-over');
    console.log(`list: ${found.missed.length} of ${found.visited} targets missed`);
    expect(found.visited).toBeGreaterThan(10);
    expect(found.missed.slice(0, 15), `${found.missed.length} of ${found.visited}`).toEqual([]);
});
