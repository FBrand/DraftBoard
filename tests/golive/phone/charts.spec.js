/**
 * The depth charts, the ranking and the windows by finger, where it differs from a mouse: rows F2, F3 and
 * S4 to S7 of tests/golive/INVENTORY.md. @dnd-kit's touch sensor is its own path (held 200ms), and on a
 * phone the target is often off the screen, the Cut Panel below the chart.
 */
import { collection, put } from '../../shared/emulator.mjs';
import { test, expect, open, loaded } from '../../shared/harness';

const ME = 'second@example.com';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];

async function expert(browser, view) {
    await put('settings/show', { s: await season() });
    const it = await open(browser, { view, email: ME });
    expect(await it.page.evaluate(() => navigator.maxTouchPoints), 'this must run with a touchscreen').toBeGreaterThan(0);
    await it.page.waitForTimeout(4000);
    return it;
}

/** A finger held on `source`, carried to `target` (at the screen's edge until it has scrolled into sight), lifted. */
async function fingerDrag(page, source, target, { hold = 400 } = {}) {
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {
        type, touchPoints: type === 'touchEnd' ? [] : [{ x: Math.round(x), y: Math.round(y), radiusX: 12, radiusY: 12, force: 1 }],
    });
    await source.evaluate(el => el.scrollIntoView({ block: 'center', inline: 'center' }));
    await page.waitForTimeout(300);
    const middle = async (locator) => { const b = await locator.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
    let at = await middle(source);
    await touch('touchStart', at.x, at.y);
    await page.waitForTimeout(hold);
    const move = async (to, steps = 8) => {
        const from = at;
        for (let i = 1; i <= steps; i += 1) {
            await touch('touchMove', from.x + (to.x - from.x) * (i / steps), from.y + (to.y - from.y) * (i / steps));
            await page.waitForTimeout(30);
        }
        at = to;
    };
    const { width, height } = page.viewportSize();
    /* Aimed as the eye does it: the carried card over the target, wherever on it the finger took hold. */
    const carried = page.locator('.rv-drag-overlay').first();
    for (let tries = 0; tries < 60; tries += 1) {
        const t = await middle(target);
        const c = await carried.count() ? await middle(carried) : at;
        const to = { x: t.x + at.x - c.x, y: t.y + at.y - c.y };
        const inside = { x: Math.min(Math.max(to.x, 12), width - 12), y: Math.min(Math.max(to.y, 12), height - 12) };
        if (Math.abs(inside.x - at.x) < 4 && Math.abs(inside.y - at.y) < 4 && t.x > 0 && t.x < width && t.y > 0 && t.y < height) break;
        await move(inside, 4);
        await page.waitForTimeout(250);
    }
    await page.waitForTimeout(300);
    await touch('touchEnd', at.x, at.y);
    await page.waitForTimeout(1500);
}

