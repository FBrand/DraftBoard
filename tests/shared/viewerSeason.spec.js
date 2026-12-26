import { collection, doc, put } from './emulator.mjs';
import { test, expect, open, signIn, rollOver as expertRollOver, openSeasons } from './harness';
import {
    addPlayers, expectRound, expectTagged, ownLayer, draft, place, reload, reloading, renamesOnlyOwn,
    rollBack, rollOver, row, seasonRows, tab, tag, view,
} from '../support/viewer';
import { boardOption } from '../support/header';

const EXPERT = 'lead@example.com';
const of = async (path, year) => Object.entries(await collection(path)).find(([, s]) => s.y === year);

/** An expert renames a player of the 2026 class who is also on the roster. */
async function correct(name) {
    const [id, record] = Object.entries(await collection('players')).find(([, p]) => p.n === 'Mansoor Delane' || p.n?.startsWith('Mansoor'));
    await put(`players/${id}`, { ...record, n: name });
    return id;
}

test('"Viewe should be able to create new season for themselves!": nothing of the experts changes', async ({ browser }) => {
    test.setTimeout(180_000);
    const viewer = (await open(browser, { view: 'roster' })).page;
    const before = { seasons: await collection('seasons'), players: await collection('players'), show: await doc('settings/show') };
    const year = await rollOver(viewer);

    expect((await seasonRows(viewer)).find(r => r.startsWith(String(year)))).toMatch(/yours/i);
    expect({ seasons: await collection('seasons'), players: await collection('players'), show: await doc('settings/show') }).toEqual(before);
    expect(Object.keys((await ownLayer(viewer, 'firebase')).players ?? {}), 'no published player is copied').toEqual([]);
    const expert = (await open(browser, { view: 'roster', email: EXPERT })).page;
    expect((await seasonRows(expert)).filter(r => r.startsWith(String(year)))).toEqual([]);

    const id = await correct('Mansoor Corrected');
    // In the new season he comes from the roster just left. The slot keeps the name it was
    // filled with, for everybody, so his card is where a correction shows.
    await tab(viewer, 'fa');
    await viewer.locator('.rv-slot.filled', { hasText: 'Delane' }).first().click({ button: 'right' });
    await expect(viewer.locator('.modal-overlay')).toContainText('Mansoor Corrected', { timeout: 30_000 });
    await viewer.keyboard.press('Escape');
    await view(viewer, year - 1);
    await tab(viewer, 'scouting');
    await expect(row(viewer, 'Mansoor Corrected')).toBeVisible({ timeout: 30_000 });
    expect((await ownLayer(viewer, 'firebase')).players?.[id]).toBeUndefined();
});

test('"local and official seasons merge once both are present": an expert starts the year the viewer started', async ({ browser }) => {
    test.setTimeout(240_000);
    const viewer = (await open(browser, { view: 'scouting' })).page;
    const year = await rollOver(viewer);
    await tab(viewer, 'scouting');
    await addPlayers(viewer, ['Viewer Alpha', 'Viewer Beta', 'Viewer Gamma']);
    await tag(viewer, 'Viewer Alpha');
    await place(viewer, 'Viewer Beta', 2);
    await tab(viewer, 'draft');
    await tab(viewer, 'scouting');
    await place(viewer, 'Viewer Gamma', 3);
    await tab(viewer, 'draft');
    await draft(viewer, 'Viewer Gamma');

    const expert = (await open(browser, { view: 'draft', email: EXPERT })).page;
    await expertRollOver(expert, EXPERT, year);
    const [season] = await of('seasons', year);
    const board = `b_consensus_${season}`;
    const mine = (await ownLayer(viewer, 'firebase')).players ?? {};
    for (const [name, round] of [['Viewer Alpha', 3], ['Viewer Beta', 4]]) {
        const id = Object.keys(mine).find(key => mine[key].n === name);
        await put(`players/${id}`, { ...mine[id], z: [season], i: [season] });
        await put(`boards/${board}/entries/${id}`, { p: 'QB', r: round, i: 1 });
    }

    await reload(viewer);
    expect((await seasonRows(viewer)).filter(r => r.startsWith(String(year)))).toHaveLength(1);
    await viewer.locator('.top-panel').getByRole('button', { name: /^More/ }).click();
    await expect(viewer.getByRole('menuitem', { name: 'Follow the live draft' })).toBeVisible();
    await viewer.keyboard.press('Escape');
    await tab(viewer, 'scouting');
    await expect(boardOption(viewer, 'Consensus')).toHaveCount(1);
    await expectTagged(viewer, 'Viewer Alpha');
    await expectRound(viewer, 'Viewer Alpha', 3);
    await expectRound(viewer, 'Viewer Beta', 2);
});

