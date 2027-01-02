/**
 * The whole class, ten boards and ten experts: what the small class of the other tests cannot show.
 * Rows D1, D12, M9 and M12 of tests/golive/INVENTORY.md at full size.
 */
import { readFileSync } from 'node:fs';
import { collection, doc, put, putAll, remove } from '../../shared/emulator.mjs';
import { test, expect, open, loaded, pick, openSeasons, reloads } from '../../shared/harness';
import { downloadBackup, importBackup, more } from '../../support/header';

const BOSS = 'boss@example.com';
const full = JSON.parse(readFileSync('public/seed-snapshot.json', 'utf8')).collections;
const CLASS = Object.values(full.players).filter(p => p.y === 2026).length;
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const headline = page => page.locator('.pick-info:visible').first();
const taken = async () => Object.values(await collection('players')).filter(p => p.y === 2026 && p.k != null).length;

test.beforeEach(async () => {
    const docs = Object.entries(full).flatMap(([path, entries]) => Object.entries(entries).map(([id, f]) => [`${path}/${id}`, f]));
    const consensus = full['boards/b_consensus_s_2026/entries'];
    for (let n = 3; n <= 9; n += 1) {
        docs.push([`boards/b_2026_e${n}`, { ...full.boards.b_2026_dan, a: `a_e${n}`, g: `e${n}`, l: `Expert ${n}` }]);
        docs.push([`authors/a_e${n}`, { n: `Expert ${n}` }]);
        docs.push(...Object.entries(consensus).map(([id, f]) => [`boards/b_2026_e${n}/entries/${id}`, f]));
    }
    for (let i = 0; i < docs.length; i += 300) await putAll(docs.slice(i, i + 300));
    const s = await season();
    await put('settings/show', { s });
    await put(`admins/${BOSS}`, { addedBy: 'test-harness' });
    /* Before the first pick. */
    const class26 = Object.entries(await collection('players')).filter(([, p]) => p.y === 2026);
    await putAll(class26.map(([id, p]) => [`players/${id}`, Object.fromEntries(Object.entries(p).filter(([k]) => !['k', 't', 'u', 'd'].includes(k)))]));
    await put(`draft_state/${s}`, { value: { currentPick: 1, ourPicksLeft: [9, 29], remotePicks: [] } });
});

const boss = (browser, view) => open(browser, { view, email: BOSS });

for (const [view, ready, least] of [
    ['draft', '.left-panel .player-card', 100],
    ['scouting', '.player-card', 100],
    ['udfa', '.player-card', 1],
    ['roster', '.roster-grid .rv-slot.filled', 60],
    ['fa', '.roster-grid .rv-slot.filled', 60],
]) {
    test(`full size: ${view} comes up within a minute, with everything and no error`, { tag: ['@SPECS:navigation', '@GUIDE:navigation', '@SPECS:draft', '@GUIDE:draft', '@SPECS:udfa', '@GUIDE:udfa'] }, async ({ browser }) => {
        test.setTimeout(5 * 60_000);
        const { page } = await boss(browser, view);
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        const started = Date.now();
        await page.reload();
        await loaded(page, BOSS);
        await expect.poll(() => page.locator(ready).count(), { timeout: 60_000 }).toBeGreaterThanOrEqual(least);
        console.log(`${view}: ${Date.now() - started} ms, ${await page.locator(ready).count()} of a class of ${CLASS}`);
        expect(Date.now() - started).toBeLessThan(60_000);
        expect(errors).toEqual([]);
    });
}

test('full size: a pick reaches a follower within ten seconds', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
    test.setTimeout(5 * 60_000);
    const { page: viewer } = await open(browser);
    const { page } = await boss(browser, 'draft');
    await more(page, 'Run official Draft');
    await expect(page.locator('.lead-control')).toHaveText('You are leading', { timeout: 60_000 });
    await pick(page);
    await expect(headline(viewer)).toContainText('#2', { timeout: 10_000 });
    await expect.poll(taken).toBe(1);
});

test('full size: a backup is written, a lost entry is restored from it, the draft is reset', { tag: ['@SPECS:draft', '@GUIDE:draft', '@SPECS:backup', '@GUIDE:backup', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
    test.setTimeout(15 * 60_000);
    const { page } = await boss(browser, 'draft');
    await more(page, 'Run official Draft');
    await expect(page.locator('.lead-control')).toHaveText('You are leading', { timeout: 60_000 });
    await pick(page);
    await expect.poll(taken).toBe(1);
    const file = await downloadBackup(page, test.info().outputPath('full.json'));
    const [id, was] = Object.entries(await collection('boards/b_consensus_s_2026/entries'))[0];
    await remove(`boards/b_consensus_s_2026/entries/${id}`);
    await page.reload();
    await loaded(page, BOSS);
    await importBackup(page, file);
    const dialog = page.locator('.restore-dialog');
    await expect(dialog.getByRole('button', { name: 'Restore ticked' })).toBeEnabled({ timeout: 120_000 });
    await dialog.getByRole('button', { name: 'Restore ticked' }).click();
    await expect(page.getByText(/^Restored:/)).toBeVisible({ timeout: 120_000 });
    await expect.poll(async () => (await doc(`boards/b_consensus_s_2026/entries/${id}`))?.r).toBe(was.r);
    await page.reload();
    await loaded(page, BOSS);
    await more(page, 'Reset Draft');
    await page.getByLabel('Back up first').uncheck();
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await expect.poll(taken, { timeout: 90_000 }).toBe(0);
});

test('full size: the season rolls over, with the roster carried and the new board empty', { tag: ['@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
    test.setTimeout(10 * 60_000);
    const { page } = await boss(browser, 'draft');
    await openSeasons(page);
    await page.locator('#season-year').fill('2027');
    await reloads(page, BOSS, () => page.getByRole('button', { name: /Roll over/i }).click());
    await expect.poll(async () => Object.values(await collection('seasons')).map(s => s.y).sort(), { timeout: 60_000 }).toEqual([2026, 2027]);
    const next = Object.entries(await collection('seasons')).find(([, s]) => s.y === 2027)[0];
    await expect.poll(async () => Object.keys(await collection(`seasons/${next}/charts/rosterState/scopes/official/rows`)).length, { timeout: 60_000 }).toBeGreaterThan(10);
    /* The roster carries into free agency (SPEC §12.3): the new official roster has the rows and no players. */
    await expect.poll(async () => Object.values(await collection(`seasons/${next}/charts/fa_state_v1/scopes/official/rows`))
        .flatMap(r => r.s ?? []).filter(s => s?.i).length, { timeout: 60_000 }).toBeGreaterThan(40);
    await expect(page.locator('.left-panel .player-card')).toHaveCount(0, { timeout: 60_000 });
});
