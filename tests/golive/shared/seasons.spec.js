/** Manage menu, rows M7 to M10: look at, work in, roll over and roll back a season. */
import { collection, doc, put } from '../../shared/emulator.mjs';
import { test, expect, open, loaded, openSeasons, reloads } from '../../shared/harness';
import { more } from '../../support/header';
import { dragTo } from '../../fast/helpers';
import { addSpot, spots } from '../../support/fileExtras';

const ME = 'second@example.com';
const OTHER = 'other@example.com';
const BOSS = 'boss@example.com';
const DB = /127\.0\.0\.1:808\d/;
const tab = (page, name) => page.locator('.view-tabbar button', { hasText: name });
const headline = page => page.locator('.pick-info:visible').first();
const year = page => page.locator('#season-year');
const modal = page => page.locator('.season-modal');
const row = (page, y) => page.locator('.season-row', { hasText: String(y) });
const rollButton = page => page.getByRole('button', { name: /Roll over/i });
const banner = page => page.locator('.season-banner', { hasText: 'is here to look at' });
const seasons = async () => Object.entries(await collection('seasons')).map(([id, s]) => ({ id, ...s }));
const years = async () => (await seasons()).filter(s => s.t !== 'scrapped').map(s => s.y).sort();
const workingYear = async (uid) => {
    const w = (await collection('authors'))[uid].w;
    return (await seasons()).find(s => s.id === w)?.y ?? null;
};
const boardsOf = async (sid) => Object.values(await collection('boards')).filter(b => b.s === sid && !b.x);

/** The database takes a write a moment longer; reads are as quick as ever. */
const slowWrites = page => page.route(/(Write|commit)/i, async (route) => {
    await new Promise(r => setTimeout(r, 1500));
    await route.continue().catch(() => {});
});

async function setup() {
    const [id] = Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026);
    await put('settings/show', { s: id });
}
async function expert(browser, email = ME) {
    await setup();
    return open(browser, { email });
}
/** Into a new year, from the Seasons window. */
async function rollInto(page, email, y) {
    await openSeasons(page);
    await year(page).fill(String(y));
    await reloads(page, email, () => rollButton(page).click());
}
/** Which year a change made now is stored in: the lead taken for the season on screen. */
async function storesInto(page, uid) {
    await more(page, 'Run official Draft');
    let found = null;
    await expect.poll(async () => {
        const mine = Object.entries(await collection('draft_state')).filter(([, d]) => d.o === uid).map(([sid]) => sid);
        const all = await seasons();
        found = mine.map(sid => all.find(s => s.id === sid)?.y).sort();
        return found.length;
    }, { timeout: 30_000 }).toBeGreaterThan(0);
    return found;
}