test('a viewer joins a year the experts started, and keeps seeing their corrections', async ({ browser }) => {
    test.setTimeout(180_000);
    const expert = (await open(browser, { view: 'draft', email: EXPERT })).page;
    await expertRollOver(expert, EXPERT, 2027);
    const viewer = (await open(browser, { view: 'roster' })).page;
    await view(viewer, 2027);
    await rollOver(viewer, 2027);
    await correct('Mansoor Corrected');
    await view(viewer, 2026);
    await tab(viewer, 'scouting');
    await expect(row(viewer, 'Mansoor Corrected')).toBeVisible({ timeout: 30_000 });
});

test('"can do everything": a viewer rolls back the season only they have', async ({ browser }) => {
    test.setTimeout(180_000);
    const viewer = (await open(browser, { view: 'roster' })).page;
    const before = await collection('seasons');
    const official = () => viewer.locator('.rv-slot.filled .rv-slot-name').allInnerTexts();
    await expect(viewer.locator('.rv-slot.filled').first()).toBeVisible();
    const roster = await official();
    await tab(viewer, 'draft');
    const picks = await viewer.locator('.pick-section').innerText();
    const year = await rollOver(viewer);
    await rollBack(viewer);
    expect((await seasonRows(viewer)).filter(r => r.startsWith(String(year)))).toEqual([]);
    expect(await collection('seasons')).toEqual(before);

    const layer = await ownLayer(viewer, 'firebase');
    const left = Object.entries(layer).filter(([path, docs]) => path.includes(`s_${year}`) && Object.keys(docs).length);
    expect(left.map(([path]) => path), 'nothing of that year is left in their browser').toEqual([]);
    expect(Object.keys(layer.players ?? {})).toEqual([]);
    await tab(viewer, 'draft');
    await expect(viewer.locator('.pick-section')).toHaveText(picks, { useInnerText: true });
    await tab(viewer, 'roster');
    await expect.poll(official).toEqual(roster);
});

test('a year the experts removed does not count as there', async ({ browser }) => {
    test.setTimeout(240_000);
    const expert = (await open(browser, { view: 'draft', email: EXPERT })).page;
    await expertRollOver(expert, EXPERT, 2027);
    await rollBack(expert);
    await expect.poll(async () => (await of('seasons', 2027))[1].t).toBe('scrapped');

    const viewer = (await open(browser, { view: 'roster' })).page;
    await rollOver(viewer, 2027);
    expect((await seasonRows(viewer)).find(r => r.startsWith('2027'))).toMatch(/yours/i);
    await expertRollOver(expert, EXPERT, 2027);
    await reload(viewer);
    await rollBack(expert);
    await reload(viewer);
    expect((await seasonRows(viewer)).filter(r => r.startsWith('2027'))).toHaveLength(1);
});

test('a player a viewer folds into the experts\x27 stays the experts\x27 player', async ({ browser }) => {
    test.setTimeout(180_000);
    const viewer = (await open(browser, { view: 'scouting' })).page;
    await addPlayers(viewer, ['Delane Copy']);
    await row(viewer, 'Mansoor Delane').click();
    const panel = viewer.locator('.side-panel.right-panel');
    await panel.getByRole('button', { name: 'Edit name, position and school' }).click();
    await panel.getByLabel('Fold a duplicate into this player').fill('Delane Copy');
    await panel.locator('.ap-link', { hasText: 'Delane Copy' }).click();
    await reloading(viewer, () => viewer.locator('.rv-inline-dialog').getByRole('button', { name: 'Merge', exact: true }).click());
    await expect(row(viewer, 'Mansoor Delane')).toBeVisible();
    await expect(viewer.locator('.sg-row', { hasText: 'Delane Copy' })).toHaveCount(0);
    const id = await correct('Mansoor Corrected');
    await reload(viewer);
    await expect(row(viewer, 'Mansoor Corrected')).toBeVisible({ timeout: 30_000 });
    expect((await ownLayer(viewer, 'firebase')).players?.[id]).toBeUndefined();
});

test('an expert who started a year as a visitor still creates it for everybody', async ({ browser }) => {
    test.setTimeout(180_000);
    const page = (await open(browser, { view: 'draft' })).page;
    const year = await rollOver(page);
    await signIn(page, EXPERT);
    await reload(page);
    await openSeasons(page);
    await page.locator('#season-year').fill(String(year));
    await page.locator('.season-modal').getByRole('button', { name: 'Roll over' }).click();
    await expect.poll(async () => !!(await of('seasons', year)), { timeout: 30_000 }).toBe(true);
});

test('a viewer renames their own board and no published one', async ({ browser }) => {
    const viewer = (await open(browser, { view: 'scouting' })).page;
    await renamesOnlyOwn(viewer);
});
