/**
 * The spot under the pointer lights up and takes the player, however the card is held. Rows F3 of
 * tests/golive/INVENTORY.md. Nothing here aims around the app: what a person would do is what is done.
 */
import { collection, put } from '../../shared/emulator.mjs';
import { test, expect, open } from '../../shared/harness';

const ME = 'second@example.com';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];

for (const [stage, view, title] of [['rosterState', 'roster', 'Roster'], ['fa_state_v1', 'fa', 'Free Agency']]) {
    test.describe(`${title}: the spot under the pointer`, () => {
        async function chart(browser) {
            const s = await season();
            await put('settings/show', { s });
            const it = await open(browser, { view, email: ME });
            await it.page.setViewportSize({ width: 2400, height: 2600 });
            await expect(it.page.locator('.roster-grid .rv-slot.filled').first()).toBeVisible({ timeout: 45_000 });
            const grid = it.page.locator('.roster-grid').first();
            const tight = grid.locator('.rv-pos-label', { hasText: /^TE$/ });
            const n = (await grid.locator('.rv-pos-label').allInnerTexts()).indexOf(await tight.innerText());
            const cells = grid.locator('.rv-pos-cell').nth(n).locator('xpath=following-sibling::div[1]').locator('.rv-slot');
            const names = async () => (await cells.allInnerTexts()).map(t => t.split('\n')[0].replace('+', '').trim());
            const cuts = it.page.locator('.roster-cuts');
            return { ...it, grid, n, cells, names, cuts };
        }
        const box = l => l.evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
        /** Takes hold at `held` of the card's width, puts the pointer on the middle of the target, and says what is lit. */
        async function hold(page, source, target, held) {
            const s = await box(source), t = await box(target);
            await page.mouse.move(s.x + s.w * held, s.y + s.h / 2);
            await page.mouse.down();
            await page.waitForTimeout(60);
            await page.mouse.move(t.x + t.w / 2, t.y + t.h / 2, { steps: 16 });
            await page.waitForTimeout(300);
            return page.locator('.drag-over').evaluateAll(els => els.map(el => el.getBoundingClientRect().x));
        }
        const drop = async (page) => { await page.mouse.up(); await page.waitForTimeout(1500); };

        for (const [grip, held] of [['by its middle', 0.5], ['near its left edge', 0.05]]) {
            test(`bad: back into the gap between two players, held ${grip}`, { tag: ['@SPECS:chart-drag', '@GUIDE:chart-drag'] }, async ({ browser }) => {
                const it = await chart(browser);
                const before = await it.names();
                expect(before.slice(0, 3).every(Boolean), 'the row has three players').toBe(true);
                /* Out to the Cut Panel by the left edge, onto a panel wide enough to take it. */
                await hold(it.page, it.cells.nth(1), it.cuts, 0.5);
                await drop(it.page);
                await expect.poll(async () => (await it.names())[1]).toBe('');
                const spot = it.cells.nth(1);
                const lit = await hold(it.page, it.cuts.locator('.rv-slot.filled', { hasText: before[1] }), spot, held);
                const at = (await box(spot)).x;
                await drop(it.page);
                expect.soft(lit, 'what lights up is the spot under the pointer').toEqual([at]);
                await expect.poll(it.names).toEqual(before);
            });

            /* The first spot borders the position label, which takes whole rows and no player. */
            test(`bad: into the empty first spot of a row, held ${grip}`, { tag: ['@SPECS:chart-drag', '@GUIDE:chart-drag', '@SPECS:chart-rows', '@GUIDE:chart-rows'] }, async ({ browser }) => {
                const it = await chart(browser);
                const before = await it.names();
                await hold(it.page, it.cells.nth(0), it.cuts, 0.5);
                await drop(it.page);
                await expect.poll(async () => (await it.names())[0]).toBe('');
                const spot = it.cells.nth(0);
                const lit = await hold(it.page, it.cuts.locator('.rv-slot.filled', { hasText: before[0] }), spot, held);
                const at = (await box(spot)).x;
                await drop(it.page);
                expect.soft(lit, 'what lights up is the spot under the pointer').toEqual([at]);
                await expect.poll(it.names).toEqual(before);
            });

            test(`bad: onto the empty spot at the end of a row, held ${grip}`, { tag: ['@SPECS:chart-drag', '@GUIDE:chart-drag', '@SPECS:chart-rows', '@GUIDE:chart-rows'] }, async ({ browser }) => {
                const it = await chart(browser);
                await it.grid.locator('.rv-pos-cell').nth(it.n).locator('.rv-pos-ctrl button', { hasText: '+' }).click();
                const count = (await it.names()).length;
                await expect.poll(async () => (await it.names()).at(-1)).toBe('');
                const before = await it.names();
                const spot = it.cells.nth(count - 1);
                const lit = await hold(it.page, it.cells.nth(0), spot, held);
                const at = (await box(spot)).x;
                await drop(it.page);
                expect.soft(lit, 'what lights up is the spot under the pointer').toEqual([at]);
                await expect.poll(it.names).toEqual(['', ...before.slice(1, -1), before[0]]);
            });
        }
    });
}
