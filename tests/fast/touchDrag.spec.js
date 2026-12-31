import { test } from '@playwright/test';
import { dragTo, expect, openWarm } from './helpers';

/**
 * A roster drag with a FINGER.
 *
 * Every other drag in the suite goes through `page.mouse`, and @dnd-kit's
 * TouchSensor is a different code path from MouseSensor — delay-activated
 * (200ms, 8px tolerance) rather than distance-activated, so that a quick swipe
 * scrolls the chart instead of carrying a player off. The drag-and-drop was
 * rewritten on dnd-kit precisely for touch, and nothing automated had ever
 * exercised that half.
 *
 * Playwright's touchscreen only taps, so the gesture is dispatched over CDP:
 * press, HOLD past the activation delay, move, lift.
 */
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test('roster: a finger can drag a player, and a quick swipe still scrolls', async ({ page }) => {
    await openWarm(page, 'roster');
    await page.waitForSelector('.roster-grid', { timeout: 45_000 });

    const cdp = await page.context().newCDPSession(page);
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x: Math.round(x), y: Math.round(y), radiusX: 12, radiusY: 12, force: 1 }],
    });
    async function fingerDrag(from, to, { hold = 350, steps = 14 } = {}) {
        await touch('touchStart', from.x, from.y);
        await page.waitForTimeout(hold);
        for (let i = 1; i <= steps; i += 1) {
            await touch('touchMove', from.x + (to.x - from.x) * (i / steps), from.y + (to.y - from.y) * (i / steps));
            await page.waitForTimeout(40);
        }
        await page.waitForTimeout(200);
        await touch('touchEnd', to.x, to.y);
        await page.waitForTimeout(1_200);
    }

    const onRoster = () => page.evaluate(() => {
        const cuts = new Set(document.querySelectorAll('.roster-cuts-list .rv-slot-name'));
        return [...document.querySelectorAll('.rv-slot-name')].filter(e => !cuts.has(e)).map(e => e.textContent.trim());
    });

    // Two filled slots fully on screen on BOTH axes — the depth chart scrolls
    // sideways, so the first empty slot in DOM order sits off the side of a
    // 390px display, and dragging to a coordinate that is not on the screen
    // proves nothing.
    const visible = await page.evaluate(() => [...document.querySelectorAll('.rv-slot')]
        .map((el, i) => ({ el, i }))
        .filter(({ el }) => {
            if (!el.querySelector('.rv-slot-name') || el.closest('.roster-cuts') || el.closest('.roster-ir')) return false;
            const r = el.getBoundingClientRect();
            return r.top > 0 && r.bottom < window.innerHeight && r.left > 0 && r.right < window.innerWidth;
        })
        .map(({ i }) => i));
    expect(visible.length, 'fewer than two slots fully visible at this width').toBeGreaterThanOrEqual(2);

    const nameAt = (i) => page.locator('.rv-slot').nth(i).locator('.rv-slot-name').innerText().then(t => t.trim());
    const centre = (i) => page.locator('.rv-slot').nth(i)
        .evaluate(el => { const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });

    const before = await onRoster();
    const aName = await nameAt(visible[0]);
    const bName = await nameAt(visible[1]);

    await fingerDrag(await centre(visible[0]), await centre(visible[1]));

    const aAfter = await nameAt(visible[0]);
    const bAfter = await nameAt(visible[1]);
    expect(`${aAfter}|${bAfter}`, 'a finger drag changed nothing').not.toBe(`${aName}|${bName}`);
    expect(await onRoster(), 'a drag must move a player, not add or lose one').toHaveLength(before.length);

    // A quick swipe is how the chart is scrolled; it must not carry anybody.
    const stillThere = await nameAt(visible[0]);
    const c = await centre(visible[0]);
    await fingerDrag(c, { x: c.x, y: c.y - 220 }, { hold: 60, steps: 6 });
    expect(await onRoster(), 'a quick swipe dragged a player instead of scrolling').toContain(stillThere);
});

// A drag to the chart's edge scrolls it sideways, and near that edge it scrolls back under the next one.
const home = page => page.locator('.roster-main').first().evaluate((e) => { e.scrollLeft = 0; });

