/** Filling a chart from the other stages: row F6 of tests/golive/INVENTORY.md (USER_GUIDE: "fills only empty spots"). */
import { collection, put } from '../../shared/emulator.mjs';
import { test, expect, open, loaded } from '../../shared/harness';
import { more } from '../../support/header';
import { dragTo } from '../../fast/helpers';

const ME = 'second@example.com';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const tab = (page, name) => page.locator('.view-tabbar button', { hasText: name });
const shown = page => page.locator('.roster-body');

async function expert(browser, view) {
    await put('settings/show', { s: await season() });
    const it = await open(browser, { view, email: ME });
    await it.page.setViewportSize({ width: 2400, height: 2400 });
    await expect(it.page.locator('.roster-grid .rv-slot.filled').first()).toBeVisible({ timeout: 45_000 });
    await it.page.waitForTimeout(3000);
    /** Every filled place of this expert's chart, "row:index=player". */
    const places = async (stage) => {
        const base = `seasons/${await season()}/charts/${stage}/scopes/${it.uid}`;
        const found = [];
        for (const [id, r] of Object.entries(await collection(`${base}/rows`))) (r.s ?? []).forEach((s, n) => { if (s?.i) found.push(`${id}:${n}=${s.i}`); });
        for (const [id, d] of Object.entries(await collection(`${base}/bands`))) {
            Object.values(d).filter(Array.isArray).forEach(list => list.forEach((s, n) => { if (s?.i) found.push(`${id}:${n}=${s.i}`); }));
        }
        return found.sort();
    };
    const rowLabels = async (stage) => Object.values(await collection(`seasons/${await season()}/charts/${stage}/scopes/${it.uid}/rows`)).map(r => r.l).sort();
    return { ...it, places, rowLabels };
}
const idOf = async name => Object.entries(await collection('players')).find(([, p]) => p.n === name)?.[0];
async function addCandidate(page, name, position) {
    await page.locator('button', { hasText: '+ Add Candidate' }).first().click();
    const modal = page.locator('.modal-content');
    await modal.getByLabel('Player Name').fill(name);
    await modal.getByLabel('Position', { exact: true }).fill(position);
    await modal.getByRole('button', { name: 'Add as FA Target', exact: true }).click();
    await expect(shown(page)).toContainText(name.split(' ').at(-1));
    await page.waitForTimeout(3000);
}
const sync = async (page) => {
    await more(page, 'Sync from FA/Draft/UDFA');
    await page.waitForTimeout(4000);
};
const addRow = async (page, label) => {
    await page.getByRole('button', { name: '+ Add Position' }).first().click();
    await page.locator('.modal-content', { hasText: 'Add Offense Position' }).locator('input').fill(label);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(3000);
};