test.describe('M9 roll over', () => {
    test('happy: the new season is there with its boards, and one works in it', { tag: ['@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
        const { page, uid } = await expert(browser);
        await rollInto(page, ME, 2031);
        await expect(headline(page)).toContainText('#1');
        await expect(banner(page)).toHaveCount(0);
        await expect.poll(() => workingYear(uid)).toBe(2031);
        const made = (await seasons()).find(s => s.y === 2031);
        const boards = await boardsOf(made.id);
        expect(boards.filter(b => !b.o)).toHaveLength(1);
        expect(boards.filter(b => b.o === uid)).toHaveLength(1);
        expect((await doc('settings/show')).s).not.toBe(made.id);
    });
    test('happy: though the write is slow, the page is in the new season and stores into it', { tag: ['@SPECS:saving', '@GUIDE:saving', '@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
        const { page, uid } = await expert(browser);
        await openSeasons(page);
        await year(page).fill('2031');
        await slowWrites(page);
        await reloads(page, ME, () => rollButton(page).click());
        await page.waitForTimeout(5000);
        await expect(banner(page)).toHaveCount(0);
        await expect(headline(page)).toContainText('#1');
        expect(await storesInto(page, uid)).toEqual([2031]);
    });
    test('bad: the year one is in, or none, is refused', { tag: ['@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
        const { page } = await expert(browser);
        const before = await years();
        await openSeasons(page);
        await year(page).fill('2026');
        await rollButton(page).click();
        await expect(modal(page).locator('.ap-error')).toContainText('not ahead', { timeout: 30_000 });
        await year(page).fill('');
        await expect(rollButton(page)).toBeDisabled();
        expect(await years()).toEqual(before);
    });
    /* The dialog's own words: "Start a new season", and a year "not ahead of the season you are in" is refused. */
    test('bad: an earlier year that was never there is not started', { tag: ['@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
        const { page, uid } = await expert(browser);
        await openSeasons(page);
        await year(page).fill('2020');
        await rollButton(page).click();
        await page.waitForTimeout(10_000);
        expect(await years()).not.toContain(2020);
        expect(await workingYear(uid)).toBe(2026);
    });
    test('bad: a double click makes one season and one board each', { tag: ['@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
        const { page, uid } = await expert(browser);
        await openSeasons(page);
        await year(page).fill('2031');
        await reloads(page, ME, () => rollButton(page).dblclick());
        await page.waitForTimeout(3000);
        expect((await years()).filter(y => y === 2031)).toHaveLength(1);
        const made = (await seasons()).find(s => s.y === 2031);
        expect(await boardsOf(made.id)).toHaveLength(2);
        expect(await workingYear(uid)).toBe(2031);
    });
    test('bad: two experts at once make one season with one shared board', { tag: ['@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
        const a = await expert(browser);
        const b = await open(browser, { email: OTHER });
        for (const it of [a, b]) {
            await openSeasons(it.page);
            await year(it.page).fill('2031');
        }
        /* A slow line, so that neither can have heard of the other's season when it makes its own. */
        for (const it of [a, b]) await slowWrites(it.page);
        await Promise.all([reloads(a.page, ME, () => rollButton(a.page).click()),
            reloads(b.page, OTHER, () => rollButton(b.page).click())]);
        await a.page.waitForTimeout(3000);
        expect((await years()).filter(y => y === 2031)).toHaveLength(1);
        const made = (await seasons()).find(s => s.y === 2031);
        const boards = await boardsOf(made.id);
        expect(boards.filter(x => !x.o)).toHaveLength(1);
        expect(boards.map(x => x.o).filter(Boolean).sort()).toEqual([a.uid, b.uid].sort());
    });
    test('bad: offline nothing is made, then or later', { tag: ['@SPECS:saving', '@GUIDE:saving', '@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
        const { page } = await expert(browser);
        const before = await years();
        await openSeasons(page);
        await year(page).fill('2031');
        await page.route(DB, route => route.abort());
        await page.context().setOffline(true);
        await rollButton(page).click();
        await expect.soft(modal(page).locator('.ap-error')).toBeVisible({ timeout: 90_000 });
        await page.unroute(DB);
        await page.context().setOffline(false);
        await page.waitForTimeout(8000);
        expect(await years()).toEqual(before);
    });
});

const rollBack = page => page.getByRole('button', { name: /^Roll back to/ });
const leave = page => page.getByRole('button', { name: /^Leave \d{4}$/ });

test.describe('M10 roll back', () => {
    test('happy: back a season, the last one out hides it', { tag: ['@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
        const { page, uid } = await expert(browser);
        await rollInto(page, ME, 2031);
        await openSeasons(page);
        await rollBack(page).click();
        await reloads(page, ME, () => leave(page).click());
        await expect.poll(() => workingYear(uid)).toBe(2026);
        await expect.poll(years).not.toContain(2031);
        await expect(banner(page)).toHaveCount(0);
    });
    test('happy: though the write is slow, the page is back and stores there', { tag: ['@SPECS:saving', '@GUIDE:saving', '@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
        const { page, uid } = await expert(browser);
        await rollInto(page, ME, 2031);
        await page.waitForTimeout(3000);
        await openSeasons(page);
        await rollBack(page).click();
        await slowWrites(page);
        await reloads(page, ME, () => leave(page).click());
        await page.waitForTimeout(5000);
        await openSeasons(page);
        await expect(row(page, 2026).locator('.season-viewing')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(banner(page)).toHaveCount(0);
        expect(await storesInto(page, uid)).toEqual([2026]);
    });
    test('bad: "Stay" changes nothing', { tag: ['@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
        const { page, uid } = await expert(browser);
        await rollInto(page, ME, 2031);
        const before = await years();
        await openSeasons(page);
        await rollBack(page).click();
        await page.getByRole('button', { name: 'Stay in 2031' }).click();
        await expect(leave(page)).toHaveCount(0);
        await page.waitForTimeout(3000);
        expect(await years()).toEqual(before);
        expect(await workingYear(uid)).toBe(2031);
    });
    test('bad: with somebody else still in it, the season and their work stay', { tag: ['@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
        const a = await expert(browser);
        await rollInto(a.page, ME, 2031);
        const b = await open(browser, { email: OTHER });
        await openSeasons(b.page);
        await reloads(b.page, OTHER, () => b.page.getByRole('button', { name: 'Work in 2031' }).click());
        await expect.poll(() => workingYear(b.uid)).toBe(2031);
        await openSeasons(a.page);
        await rollBack(a.page).click();
        await expect(modal(a.page).locator('.season-warning')).toContainText('Others are still working there');
        await reloads(a.page, ME, () => leave(a.page).click());
        await expect.poll(() => workingYear(a.uid)).toBe(2026);
        expect(await years()).toContain(2031);
        const made = (await seasons()).find(s => s.y === 2031);
        expect((await boardsOf(made.id)).some(x => x.o === b.uid)).toBe(true);
    });
    test('bad: the show\x27s season is not removed by somebody who is no admin', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in', '@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
        const { page, uid } = await expert(browser);
        await rollInto(page, ME, 2031);
        const made = (await seasons()).find(s => s.y === 2031);
        await put('settings/show', { s: made.id });
        await page.reload();
        await loaded(page, ME);
        await openSeasons(page);
        await rollBack(page).click();
        await leave(page).click();
        await expect(modal(page).locator('.ap-error')).toContainText('only an admin can remove it', { timeout: 30_000 });
        expect(await years()).toContain(2031);
        expect(await workingYear(uid)).toBe(2031);
    });
});

const rows = (stage, sid, who = 'official') => collection(`seasons/${sid}/charts/${stage}/scopes/${who}/rows`);
/** The player ids standing in a chart's slots. */
const inSlots = chart => Object.values(chart).flatMap(r => (r.s ?? []).filter(Boolean).map(s => s.i)).sort();
const labels = chart => Object.values(chart).map(r => r.l).sort();
const sidOf = async y => (await seasons()).find(s => s.y === y).id;

test.describe('M9, M10 what is carried over and what goes', () => {
    /* SPEC §5: free agency starts from the closing roster; the new roster has the same
       rows and nobody on it; the board is empty. */
    test('happy: the roster becomes free agency, the new roster and board are empty', { tag: ['@SPECS:chart-versions', '@GUIDE:chart-versions', '@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
        const { page, uid } = await expert(browser);
        const old = await sidOf(2026);
        const before = await rows('rosterState', old);
        expect(inSlots(before).length).toBeGreaterThan(0);
        await rollInto(page, ME, 2031);
        const sid = await sidOf(2031);
        await expect.poll(async () => inSlots(await rows('fa_state_v1', sid)).length, { timeout: 30_000 }).toBeGreaterThan(0);
        expect(inSlots(await rows('fa_state_v1', sid))).toEqual(inSlots(before));
        const roster = await rows('rosterState', sid);
        expect(labels(roster)).toEqual(labels(before));
        expect(inSlots(roster)).toEqual([]);
        for (const board of await boardsOf(sid)) expect(await collection(`boards/${board.id}/entries`)).toEqual({});
        expect(await rows('rosterState', old)).toEqual(before);
    });
    test('happy: rolled back, its charts are gone, players and boards are not, the year starts fresh again', { tag: ['@SPECS:chart-versions', '@GUIDE:chart-versions', '@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
        const { page, uid } = await expert(browser);
        const players = Object.keys(await collection('players')).length;
        await rollInto(page, ME, 2031);
        const sid = await sidOf(2031);
        await expect.poll(async () => Object.keys(await rows('rosterState', sid)).length, { timeout: 30_000 }).toBeGreaterThan(0);
        const boards = Object.keys(await collection('boards')).length;
        await page.waitForTimeout(3000);
        await openSeasons(page);
        await rollBack(page).click();
        await reloads(page, ME, () => leave(page).click());
        await expect.poll(async () => Object.keys(await rows('rosterState', sid)).length, { timeout: 30_000 }).toBe(0);
        expect(await rows('fa_state_v1', sid)).toEqual({});
        expect(Object.keys(await collection('players'))).toHaveLength(players);
        expect(Object.keys(await collection('boards'))).toHaveLength(boards);
        // Editable again: a spot more on one's own free agency chart is stored.
        const old = await sidOf(2026);
        await tab(page, 'Free Agency').click();
        await addSpot(page);
        await expect.poll(async () => Object.keys(await rows('fa_state_v1', old, uid)).length, { timeout: 30_000 }).toBeGreaterThan(0);
        await rollInto(page, ME, 2031);
        await expect.poll(async () => Object.keys(await rows('rosterState', sid)).length, { timeout: 30_000 }).toBeGreaterThan(0);
        expect(inSlots(await rows('rosterState', sid))).toEqual([]);
    });
    /* SPEC §5: "your roster and free agency for the season you leave are wiped". */
    async function ownCharts(browser) {
        const a = await expert(browser);
        const old = await sidOf(2026);
        await tab(a.page, 'Roster').click();
        await addSpot(a.page);
        await expect.poll(async () => inSlots(await rows('rosterState', old, a.uid)).length, { timeout: 30_000 }).toBeGreaterThan(0);
        return { ...a, old, mine: await rows('rosterState', old, a.uid) };
    }
    const count = async (stage, sid, who) => Object.keys(await rows(stage, sid, who)).length;

    test('happy: my own roster is carried into my own free agency, my new roster empty', { tag: ['@SPECS:chart-versions', '@GUIDE:chart-versions', '@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
        const { page, uid, mine } = await ownCharts(browser);
        await rollInto(page, ME, 2031);
        const sid = await sidOf(2031);
        await expect.poll(async () => inSlots(await rows('fa_state_v1', sid, uid)).length, { timeout: 30_000 }).toBeGreaterThan(0);
        expect(inSlots(await rows('fa_state_v1', sid, uid))).toEqual(inSlots(mine));
        expect(labels(await rows('rosterState', sid, uid))).toEqual(labels(mine));
        expect(inSlots(await rows('rosterState', sid, uid))).toEqual([]);
    });
    test('bad: rolled back with another expert still there, only my own charts go', { tag: ['@SPECS:chart-versions', '@GUIDE:chart-versions', '@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
        const a = await ownCharts(browser);
        await rollInto(a.page, ME, 2031);
        const b = await open(browser, { email: OTHER });
        await openSeasons(b.page);
        await reloads(b.page, OTHER, () => b.page.getByRole('button', { name: 'Work in 2031' }).click());
        const sid = await sidOf(2031);
        for (const who of [a.uid, b.uid, 'official']) {
            await expect.poll(() => count('rosterState', sid, who), { timeout: 30_000 }).toBeGreaterThan(0);
        }
        const theirs = [await rows('rosterState', sid, b.uid), await rows('rosterState', sid)];
        await openSeasons(a.page);
        await rollBack(a.page).click();
        await reloads(a.page, ME, () => leave(a.page).click());
        await expect.poll(() => count('rosterState', sid, a.uid), { timeout: 30_000 }).toBe(0);
        expect(await count('fa_state_v1', sid, a.uid)).toBe(0);
        expect([await rows('rosterState', sid, b.uid), await rows('rosterState', sid)]).toEqual(theirs);
    });
});

/* SPEC §5: a board freezes when its owner leaves its season; the season looked at is read-only. */
test.describe('M7 the season looked at cannot be changed', () => {
    async function looking(browser) {
        const it = await expert(browser);
        await rollInto(it.page, ME, 2031);
        await it.page.waitForTimeout(3000);
        await openSeasons(it.page);
        await reloads(it.page, ME, () => row(it.page, 2026).locator('.season-open').click());
        await expect(banner(it.page)).toContainText('2026 is here to look at', { timeout: 30_000 });
        return { ...it, sid: await sidOf(2026) };
    }
    const stored = async sid => JSON.stringify([
        await rows('fa_state_v1', sid), await rows('rosterState', sid),
        await Promise.all((await boardsOf(sid)).map(async b => [b.id, await collection(`boards/${b.id}/entries`)])),
    ]);
    for (const [stage, name] of [['free agency', 'Free Agency'], ['roster', 'Roster']]) {
        test(`bad: ${stage} offers no way to change a row, and nothing is written`, { tag: ['@SPECS:chart-rows', '@GUIDE:chart-rows', '@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
            const { page, uid, sid } = await looking(browser);
            const before = await stored(sid);
            await tab(page, name).click();
            await expect(spots(page).first()).toBeVisible();
            await expect(page.locator('.rv-pos-ctrl').getByRole('button', { name: '+' })).toHaveCount(0);
            await page.waitForTimeout(3000);
            expect(await stored(sid)).toBe(before);
            expect(await rows(stage === 'roster' ? 'rosterState' : 'fa_state_v1', sid, uid)).toEqual({});
        });
    }
    /* A board of one\x27s own, edited in 2026 and then left behind: only the season can be what holds it. */
    test('bad: a board of one\x27s own takes no drag, tag or round once its season is left', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
        await setup();
        const { page, uid } = await open(browser, { view: 'scouting', email: ME });
        await expect(page.locator('.sg-row').first()).toBeVisible({ timeout: 45_000 });
        await more(page, 'Copy this board');
        await page.getByLabel('Board Name').fill('Work');
        await page.getByRole('button', { name: 'Create Board', exact: true }).click();
        await expect(page.locator('.new-board')).toHaveCount(0, { timeout: 30_000 });
        const ranked = page.locator('.scouting-rank-row');
        const order = () => page.locator('.scouting-rank-card .player-name').allInnerTexts();
        const tags = page.locator('button.scouting-tag-btn');
        const round = page.locator('.scouting-group-field input');
        const settled = async () => {
            await expect(ranked.nth(4)).toBeVisible({ timeout: 45_000 });
            await page.waitForTimeout(6000);
            return order();
        };
        // The control: in its own season the same board takes all three.
        const first = await settled();
        await dragTo(page, ranked.first(), ranked.nth(3));
        await expect.poll(async () => JSON.stringify(await order())).not.toBe(JSON.stringify(first));
        await page.locator('.scouting-rank-card').first().click();
        await expect(tags.first()).toBeVisible();
        await expect(round.first()).toBeVisible();

        await rollInto(page, ME, 2031);
        await page.waitForTimeout(3000);
        await openSeasons(page);
        await reloads(page, ME, () => row(page, 2026).locator('.season-open').click());
        await expect(banner(page)).toContainText('2026 is here to look at', { timeout: 30_000 });
        await tab(page, 'Scouting').click();
        await expect(page.getByRole('group', { name: 'Board', exact: true }).getByRole('button', { name: /^Work/ })).toBeVisible();
        const sid = await sidOf(2026);
        const stored = async () => JSON.stringify(await Promise.all(Object.entries(await collection('boards'))
            .filter(([, b]) => b.s === sid && b.o === uid).map(async ([id]) => [id, await collection(`boards/${id}/entries`)])));
        const before = await stored();
        const shown = await settled();
        await dragTo(page, ranked.first(), ranked.nth(3));
        // The address still names the player opened before: a click on an open one closes him.
        const panel = page.locator('.side-panel.right-panel');
        if (!await panel.count()) await page.locator('.scouting-rank-card').first().click();
        await expect(panel).toBeVisible();
        await expect(tags).toHaveCount(0);
        await expect(round).toHaveCount(0);
        await page.waitForTimeout(3000);
        expect(await order()).toEqual(shown);
        expect(await stored()).toBe(before);
    });
});

const showMoves = page => page.getByRole('button', { name: /Make it the show/i });

test.describe('M8 work in a year, make it the show\x27s', () => {
    async function twoSeasons(browser) {
        const a = await expert(browser);
        await rollInto(a.page, ME, 2031);
        await put(`admins/${BOSS}`, { addedBy: 'test-harness' });
        return a;
    }
    test('happy: an admin moves the show and a viewer\x27s open page is told', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
        await twoSeasons(browser);
        const boss = await open(browser, { email: BOSS });
        const viewer = await open(browser);
        await openSeasons(boss.page);
        await showMoves(boss.page).click();
        await reloads(boss.page, BOSS, () => boss.page.getByRole('button', { name: 'Move the show', exact: true }).click());
        const made = (await seasons()).find(s => s.y === 2031);
        await expect.poll(async () => (await doc('settings/show')).s).toBe(made.id);
        await expect(viewer.page.locator('.app-toast')).toContainText('The show moved to 2031', { timeout: 30_000 });
    });
    test('bad: a non-admin is not offered to move the show', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in', '@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
        const { page } = await twoSeasons(browser);
        await openSeasons(page);
        await expect(row(page, 2026)).toBeVisible();
        await expect(showMoves(page)).toHaveCount(0);
    });
    test('bad: cancel leaves the show where it is', { tag: ['@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
        await twoSeasons(browser);
        const boss = await open(browser, { email: BOSS });
        const before = (await doc('settings/show')).s;
        await openSeasons(boss.page);
        await showMoves(boss.page).click();
        await boss.page.locator('.modal-content', { hasText: 'Move the show to' }).getByRole('button', { name: 'Cancel' }).click();
        await boss.page.waitForTimeout(3000);
        expect((await doc('settings/show')).s).toBe(before);
    });
});

test.describe('M7 look at another season', () => {
    test('happy: it opens read-only and says so, also after a reload', { tag: ['@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
        const { page, uid } = await expert(browser);
        await rollInto(page, ME, 2031);
        await page.waitForTimeout(3000);
        await openSeasons(page);
        await reloads(page, ME, () => row(page, 2026).locator('.season-open').click());
        await expect(banner(page)).toContainText('2026 is here to look at', { timeout: 30_000 });
        await page.reload();
        await loaded(page, ME);
        await expect(banner(page)).toContainText('2026 is here to look at', { timeout: 30_000 });
        expect(await workingYear(uid)).toBe(2031);
    });
    test('bad: the season already open cannot be opened again', { tag: ['@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
        const { page } = await expert(browser);
        await openSeasons(page);
        await expect(row(page, 2026).locator('.season-open')).toBeDisabled();
    });
    test('bad: with only one season there is nothing to roll back to', { tag: ['@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
        const { page } = await expert(browser);
        await openSeasons(page);
        await expect(rollBack(page)).toBeDisabled();
        await expect(modal(page)).toContainText('Nothing to go back to');
    });
});