/** The one a finger could not reach: an empty spot with a filled one after it. Also zoomed out. */
for (const out of [0, 2]) test(`roster: a finger drops a player into the empty spot before them, zoomed out ${out}`, async ({ page }) => {
    await openWarm(page, 'roster');
    const grid = page.locator('.roster-grid').first();
    await expect(grid.locator('.rv-slot.filled').first()).toBeVisible({ timeout: 45_000 });
    const cells = grid.locator('.rv-pos-cell').first().locator('xpath=following-sibling::div[1]').locator('.rv-slot');
    const nameIn = async n => ((await cells.nth(n).locator('.rv-slot-name').count())
        ? (await cells.nth(n).locator('.rv-slot-name').innerText()).trim() : '');
    const second = await nameIn(1);
    expect(second, 'the row has two players').not.toBe('');

    for (let i = 0; i < out; i += 1) await page.locator('.rv-ctrl-btn', { hasText: '−' }).first().click();

    // The spot is emptied by mouse on a wide screen; the drop under test is the finger's.
    await page.setViewportSize({ width: 1600, height: 1000 });
    await dragTo(page, cells.nth(0), page.locator('.roster-cuts').first());
    await expect.poll(() => nameIn(0)).toBe('');
    await page.setViewportSize({ width: 390, height: 844 });

    await home(page);
    await cells.nth(1).evaluate(el => el.scrollIntoView({ block: 'center', inline: 'nearest' }));
    await page.waitForTimeout(300);
    const centre = async (n) => {
        const b = await cells.nth(n).boundingBox();
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    };
    const from = await centre(1);
    const to = await centre(0);
    expect(to.x, 'the empty spot is on screen').toBeGreaterThan(0);

    const cdp = await page.context().newCDPSession(page);
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x: Math.round(x), y: Math.round(y), radiusX: 12, radiusY: 12, force: 1 }],
    });
    await touch('touchStart', from.x, from.y);
    await page.waitForTimeout(350);
    for (let i = 1; i <= 14; i += 1) {
        await touch('touchMove', from.x + (to.x - from.x) * (i / 14), from.y + (to.y - from.y) * (i / 14));
        await page.waitForTimeout(40);
    }
    await page.waitForTimeout(200);
    await touch('touchEnd', to.x, to.y);
    await expect.poll(() => nameIn(0)).toBe(second);
    expect(await nameIn(1)).toBe('');
});

/** A card in the Cut Panel is as wide as the panel: the carried one must be too, or the finger is beside it. */
for (const out of [0, 2]) test(`roster: a finger takes a player from the Cut Panel into the empty first spot, zoomed out ${out}`, async ({ page }) => {
    await openWarm(page, 'roster');
    const grid = page.locator('.roster-grid').first();
    await expect(grid.locator('.rv-slot.filled').first()).toBeVisible({ timeout: 45_000 });
    const spot = grid.locator('.rv-pos-cell').first().locator('xpath=following-sibling::div[1]').locator('.rv-slot').first();
    const cuts = page.locator('.roster-cuts').first();
    const name = (await spot.locator('.rv-slot-name').innerText()).trim();
    for (let i = 0; i < out; i += 1) await page.locator('.rv-ctrl-btn', { hasText: '−' }).first().click();

    await page.setViewportSize({ width: 1600, height: 1000 });
    await dragTo(page, spot, cuts);
    await expect(spot.locator('.rv-slot-name')).toHaveCount(0);
    // Tall, so that the chart and the Cut Panel below it are both on screen and nothing scrolls.
    await page.setViewportSize({ width: 390, height: 2600 });
    await page.waitForTimeout(500);

    await home(page);
    const card = cuts.locator('.rv-slot.filled', { hasText: name });
    const source = await card.boundingBox();
    const target = await spot.boundingBox();
    const from = { x: source.x + source.width / 2, y: source.y + source.height / 2 };
    const to = { x: target.x + target.width / 2, y: target.y + target.height / 2 };
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x: Math.round(x), y: Math.round(y), radiusX: 12, radiusY: 12, force: 1 }],
    });
    await touch('touchStart', from.x, from.y);
    await page.waitForTimeout(350);
    for (let i = 1; i <= 14; i += 1) {
        await touch('touchMove', from.x + (to.x - from.x) * (i / 14), from.y + (to.y - from.y) * (i / 14));
        await page.waitForTimeout(40);
    }
    await page.waitForTimeout(200);
    const carried = await page.locator('.rv-drag-overlay').boundingBox();
    // The carried card is drawn 1.05 times the size.
    expect(carried.width / source.width).toBeCloseTo(1.05, 1);
    await touch('touchEnd', to.x, to.y);
    await expect.poll(async () => ((await spot.locator('.rv-slot-name').count())
        ? (await spot.locator('.rv-slot-name').innerText()).trim() : '')).toBe(name);
});
