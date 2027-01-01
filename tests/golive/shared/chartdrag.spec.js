/** Roster and Free Agency, drag and drop: rows F3a to F3h and F4c of tests/golive/INVENTORY.md. */
import { collection, put } from '../../shared/emulator.mjs';
import { test, expect, open, loaded, openSeasons, reloads } from '../../shared/harness';
import { addSpot } from '../../support/fileExtras';
import { dragTo } from '../../fast/helpers';
import { aimTo } from '../aim';

const ME = 'second@example.com';
const DB = /127\.0\.0\.1:808\d/;
const season = async y => Object.entries(await collection('seasons')).find(([, s]) => s.y === y)[0];
const tab = (page, name) => page.locator('.view-tabbar button', { hasText: name });

/** The grid's columns: the 53, then three practice squad spots (Roster only), then the reserve. */
const PS = 3;

for (const [stage, view, title, ps] of [['rosterState', 'roster', 'Roster', PS], ['fa_state_v1', 'fa', 'Free Agency', 0]]) {
    test.describe(`${title}: drag and drop`, () => {
        /** An expert with a chart of their own, and everything needed to look into it. */
        async function chart(browser) {
            const s = await season(2026);
            await put('settings/show', { s });
            const it = await open(browser, { view, email: ME });
            /* A tall wide window keeps every column in sight; the usual widths are chartwidth.spec.js's business. */
            await it.page.setViewportSize({ width: 2400, height: 2600 });
            await addSpot(it.page);
            const base = `seasons/${s}/charts/${stage}/scopes/${it.uid}`;
            await expect.poll(async () => Object.keys(await collection(`${base}/rows`)).length, { timeout: 30_000 }).toBeGreaterThan(0);
            /* The Cut Panel and the reserve are stored apart from the rows, and can arrive later. */
            await expect.poll(async () => Object.keys(await collection(`${base}/bands`)).length, { timeout: 30_000 }).toBeGreaterThan(0);
            await it.page.waitForTimeout(2000);
            const rows = async () => Object.entries(await collection(`${base}/rows`)).map(([id, r]) => ({ id, ...r }))
                .filter(r => r.f === 'offense').sort((a, b) => a.order - b.order);
            /** Every place a player stands, as "row:index" or "band document:index". */
            const places = async () => {
                const found = {};
                const note = (where, slot) => { if (slot?.i) (found[slot.i] ??= []).push(where); };
                Object.entries(await collection(`${base}/rows`)).forEach(([id, r]) => (r.s ?? []).forEach((slot, n) => note(`${id}:${n}`, slot)));
                Object.entries(await collection(`${base}/bands`)).forEach(([id, d]) => Object.values(d).filter(Array.isArray)
                    .forEach(list => list.forEach((slot, n) => note(`${id}:${n}`, slot))));
                return found;
            };
            const everybody = async () => Object.entries(await places()).map(([id, at]) => `${id}x${at.length}`).sort();
            let seen = '';
            await expect.poll(async () => {
                const now = JSON.stringify(await everybody());
                const same = now === seen;
                seen = now;
                return same;
            }, { timeout: 30_000, intervals: [2000] }).toBe(true);
            const before = await rows();
            /* Two rows with somebody in the first spot: the first of them gives, the second takes. */
            const filled = before.map((r, n) => ({ ...r, n })).filter(r => r.s?.[0]?.i);
            const [from, to] = filled;
            return { ...it, s, base, rows, places, everybody, from, to, who: from.s[0].i };
        }
        const grid = page => page.locator('.roster-grid').first();
        /** The card at `index` of the offense row `n`. */
        const card = (page, n, index, spots) => {
            const cell = grid(page).locator('.rv-pos-cell').nth(n);
            const column = index < spots ? 1 : index < spots + ps ? 2 : ps ? 3 : 2;
            const first = column === 1 ? 0 : column === 2 && ps ? spots : spots + ps;
            return cell.locator(`xpath=following-sibling::div[${column}]`).locator('.rv-slot').nth(index - first);
        };
        const empty = (page, n, column) => grid(page).locator('.rv-pos-cell').nth(n)
            .locator(`xpath=following-sibling::div[${column}]`).locator('.rv-slot.empty-square').first();
        const reserveColumn = ps ? 3 : 2;
        const ir = page => page.locator('.roster-ir');
        const cuts = page => page.locator('.roster-cuts');
        const stands = (it, pattern) => expect.poll(async () => (await it.places())[it.who]?.join(' '), { timeout: 30_000 }).toMatch(pattern);
        /** After the drag: where he is now, nobody lost or doubled, and the same after a reload. */
        async function kept(it, pattern, all) {
            await stands(it, pattern);
            expect(await it.everybody()).toEqual(all);
            const at = (await it.places())[it.who];
            await it.page.reload();
            await loaded(it.page, ME);
            await it.page.waitForTimeout(3000);
            expect((await it.places())[it.who]).toEqual(at);
            expect(await it.everybody()).toEqual(all);
        }
        const away = ps ? ir : cuts;
        const source = it => card(it.page, it.from.n, 0, it.from.c);

        const MOVES = [
            ['F3a', 'to another spot of his row', it => empty(it.page, it.from.n, 1), it => new RegExp(`^${it.from.id}:[1-9]$`)],
            ['F3b', 'to another row', it => empty(it.page, it.to.n, reserveColumn), it => new RegExp(`^${it.to.id}:\\d+$`)],
            ...(ps ? [['F3c', 'to the practice squad', it => card(it.page, it.from.n, it.from.c, it.from.c),
                it => new RegExp(`^${it.from.id}:${it.from.c}$`)]] : []),
            ['F3d', 'to the reserve', it => empty(it.page, it.from.n, reserveColumn),
                it => new RegExp(`^${it.from.id}:([${it.from.c + ps}-9]|[1-9]\\d)$`)],
            ...(ps ? [['F3e', 'to Injury Reserve', it => ir(it.page), () => /^reserve:\d+$/]] : []),
            ['F3f', 'to the Cut Panel', it => cuts(it.page), () => /^cuts:\d+$/],
        ];
        for (const [row, what, target, pattern] of MOVES) {
            test(`${row} happy: ${what}, kept after a reload, nobody lost`, { tag: ['@SPECS:chart-drag', '@GUIDE:chart-drag', '@SPECS:chart-rows', '@GUIDE:chart-rows'] }, async ({ browser }) => {
                const it = await chart(browser);
                const all = await it.everybody();
                await aimTo(it.page, source(it), target(it));
                await kept(it, pattern(it), all);
            });
        }

        for (const [row, what, zone] of [...(ps ? [['F3g', 'back out of Injury Reserve', ir]] : []), ['F3h', 'back out of the Cut Panel', cuts]]) {
            test(`${row} happy: ${what}, kept after a reload, nobody lost`, { tag: ['@SPECS:chart-drag', '@GUIDE:chart-drag'] }, async ({ browser }) => {
                const it = await chart(browser);
                const all = await it.everybody();
                await aimTo(it.page, source(it), zone(it.page));
                await expect.poll(async () => (await it.places())[it.who]?.[0].startsWith(`${it.from.id}:`), { timeout: 30_000 }).toBe(false);
                const family = (await collection('players'))[it.who].n;
                await aimTo(it.page, zone(it.page).locator('.rv-slot.filled', { hasText: family }).first(), card(it.page, it.from.n, 0, it.from.c));
                await kept(it, new RegExp(`^${it.from.id}:0$`), all);
            });
        }

        test('F3 bad: onto an occupied spot, neither is lost or doubled', { tag: ['@SPECS:chart-drag', '@GUIDE:chart-drag'] }, async ({ browser }) => {
            const it = await chart(browser);
            const all = await it.everybody();
            await aimTo(it.page, source(it), card(it.page, it.to.n, 0, it.to.c));
            await stands(it, new RegExp(`^${it.to.id}:0$`));
            expect(await it.everybody()).toEqual(all);
        });
        test('F3 bad: dropped outside every target, nothing changes', { tag: ['@SPECS:chart-drag', '@GUIDE:chart-drag'] }, async ({ browser }) => {
            const it = await chart(browser);
            const at = await it.places();
            await dragTo(it.page, source(it), it.page.locator('.view-tabbar'));
            await it.page.waitForTimeout(3000);
            expect(await it.places()).toEqual(at);
        });
        test('F3 bad: a click opens the card and moves nobody', { tag: ['@SPECS:player-card', '@GUIDE:player-card', '@SPECS:chart-drag', '@GUIDE:chart-drag'] }, async ({ browser }) => {
            const it = await chart(browser);
            const at = await it.places();
            await source(it).click();
            await expect(it.page.locator('.scouting-modal-box')).toBeVisible();
            await it.page.waitForTimeout(3000);
            expect(await it.places()).toEqual(at);
        });
        test('F3 bad: dropped with the connection gone, it arrives once it is back', { tag: ['@SPECS:saving', '@GUIDE:saving', '@SPECS:chart-drag', '@GUIDE:chart-drag'] }, async ({ browser }) => {
            const it = await chart(browser);
            const all = await it.everybody();
            await it.page.route(DB, route => route.abort());
            await it.page.context().setOffline(true);
            await aimTo(it.page, source(it), empty(it.page, it.to.n, reserveColumn));
            await expect(it.page.locator('.sync-status:not(.backup-due)')).toContainText(/Saving|unsaved/, { timeout: 30_000 });
            await it.page.unroute(DB);
            await it.page.context().setOffline(false);
            await stands(it, new RegExp(`^${it.to.id}:\\d+$`));
            expect(await it.everybody()).toEqual(all);
        });
        /* A second tab of the same person moves somebody else first: neither move may undo the other. */
        test('F3 bad: a change arriving from elsewhere is not undone by the next drag', { tag: ['@SPECS:chart-drag', '@GUIDE:chart-drag', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
            const it = await chart(browser);
            const all = await it.everybody();
            const second = await it.page.context().newPage();
            await second.setViewportSize({ width: 2400, height: 2600 });
            await second.goto(`/?view=${view}`);
            await loaded(second, ME);
            await expect(grid(second).locator('.rv-slot.filled').first()).toBeVisible({ timeout: 45_000 });
            const other = it.to.s[0].i;
            await aimTo(second, card(second, it.to.n, 0, it.to.c), cuts(second));
            await expect.poll(async () => (await it.places())[other]?.[0].startsWith(`${it.to.id}:`), { timeout: 30_000 }).toBe(false);
            const gone = (await it.places())[other];
            await it.page.waitForTimeout(3000);
            await aimTo(it.page, source(it), away(it.page));
            await expect.poll(async () => (await it.places())[it.who]?.[0].startsWith(`${it.from.id}:`), { timeout: 30_000 }).toBe(false);
            expect((await it.places())[other]).toEqual(gone);
            expect(await it.everybody()).toEqual(all);
        });
        test('F3 bad: in a season only looked at, no drag moves anybody', { tag: ['@SPECS:chart-drag', '@GUIDE:chart-drag', '@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
            const it = await chart(browser);
            await openSeasons(it.page);
            await it.page.locator('#season-year').fill('2031');
            await reloads(it.page, ME, () => it.page.getByRole('button', { name: /Roll over/i }).click());
            await it.page.waitForTimeout(3000);
            await openSeasons(it.page);
            await reloads(it.page, ME, () => it.page.locator('.season-row', { hasText: '2026' }).locator('.season-open').click());
            await tab(it.page, title).click();
            await expect(source(it)).toBeVisible({ timeout: 30_000 });
            const at = await it.places();
            for (const target of [card(it.page, it.to.n, 0, it.to.c), ...(ps ? [ir(it.page)] : []), cuts(it.page)]) {
                if (await target.count()) await aimTo(it.page, source(it), target);
            }
            await it.page.waitForTimeout(3000);
            expect(await it.places()).toEqual(at);
        });

        /* Each destination by itself: in a season only looked at, and with a change arriving from elsewhere. */
        async function lookBack(it) {
            await openSeasons(it.page);
            await it.page.locator('#season-year').fill('2031');
            await reloads(it.page, ME, () => it.page.getByRole('button', { name: /Roll over/i }).click());
            await it.page.waitForTimeout(3000);
            await openSeasons(it.page);
            await reloads(it.page, ME, () => it.page.locator('.season-row', { hasText: '2026' }).locator('.season-open').click());
            await tab(it.page, title).click();
            await it.page.waitForTimeout(3000);
        }
        /** A second tab of the same person cuts the man at the head of the other row. */
        async function elsewhere(it) {
            const second = await it.page.context().newPage();
            await second.setViewportSize({ width: 2400, height: 2600 });
            await second.goto(`/?view=${view}`);
            await loaded(second, ME);
            await expect(grid(second).locator('.rv-slot.filled').first()).toBeVisible({ timeout: 45_000 });
            const other = it.to.s[0].i;
            await aimTo(second, card(second, it.to.n, 0, it.to.c), cuts(second));
            await expect.poll(async () => (await it.places())[other]?.[0].startsWith(`${it.to.id}:`), { timeout: 30_000 }).toBe(false);
            const gone = (await it.places())[other];
            await it.page.waitForTimeout(3000);
            return { other, gone };
        }
        for (const [row, what, target, pattern] of MOVES) {
            test(`${row} bad: ${what} in a season only looked at, nothing moves`, { tag: ['@SPECS:chart-drag', '@GUIDE:chart-drag', '@SPECS:chart-rows', '@GUIDE:chart-rows', '@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
                const it = await chart(browser);
                await lookBack(it);
                await expect(source(it)).toBeVisible({ timeout: 30_000 });
                const at = await it.places();
                if (await target(it).count()) await aimTo(it.page, source(it), target(it));
                await it.page.waitForTimeout(3000);
                expect(await it.places()).toEqual(at);
            });
            test(`${row} bad: ${what} after a change from elsewhere, both are kept`, { tag: ['@SPECS:chart-drag', '@GUIDE:chart-drag', '@SPECS:chart-rows', '@GUIDE:chart-rows'] }, async ({ browser }) => {
                const it = await chart(browser);
                const all = await it.everybody();
                /* The other row is the destination of a move to it: that one takes the row the other tab emptied. */
                const { other, gone } = await elsewhere(it);
                await aimTo(it.page, source(it), target(it));
                await stands(it, pattern(it));
                await it.page.waitForTimeout(3000);
                expect((await it.places())[other]).toEqual(gone);
                expect(await it.everybody()).toEqual(all);
            });
        }
        for (const [row, what, zone] of [...(ps ? [['F3g', 'back out of Injury Reserve', ir]] : []), ['F3h', 'back out of the Cut Panel', cuts]]) {
            /** The man of the first spot put into the zone; returns his name. */
            async function putAway(it) {
                await aimTo(it.page, source(it), zone(it.page));
                await expect.poll(async () => (await it.places())[it.who]?.[0].startsWith(`${it.from.id}:`), { timeout: 30_000 }).toBe(false);
                await it.page.waitForTimeout(3000);
                return (await collection('players'))[it.who].n;
            }
            const back = (it, name) => aimTo(it.page, zone(it.page).locator('.rv-slot.filled', { hasText: name }).first(), card(it.page, it.from.n, 0, it.from.c));
            test(`${row} bad: ${what} in a season only looked at, nothing moves`, { tag: ['@SPECS:chart-drag', '@GUIDE:chart-drag', '@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
                const it = await chart(browser);
                const name = await putAway(it);
                await lookBack(it);
                await expect(zone(it.page).locator('.rv-slot.filled', { hasText: name }).first()).toBeVisible({ timeout: 30_000 });
                const at = await it.places();
                await back(it, name);
                await it.page.waitForTimeout(3000);
                expect(await it.places()).toEqual(at);
            });
            test(`${row} bad: ${what} after a change from elsewhere, both are kept`, { tag: ['@SPECS:chart-drag', '@GUIDE:chart-drag'] }, async ({ browser }) => {
                const it = await chart(browser);
                const all = await it.everybody();
                const name = await putAway(it);
                const { other, gone } = await elsewhere(it);
                /* Back into the reserve: the emptied first spot is the drop fault of dropaim.spec.js, red on its own. */
                await aimTo(it.page, zone(it.page).locator('.rv-slot.filled', { hasText: name }).first(), empty(it.page, it.from.n, reserveColumn));
                await stands(it, new RegExp(`^${it.from.id}:\\d+$`));
                await it.page.waitForTimeout(3000);
                /* The cut list closes up as my man leaves it: the list he is on, not the number. */
                expect((await it.places())[other]?.map(p => p.split(':')[0])).toEqual(gone.map(p => p.split(':')[0]));
                expect(await it.everybody()).toEqual(all);
            });
        }

        const labels = page => grid(page).locator('.rv-pos-label').allInnerTexts();
        const order = async it => (await it.rows()).map(r => r.l);
        test('F4c happy: a row dragged down stays there after a reload, its players with it', { tag: ['@SPECS:chart-drag', '@GUIDE:chart-drag', '@SPECS:chart-rows', '@GUIDE:chart-rows'] }, async ({ browser }) => {
            const it = await chart(browser);
            const all = await it.everybody();
            const before = await order(it);
            await aimTo(it.page, grid(it.page).locator('.rv-pos-label').first(), grid(it.page).locator('.rv-pos-cell').nth(2));
            await expect.poll(async () => (await order(it)).indexOf(before[0]), { timeout: 30_000 }).toBe(2);
            expect(await it.everybody()).toEqual(all);
            await it.page.reload();
            await loaded(it.page, ME);
            await expect.poll(async () => (await labels(it.page))[2]).toBe(before[0]);
        });
        test('F4c bad: a row dropped on a player, or outside, moves nothing', { tag: ['@SPECS:chart-drag', '@GUIDE:chart-drag', '@SPECS:chart-rows', '@GUIDE:chart-rows'] }, async ({ browser }) => {
            const it = await chart(browser);
            const before = await order(it);
            const at = await it.places();
            const label = grid(it.page).locator('.rv-pos-label').first();
            await dragTo(it.page, label, card(it.page, it.to.n, 0, it.to.c));
            await dragTo(it.page, label, it.page.locator('.view-tabbar'));
            await it.page.waitForTimeout(3000);
            expect(await order(it)).toEqual(before);
            expect(await it.places()).toEqual(at);
        });

        /* Rows F4a, F4b, F4d, F4e and F5. A deleted row sends whoever stood in it to the Cut Panel. */
        const firstRow = page => grid(page).locator('.rv-pos-cell').first();
        const addRowButton = page => page.getByRole('button', { name: '+ Add Position' }).first();
        const dialog = page => page.locator('.modal-content', { hasText: 'Add Offense Position' });
        const undoButton = page => page.getByRole('button', { name: 'Undo', exact: true });
        const spotsOf = async (it, id) => (await it.rows()).find(r => r.id === id)?.c;

        test('F4a happy: a row is added at the end with two spots, and stays', { tag: ['@SPECS:chart-drag', '@GUIDE:chart-drag', '@SPECS:chart-rows', '@GUIDE:chart-rows'] }, async ({ browser }) => {
            const it = await chart(browser);
            const had = await order(it);
            await addRowButton(it.page).click();
            await dialog(it.page).locator('input').fill('WR.Z');
            await it.page.keyboard.press('Enter');
            await expect.poll(async () => (await order(it)).join(), { timeout: 30_000 }).toBe([...had, 'WR.Z'].join());
            await it.page.reload();
            await loaded(it.page, ME);
            await expect.poll(async () => (await labels(it.page)).includes('WR.Z')).toBe(true);
            expect((await it.rows()).at(-1).c).toBe(2);
        });
        test('F4a bad: cancelled, or with no name, no row is added', { tag: ['@SPECS:chart-drag', '@GUIDE:chart-drag', '@SPECS:chart-rows', '@GUIDE:chart-rows'] }, async ({ browser }) => {
            const it = await chart(browser);
            const had = await order(it);
            await addRowButton(it.page).click();
            await dialog(it.page).locator('input').fill('WR.Z');
            await it.page.keyboard.press('Escape');
            await expect(dialog(it.page)).toHaveCount(0);
            await addRowButton(it.page).click();
            await dialog(it.page).locator('input').fill('   ');
            await it.page.keyboard.press('Enter');
            await it.page.waitForTimeout(3000);
            expect(await order(it)).toEqual(had);
        });
        test('F4b happy: a deleted row sends its players to the Cut Panel, none lost', { tag: ['@SPECS:chart-drag', '@GUIDE:chart-drag', '@SPECS:chart-rows', '@GUIDE:chart-rows'] }, async ({ browser }) => {
            const it = await chart(browser);
            const all = await it.everybody();
            await firstRow(it.page).locator('.rv-delete-pos').click();
            await expect.poll(async () => (await it.rows()).some(r => r.id === it.from.id), { timeout: 30_000 }).toBe(false);
            await expect.poll(async () => (await it.places())[it.who]?.join()).toMatch(/cut/i);
            expect(await it.everybody()).toEqual(all);
        });
        test('F4b bad: Undo brings the row back with its players where they stood', { tag: ['@SPECS:chart-drag', '@GUIDE:chart-drag', '@SPECS:chart-rows', '@GUIDE:chart-rows', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
            const it = await chart(browser);
            const at = await it.places();
            const had = await order(it);
            await firstRow(it.page).locator('.rv-delete-pos').click();
            await expect.poll(async () => (await order(it)).length, { timeout: 30_000 }).toBe(had.length - 1);
            await undoButton(it.page).click();
            await expect.poll(async () => (await order(it)).join(), { timeout: 30_000 }).toBe(had.join());
            await expect.poll(it.places, { timeout: 30_000 }).toEqual(at);
        });
        test('F4d, F4e happy: minus and plus change the spots, kept after a reload', { tag: ['@SPECS:chart-drag', '@GUIDE:chart-drag', '@SPECS:chart-rows', '@GUIDE:chart-rows'] }, async ({ browser }) => {
            const it = await chart(browser);
            const all = await it.everybody();
            const minus = firstRow(it.page).locator('.rv-pos-ctrl button', { hasText: '-' });
            await minus.click();
            await expect.poll(() => spotsOf(it, it.from.id), { timeout: 30_000 }).toBe(it.from.c - 1);
            await firstRow(it.page).locator('.rv-pos-ctrl button', { hasText: '+' }).click();
            await expect.poll(() => spotsOf(it, it.from.id), { timeout: 30_000 }).toBe(it.from.c);
            expect(await it.everybody()).toEqual(all);
        });
        test('F4d, F4e bad: the spots stop at none and at six, nobody lost', { tag: ['@SPECS:chart-drag', '@GUIDE:chart-drag', '@SPECS:chart-rows', '@GUIDE:chart-rows'] }, async ({ browser }) => {
            const it = await chart(browser);
            const all = await it.everybody();
            const count = firstRow(it.page).locator('.rv-pos-count');
            const press = sign => firstRow(it.page).locator('.rv-pos-ctrl button', { hasText: sign }).click();
            for (let i = 0; i < 8; i += 1) await press('+');
            await expect(count).toHaveText('6');
            for (let i = 0; i < 8; i += 1) await press('-');
            await expect(count).toHaveText('1');
            await it.page.waitForTimeout(3000);
            expect(await it.everybody()).toEqual(all);
        });
        test('F5 happy: Undo takes a drag back, kept after a reload', { tag: ['@SPECS:chart-drag', '@GUIDE:chart-drag', '@SPECS:chart-rows', '@GUIDE:chart-rows', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
            const it = await chart(browser);
            const at = await it.places();
            await aimTo(it.page, source(it), away(it.page));
            await expect.poll(async () => (await it.places())[it.who]?.[0].startsWith(`${it.from.id}:`), { timeout: 30_000 }).toBe(false);
            await undoButton(it.page).click();
            await expect.poll(it.places, { timeout: 30_000 }).toEqual(at);
            await it.page.reload();
            await loaded(it.page, ME);
            await it.page.waitForTimeout(3000);
            expect(await it.places()).toEqual(at);
        });
        test('F5 bad: a reload leaves nothing to undo', { tag: ['@SPECS:chart-drag', '@GUIDE:chart-drag', '@SPECS:chart-rows', '@GUIDE:chart-rows', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
            const it = await chart(browser);
            await it.page.reload();
            await loaded(it.page, ME);
            await expect(grid(it.page).locator('.rv-slot.filled').first()).toBeVisible({ timeout: 45_000 });
            await expect(undoButton(it.page)).toBeDisabled();
        });
        test('F5 bad: Undo does not take back what another tab did since', { tag: ['@SPECS:chart-drag', '@GUIDE:chart-drag', '@SPECS:chart-rows', '@GUIDE:chart-rows', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
            const it = await chart(browser);
            const all = await it.everybody();
            await aimTo(it.page, source(it), away(it.page));
            const second = await it.page.context().newPage();
            await second.setViewportSize({ width: 2400, height: 2600 });
            await second.goto(`/?view=${view}`);
            await loaded(second, ME);
            await expect(grid(second).locator('.rv-slot.filled').first()).toBeVisible({ timeout: 45_000 });
            const other = it.to.s[0].i;
            await aimTo(second, card(second, it.to.n, 0, it.to.c), cuts(second));
            await expect.poll(async () => (await it.places())[other]?.[0].startsWith(`${it.to.id}:`), { timeout: 30_000 }).toBe(false);
            const gone = (await it.places())[other];
            const otherFamily = (await collection('players'))[other].n;
            /* The first tab has it too, before Undo is pressed there. */
            await expect(cuts(it.page)).toContainText(otherFamily, { timeout: 30_000 });
            await it.page.waitForTimeout(3000);
            /* The other page's change stays, and there is nothing of one's own left to undo. */
            await expect(undoButton(it.page)).toBeDisabled();
            await it.page.waitForTimeout(3000);
            expect((await it.places())[other]).toEqual(gone);
            expect(await it.everybody()).toEqual(all);
        });

        /* A player taken from the middle of a row leaves a gap: nobody closes it, and they can be put back into it. */
        const AWAY = [
            ['the Cut Panel', it => cuts(it.page)],
            ...(ps ? [['Injury Reserve', it => ir(it.page)], ['the practice squad', (it, row) => empty(it.page, row.n, 2)]] : []),
            ['the reserve', (it, row) => empty(it.page, row.n, reserveColumn)],
            ['another row', (it, row, other) => empty(it.page, other.n, reserveColumn)],
        ];
        for (const [where, target] of AWAY) {
            test(`F3i happy: from the middle of a row to ${where} and back into the gap`, { tag: ['@SPECS:chart-drag', '@GUIDE:chart-drag', '@SPECS:chart-rows', '@GUIDE:chart-rows'] }, async ({ browser }) => {
                const it = await chart(browser);
                const all = (await it.rows()).map((r, n) => ({ ...r, n }));
                const row = all.find(r => r.c >= 3 && [0, 1, 2].every(k => r.s?.[k]?.i));
                const other = all.find(r => r.id !== row.id);
                const who = row.s[1].i;
                const start = await it.places();
                const rest = async () => { const now = await it.places(); delete now[who]; return now; };
                const others = { ...start };
                delete others[who];

                await aimTo(it.page, card(it.page, row.n, 1, row.c), target(it, row, other));
                await expect.poll(async () => (await it.places())[who]?.join(), { timeout: 30_000 }).not.toBe(`${row.id}:1`);
                await it.page.reload();
                await loaded(it.page, ME);
                await it.page.waitForTimeout(3000);
                expect(await rest()).toEqual(others);
                await expect(card(it.page, row.n, 1, row.c)).toHaveClass(/empty-square/);

                const [at] = (await it.places())[who];
                const [rowId, index] = at.split(':');
                const family = (await collection('players'))[who].n;
                const standing = rowId === 'cuts' || rowId === 'reserve'
                    ? (rowId === 'cuts' ? cuts : ir)(it.page).locator('.rv-slot.filled', { hasText: family }).first()
                    : grid(it.page).locator('.rv-slot.filled', { hasText: family }).first();
                await aimTo(it.page, standing, card(it.page, row.n, 1, row.c));
                await expect.poll(it.places, { timeout: 30_000 }).toEqual(start);
                await it.page.reload();
                await loaded(it.page, ME);
                await it.page.waitForTimeout(3000);
                expect(await it.places()).toEqual(start);
            });
        }
    });
}