for (const [view, stage, title] of [['roster', 'rosterState', 'Roster'], ['fa', 'fa_state_v1', 'Free Agency']]) {
    test.describe(`${title} by finger`, () => {
        const grid = page => page.locator('.roster-grid').first();
        const cuts = page => page.locator('.roster-cuts').first();
        async function chart(browser) {
            const it = await expert(browser, view);
            await expect(grid(it.page).locator('.rv-slot.filled').first()).toBeVisible({ timeout: 45_000 });
            const base = `seasons/${await season()}/charts/${stage}/scopes/${it.uid}`;
            const row = grid(it.page).locator('.rv-pos-cell').first().locator('xpath=following-sibling::div[1]');
            const spot = n => row.locator('.rv-slot').nth(n);
            const nameIn = async n => (await spot(n).locator('.rv-slot-name').innerText()).trim();
            const places = async () => {
                const found = [];
                for (const [id, r] of Object.entries(await collection(`${base}/rows`))) (r.s ?? []).forEach((s, n) => { if (s?.i) found.push(`${id}:${n}=${s.i}`); });
                for (const [id, d] of Object.entries(await collection(`${base}/bands`))) {
                    Object.values(d).filter(Array.isArray).forEach(list => list.forEach((s, n) => { if (s?.i) found.push(`${id}:${n}=${s.i}`); }));
                }
                return found.sort();
            };
            const who = list => list.map(p => p.split('=')[1]).sort();
            return { ...it, spot, nameIn, places, who };
        }
        /* The first row's first player to the Cut Panel, which leaves the first spot empty. */
        async function cutFirst(it) {
            const name = await it.nameIn(0);
            await fingerDrag(it.page, it.spot(0), cuts(it.page));
            await expect(cuts(it.page)).toContainText(name, { timeout: 30_000 });
            await expect.poll(async () => (await it.places()).length, { timeout: 30_000 }).toBeGreaterThan(0);
            await it.page.waitForTimeout(3000);
            return name;
        }

        test('F3f happy: a finger takes a player to the Cut Panel below the chart, kept after a reload', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:chart-drag', '@GUIDE:chart-drag'] }, async ({ browser }) => {
            const it = await chart(browser);
            const name = await cutFirst(it);
            await it.page.reload();
            await loaded(it.page, ME);
            await expect(cuts(it.page)).toContainText(name, { timeout: 45_000 });
        });
        /* Red: the empty spot is narrower than the carried card, and the row's label beside it takes the drop.
           Swept with the card held, no finger position lights the empty spot. */
        test('F3b happy: a finger moves the second player into the empty spot before them', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:chart-drag', '@GUIDE:chart-drag'] }, async ({ browser }) => {
            const it = await chart(browser);
            await cutFirst(it);
            const name = await it.nameIn(1);
            await fingerDrag(it.page, it.spot(1), it.spot(0));
            await expect.poll(() => it.nameIn(0).catch(() => ''), { timeout: 15_000 }).toBe(name);
        });
        test('F3h happy: and back out of it into the empty first spot, nobody lost', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:chart-drag', '@GUIDE:chart-drag'] }, async ({ browser }) => {
            const it = await chart(browser);
            const name = await cutFirst(it);
            const all = it.who(await it.places());
            await fingerDrag(it.page, cuts(it.page).locator('.rv-slot.filled', { hasText: name }).first(), it.spot(0));
            await expect.poll(() => it.nameIn(0).catch(() => ''), { timeout: 30_000 }).toBe(name);
            await it.page.waitForTimeout(3000);
            expect(it.who(await it.places())).toEqual(all);
        });
        test('F3a happy: a finger swaps two players of a row', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:chart-drag', '@GUIDE:chart-drag', '@SPECS:chart-rows', '@GUIDE:chart-rows'] }, async ({ browser }) => {
            const it = await chart(browser);
            const [a, b] = [await it.nameIn(0), await it.nameIn(1)];
            await fingerDrag(it.page, it.spot(0), it.spot(1));
            await expect.poll(() => it.nameIn(0), { timeout: 30_000 }).toBe(b);
            await expect.poll(() => it.nameIn(1)).toBe(a);
        });
        test('F3a bad: a quick swipe scrolls and carries nobody off', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:chart-drag', '@GUIDE:chart-drag'] }, async ({ browser }) => {
            const it = await chart(browser);
            const before = await grid(it.page).locator('.rv-slot-name').allInnerTexts();
            await fingerDrag(it.page, it.spot(0), it.spot(1), { hold: 30 });
            await it.page.waitForTimeout(3000);
            expect(await grid(it.page).locator('.rv-slot-name').allInnerTexts()).toEqual(before);
        });
        test('F3 bad: held and lifted where it was, nothing changes', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:chart-drag', '@GUIDE:chart-drag'] }, async ({ browser }) => {
            const it = await chart(browser);
            const before = await grid(it.page).locator('.rv-slot-name').allInnerTexts();
            await fingerDrag(it.page, it.spot(0), it.spot(0));
            await it.page.waitForTimeout(3000);
            expect(await grid(it.page).locator('.rv-slot-name').allInnerTexts()).toEqual(before);
        });
        test('F2 happy: signing by finger, the last button of the window reached', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:chart-drag', '@GUIDE:chart-drag', '@SPECS:udfa', '@GUIDE:udfa'] }, async ({ browser }) => {
            const it = await chart(browser);
            const opener = view === 'roster' ? '+ Sign Player' : '+ Add Candidate';
            await it.page.locator('button', { hasText: opener }).first().tap();
            const modal = it.page.locator('.modal-content');
            await modal.getByLabel('Player Name').fill('Gary Gunner');
            await modal.getByLabel('Position', { exact: true }).fill('WR');
            await modal.getByRole('button', { name: view === 'roster' ? 'Sign FA' : 'Add as FA Target', exact: true }).tap();
            await expect(modal).toHaveCount(0);
            await expect(it.page.locator('.roster-body')).toContainText('Gunner');
        });
    });
}

