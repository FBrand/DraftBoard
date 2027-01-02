/** A pick number two players hold: the warning, its link and "Keep this one". */
import { collection, put, putAll } from '../../shared/emulator.mjs';
import { test, expect, open, loaded } from '../../shared/harness';
import { more } from '../../support/header';

const LEAD = 'lead@example.com';
const OTHER = 'second@example.com';
const T = (...g) => g.flatMap(x => [`@SPECS:${x}`, `@GUIDE:${x}`]);
const banner = page => page.locator('.season-banner', { hasText: 'Pick 1 is held twice.' });
const twice = page => page.locator('.tracker-twice');
const held = async () => Object.values(await collection('players')).filter(p => p.y === 2026 && p.k != null).map(p => p.n).sort();

async function setup(browser, { email = LEAD } = {}) {
    const s = Object.entries(await collection('seasons')).find(([, x]) => x.y === 2026)[0];
    await put('settings/show', { s });
    const players = Object.entries(await collection('players')).filter(([, p]) => p.y === 2026);
    await putAll(players.map(([id, p]) => [`players/${id}`,
        Object.fromEntries(Object.entries(p).filter(([k]) => !['y', 'k', 't', 'u', 'd'].includes(k)))]));
    const [[one, a], [two, b]] = players;
    await put(`players/${one}`, { ...a, y: 2026, k: 1, t: 'LV' });
    await put(`players/${two}`, { ...b, y: 2026, k: 1, t: 'NYJ' });
    await put(`draft_state/${s}`, { value: { currentPick: 2, ourPicksLeft: [9, 29], remotePicks: [] } });
    const { page } = await open(browser, { email });
    await page.setViewportSize({ width: 1800, height: 1200 });
    if (email === LEAD) {
        await more(page, 'Run official Draft');
        await expect(page.locator('.lead-control')).toHaveText('You are leading', { timeout: 30_000 });
    }
    await page.waitForTimeout(3000);
    return { page, a: a.n, b: b.n };
}
const keep = (page, name) => twice(page).locator('.tracker-pick', { hasText: name }).getByRole('button', { name: 'Keep this one' }).click();

test.describe('D19 keep one of two', () => {
    test('happy: the other leaves the pick, and it is kept after a reload', { tag: T('draft', 'draft-lead') }, async ({ browser }) => {
        const { page, b } = await setup(browser);
        await keep(page, b);
        await expect.poll(held, { timeout: 30_000 }).toEqual([b]);
        await page.reload();
        await loaded(page, LEAD);
        await expect(twice(page)).toHaveCount(0);
        expect(await held()).toEqual([b]);
    });
    test('bad: Undo gives the pick back to both', { tag: T('draft', 'draft-lead', 'undo') }, async ({ browser }) => {
        const { page, a, b } = await setup(browser);
        await keep(page, b);
        await expect.poll(held, { timeout: 30_000 }).toEqual([b]);
        await page.getByRole('button', { name: 'Undo', exact: true }).click();
        await expect.poll(held, { timeout: 30_000 }).toEqual([a, b].sort());
    });
    test('bad: one who does not lead the draft is not offered it', { tag: T('draft', 'draft-lead') }, async ({ browser }) => {
        const { page } = await setup(browser, { email: OTHER });
        await expect(page.getByRole('button', { name: 'Keep this one' })).toHaveCount(0);
    });
});

test.describe('D20 the warning\'s link', () => {
    test('happy: from the full board it brings both picks into sight', { tag: T('draft', 'draft-lead', 'navigation') }, async ({ browser }) => {
        const { page } = await setup(browser);
        await page.getByRole('button', { name: '⛶ Full Board' }).click();
        await expect(twice(page)).toBeHidden();
        await banner(page).getByRole('button').click();
        await expect(twice(page)).toBeVisible();
    });
    test('bad: it chooses nothing itself', { tag: T('draft', 'draft-lead') }, async ({ browser }) => {
        const { page, a, b } = await setup(browser);
        await banner(page).getByRole('button').click();
        await page.waitForTimeout(2000);
        expect(await held()).toEqual([a, b].sort());
    });
    test('bad: it is gone once one is kept', { tag: T('draft', 'draft-lead') }, async ({ browser }) => {
        const { page, b } = await setup(browser);
        await keep(page, b);
        await expect(banner(page)).toHaveCount(0, { timeout: 30_000 });
    });
});
