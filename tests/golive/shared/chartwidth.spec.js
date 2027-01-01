/**
 * The reserve column at the widths people have: every spot in it can be brought into view and
 * pointed at, and what lights up is under the pointer. Nothing is dropped.
 */
import { collection, put } from '../../shared/emulator.mjs';
import { test, expect, open } from '../../shared/harness';

const ME = 'second@example.com';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];

for (const [width, height] of [[1280, 720], [1440, 900], [1920, 1080]]) {
    test(`F3 bad: at ${width}x${height} every reserve spot of the Roster can be reached and takes the drop aimed at it`, { tag: ['@SPECS:chart-drag', '@GUIDE:chart-drag'] }, async ({ browser }) => {
        test.setTimeout(10 * 60_000);
        await put('settings/show', { s: await season() });
        const { page } = await open(browser, { view: 'roster', email: ME });
        await page.setViewportSize({ width, height });
        const grid = page.locator('.roster-grid').first();
        await expect(grid.locator('.rv-pos-cell').first()).toBeVisible({ timeout: 45_000 });
        await page.waitForTimeout(3000);
        const source = grid.locator('.rv-slot:not(.empty-square)').first();
        /* The reserve column is the third one after each position label. */
        const reserve = grid.locator('xpath=.//*[contains(@class,"rv-pos-cell")]/following-sibling::div[3]').locator('.rv-slot');
        const spots = await reserve.count();
        expect(spots).toBeGreaterThan(5);
        const unreachable = [];
        const missed = [];
        for (let n = 0; n < spots; n += 1) {
            /* First with empty hands: is the spot itself on top where it stands? */
            const spot = reserve.nth(n);
            await spot.evaluate(e => e.scrollIntoView({ block: 'center', inline: 'center' }));
            const cover = await spot.evaluate((e) => {
                const r = e.getBoundingClientRect();
                const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
                return top && (e === top || e.contains(top)) ? null : top?.closest('[class]')?.className ?? 'off screen';
            });
            if (cover) unreachable.push(`spot ${n} is covered by ${cover}`);
            await source.scrollIntoViewIfNeeded();
            const s = await source.boundingBox();
            await page.mouse.move(s.x + s.width / 2, s.y + s.height / 2);
            await page.mouse.down();
            await page.mouse.move(s.x + s.width / 2 + 12, s.y + s.height / 2 + 12, { steps: 4 });
            await spot.evaluate(e => e.scrollIntoView({ block: 'center', inline: 'center' }));
            const b = await spot.boundingBox();
            const x = b.x + b.width / 2;
            const y = b.y + b.height / 2;
            await page.mouse.move(x, y, { steps: 4 });
            await page.waitForTimeout(100);
            const lit = await page.locator('.drag-over').evaluateAll((els, p) => els.map((el) => {
                const r = el.getBoundingClientRect();
                return p.x >= r.x && p.x <= r.right && p.y >= r.y && p.y <= r.bottom;
            }), { x, y });
            if (!lit.includes(true)) missed.push(`spot ${n} at ${Math.round(x)},${Math.round(y)}: ${lit.length ? 'another lights' : 'nothing lights'}`);
            await page.keyboard.press('Escape');
            await page.mouse.up();
        }
        console.log(`${width}: ${spots} spots, ${unreachable.length} covered, ${missed.length} missed`);
        expect.soft(unreachable.slice(0, 8), `${unreachable.length} of ${spots} covered`).toEqual([]);
        expect(missed.slice(0, 8), `${missed.length} of ${spots} missed`).toEqual([]);
    });
}