/* A phone has no ranking list (useScoutingLayout), a tablet has: the drag there is by finger too. */
test.describe('Scouting by finger, tablet', () => {
    test.use({ viewport: { width: 1100, height: 800 } });
    const rows = page => page.locator('.scouting-rank-list .scouting-rank-row');
    const names = async page => (await rows(page).locator('.player-name').allInnerTexts()).slice(0, 4).map(t => t.trim());
    async function mine(browser) {
        const it = await expert(browser, 'scouting');
        await it.page.locator('.top-panel').getByRole('button', { name: /^More/ }).tap();
        await it.page.getByRole('menuitem', { name: 'New Board' }).tap();
        await it.page.getByLabel('Board Name').fill('Mine');
        await it.page.getByLabel('Start From').selectOption('b_consensus_s_2026');
        await it.page.getByRole('button', { name: 'Create Board', exact: true }).tap();
        await expect(it.page.locator('.new-board')).toHaveCount(0, { timeout: 30_000 });
        await it.page.waitForTimeout(3000);
        await expect(rows(it.page).first()).toBeVisible({ timeout: 45_000 });
        return it;
    }
    test('S4 happy: a finger moves the third player to the top of the ranking', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:phone', '@GUIDE:phone', '@SPECS:ranking', '@GUIDE:ranking', '@SPECS:chart-drag', '@GUIDE:chart-drag'] }, async ({ browser }) => {
        const { page } = await mine(browser);
        const before = await names(page);
        await fingerDrag(page, rows(page).nth(2), rows(page).nth(0));
        await expect.poll(() => names(page), { timeout: 30_000 }).toEqual([before[2], before[0], before[1], before[3]]);
    });
    test('S4 bad: a quick swipe scrolls the ranking and moves nobody', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:phone', '@GUIDE:phone', '@SPECS:ranking', '@GUIDE:ranking', '@SPECS:chart-drag', '@GUIDE:chart-drag'] }, async ({ browser }) => {
        const { page } = await mine(browser);
        const before = await names(page);
        await fingerDrag(page, rows(page).nth(2), rows(page).nth(0), { hold: 30 });
        await page.waitForTimeout(3000);
        expect(await names(page)).toEqual(before);
    });
    test('S6 happy: a tap opens the card and a tap sets a tag', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:phone', '@GUIDE:phone', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:ranking', '@GUIDE:ranking', '@SPECS:chart-drag', '@GUIDE:chart-drag'] }, async ({ browser }) => {
        const { page } = await mine(browser);
        await rows(page).first().locator('.scouting-rank-card').tap();
        const tag = page.locator('.scouting-tag-btn:visible').nth(1);
        const label = await tag.innerText();
        await tag.tap();
        await expect(page.locator('.scouting-tag-btn.active:visible').first()).toHaveText(label);
    });
});