test.describe('F6 sync from FA, draft and UDFA', () => {
    /** An expert with one more free agency candidate than the roster knows. */
    async function ready(browser) {
        const it = await expert(browser, 'fa');
        await addCandidate(it.page, 'Gary Gunner', 'WR');
        await tab(it.page, 'Roster').click();
        await expect(it.page.getByRole('button', { name: '+ Sign Player' })).toBeVisible({ timeout: 30_000 });
        await it.page.waitForTimeout(3000);
        /* Every receiver row is full as seeded: one spot more, so that there is somewhere to go. */
        await it.page.locator('.rv-pos-ctrl').first().getByRole('button', { name: '+' }).click();
        await it.page.waitForTimeout(3000);
        return it;
    }

    test('F6 happy: the candidate arrives on the roster, once, and is there after a reload', { tag: ['@SPECS:chart-versions', '@GUIDE:chart-versions', '@SPECS:udfa', '@GUIDE:udfa'] }, async ({ browser }) => {
        const it = await ready(browser);
        await expect(shown(it.page)).not.toContainText('Gunner');
        await sync(it.page);
        const id = await idOf('Gary Gunner');
        await expect.poll(async () => (await it.places('rosterState')).filter(p => p.endsWith(`=${id}`)).length, { timeout: 30_000 }).toBe(1);
        await it.page.reload();
        await loaded(it.page, ME);
        await expect(shown(it.page)).toContainText('Gunner', { timeout: 45_000 });
    });
    test('F6 bad: nobody who stood on the roster is moved, removed or doubled', { tag: ['@SPECS:chart-versions', '@GUIDE:chart-versions', '@SPECS:udfa', '@GUIDE:udfa'] }, async ({ browser }) => {
        const it = await ready(browser);
        /* The first change makes the chart one's own, so that there is a "before" to compare with. */
        await it.page.locator('.rv-pos-ctrl button', { hasText: '+' }).first().click();
        await expect.poll(async () => (await it.places('rosterState')).length, { timeout: 30_000 }).toBeGreaterThan(0);
        await it.page.waitForTimeout(3000);
        const before = await it.places('rosterState');
        await sync(it.page);
        const after = await it.places('rosterState');
        expect(before.filter(p => !after.includes(p))).toEqual([]);
        const who = after.map(p => p.split('=')[1]);
        expect(who.filter((id, n) => who.indexOf(id) !== n)).toEqual([]);
    });
    test('F6 bad: run a second time it adds nobody and says so', { tag: ['@SPECS:chart-versions', '@GUIDE:chart-versions', '@SPECS:udfa', '@GUIDE:udfa'] }, async ({ browser }) => {
        const it = await ready(browser);
        await sync(it.page);
        const once = await it.places('rosterState');
        await more(it.page, 'Sync from FA/Draft/UDFA');
        await expect(it.page.locator('body')).toContainText(/Nothing placed|Nothing to sync/);
        await it.page.waitForTimeout(3000);
        expect(await it.places('rosterState')).toEqual(once);
    });
    test('F6 bad: cut on purpose, a player is not brought back by a sync', { tag: ['@SPECS:chart-versions', '@GUIDE:chart-versions', '@SPECS:udfa', '@GUIDE:udfa'] }, async ({ browser }) => {
        const it = await ready(browser);
        await sync(it.page);
        const card = it.page.locator('.roster-grid .rv-slot.filled', { hasText: 'Gunner' }).first();
        await dragTo(it.page, card, it.page.locator('.roster-cuts').first());
        await expect(it.page.locator('.roster-cuts').first()).toContainText('Gunner');
        await it.page.waitForTimeout(3000);
        const before = await it.places('rosterState');
        await sync(it.page);
        expect(await it.places('rosterState')).toEqual(before);
    });
});

test.describe('F6 import positions from the roster', () => {
    async function ready(browser) {
        const it = await expert(browser, 'roster');
        await addRow(it.page, 'WR.Q');
        await tab(it.page, 'Free Agency').click();
        await expect(it.page.getByRole('button', { name: '+ Add Candidate' })).toBeVisible({ timeout: 30_000 });
        await it.page.waitForTimeout(3000);
        return it;
    }
    const names = page => page.locator('.roster-grid .rv-pos-cell').allInnerTexts();
    const has = async page => (await names(page)).filter(t => t.includes('WR.Q')).length;

    test('F6 happy: the row the roster has is added, players stay, and it is there after a reload', { tag: ['@SPECS:chart-rows', '@GUIDE:chart-rows', '@SPECS:chart-versions', '@GUIDE:chart-versions'] }, async ({ browser }) => {
        const it = await ready(browser);
        expect(await has(it.page)).toBe(0);
        const cards = await it.page.locator('.roster-grid .rv-slot.filled').allInnerTexts();
        await more(it.page, 'Import Positions from Roster');
        await expect.poll(() => has(it.page)).toBe(1);
        await it.page.waitForTimeout(3000);
        await it.page.reload();
        await loaded(it.page, ME);
        await expect.poll(() => has(it.page), { timeout: 45_000 }).toBe(1);
        expect((await it.page.locator('.roster-grid .rv-slot.filled').allInnerTexts()).sort()).toEqual(cards.sort());
    });
    test('F6 bad: run twice, the row is there once', { tag: ['@SPECS:chart-rows', '@GUIDE:chart-rows', '@SPECS:chart-versions', '@GUIDE:chart-versions'] }, async ({ browser }) => {
        const it = await ready(browser);
        await more(it.page, 'Import Positions from Roster');
        await expect.poll(() => has(it.page)).toBe(1);
        await it.page.waitForTimeout(3000);
        const rows = await names(it.page);
        await more(it.page, 'Import Positions from Roster');
        await it.page.waitForTimeout(3000);
        expect(await names(it.page)).toEqual(rows);
    });
    test('F6 bad: with nothing to take, the chart is unchanged', { tag: ['@SPECS:chart-versions', '@GUIDE:chart-versions'] }, async ({ browser }) => {
        const it = await expert(browser, 'fa');
        await more(it.page, 'Import Positions from Roster');
        await it.page.waitForTimeout(2000);
        const rows = await names(it.page);
        await more(it.page, 'Import Positions from Roster');
        await it.page.waitForTimeout(3000);
        expect(await names(it.page)).toEqual(rows);
    });
});
