import { test } from '@playwright/test';
import { dragTo, expect, openWarm } from './helpers';

test.use({ viewport: { width: 1440, height: 900 } });

const names = cells => cells.evaluateAll(els => els.map(e => e.querySelector('.rv-slot-name')?.textContent.trim() ?? ''));

// A drag to the chart's edge scrolls it sideways, and near that edge it scrolls back under the next one.
const home = page => page.locator('.roster-main').first().evaluate((e) => { e.scrollLeft = 0; });

test('roster: the spot under the pointer takes the player, and no hidden one', async ({ page, isMobile }) => {
    test.skip(isMobile, 'a mouse; touchDrag.spec has the finger');
    await openWarm(page, 'roster', { full: true });
    const grid = page.locator('.roster-grid').first();
    await expect(grid.locator('.rv-slot.filled').first()).toBeVisible({ timeout: 45_000 });
    /* The 53-man spots of the first row. */
    const cells = grid.locator('.rv-pos-cell').first().locator('xpath=following-sibling::div[1]').locator('.rv-slot');
    const cuts = page.locator('.roster-cuts').first();
    const before = await names(cells);
    expect(before.slice(0, 2).every(Boolean), 'the row has two players').toBe(true);

    for (const [what, n] of [['the gap after a player', 1], ['the empty first spot', 0]]) {
        await test.step(what, async () => {
            await dragTo(page, cells.nth(n), cuts);
            await expect.poll(async () => (await names(cells))[n]).toBe('');
            await home(page);
            await dragTo(page, cuts.locator('.rv-slot.filled', { hasText: before[n] }), cells.nth(n));
            await expect.poll(() => names(cells)).toEqual(before);
        });
    }

    await test.step('the Cut Panel, where a spot scrolled out of sight lies', async () => {
        await home(page);
        const point = await page.evaluate(() => {
            const panel = document.querySelector('.roster-cuts').getBoundingClientRect();
            return [...document.querySelectorAll('.roster-grid .rv-slot.filled')]
                .map(el => el.getBoundingClientRect())
                .map(r => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 }))
                .find(p => p.x > panel.x && p.x < panel.right && p.y > panel.y && p.y < panel.bottom) ?? null;
        });
        expect(point, 'a filled spot lies hidden behind the panel').not.toBeNull();
        const all = await names(grid.locator('.rv-slot'));
        const from = await cells.nth(0).boundingBox();
        await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
        await page.mouse.down();
        await page.mouse.move(from.x + from.width / 2 + 12, from.y + from.height / 2 + 12, { steps: 4 });
        await page.mouse.move(point.x, point.y, { steps: 8 });
        await page.waitForTimeout(150);
        await page.mouse.up();
        await expect(cuts).toContainText(before[0]);
        expect(await names(grid.locator('.rv-slot'))).toEqual(all.map(name => (name === before[0] ? '' : name)));
    });
});
