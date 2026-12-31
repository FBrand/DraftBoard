/** Signing into the roster and adding free agency candidates: rows F2a to F2d of tests/golive/INVENTORY.md. */
import { collection, put } from '../../shared/emulator.mjs';
import { test, expect, open, loaded } from '../../shared/harness';

const ME = 'second@example.com';
const season = async y => Object.entries(await collection('seasons')).find(([, s]) => s.y === y)[0];

const ACTIONS = [
    ['F2a', 'Sign FA', 'roster', 'rosterState', '+ Sign Player'],
    ['F2b', 'Trade', 'roster', 'rosterState', '+ Sign Player'],
    ['F2c', 'Add as FA Target', 'fa', 'fa_state_v1', '+ Add Candidate'],
    ['F2d', 'Add as Trade Target', 'fa', 'fa_state_v1', '+ Add Candidate'],
];

for (const [id, button, view, stage, opener] of ACTIONS) {
    test.describe(`${id} ${button}`, () => {
        async function form(browser) {
            const s = await season(2026);
            await put('settings/show', { s });
            const it = await open(browser, { view, email: ME });
            await expect(it.page.locator('.roster-grid .rv-slot.filled').first()).toBeVisible({ timeout: 45_000 });
            const base = `seasons/${s}/charts/${stage}/scopes/${it.uid}`;
            const called = async name => Object.entries(await collection('players')).filter(([, p]) => p.n === name).map(([i]) => i);
            /** How many places on their chart hold this person. */
            const places = async (name) => {
                const ids = await called(name);
                const lists = [
                    ...Object.values(await collection(`${base}/rows`)).map(r => r.s ?? []),
                    ...Object.values(await collection(`${base}/bands`)).flatMap(d => Object.values(d).filter(Array.isArray)),
                ];
                return lists.flat().filter(slot => slot && ids.includes(slot.i)).length;
            };
            await it.page.locator('button', { hasText: opener }).first().click();
            const modal = it.page.locator('.modal-content');
            const act = () => modal.getByRole('button', { name: button, exact: true });
            const fill = async (name, position) => {
                await modal.getByLabel('Player Name').fill(name);
                await modal.getByLabel('Position', { exact: true }).fill(position);
            };
            return { ...it, called, places, modal, act, fill };
        }

        test('happy: placed on the chart, once, and still there after a reload', { tag: ['@SPECS:add-players', '@GUIDE:add-players', '@SPECS:udfa', '@GUIDE:udfa'] }, async ({ browser }) => {
            const it = await form(browser);
            await it.fill('Gary Gunner', 'WR');
            await it.act().click();
            await expect(it.modal).toHaveCount(0);
            await expect.poll(() => it.places('Gary Gunner'), { timeout: 30_000 }).toBe(1);
            await it.page.reload();
            await loaded(it.page, ME);
            await expect(it.page.locator('.roster-body')).toContainText('Gunner', { timeout: 45_000 });
            expect(await it.places('Gary Gunner')).toBe(1);
            expect((await it.called('Gary Gunner')).length).toBe(1);
        });
        test('bad: with no name or no position it cannot be pressed', { tag: ['@SPECS:add-players', '@GUIDE:add-players', '@SPECS:udfa', '@GUIDE:udfa'] }, async ({ browser }) => {
            const it = await form(browser);
            await expect(it.act()).toBeDisabled();
            await it.fill('Gary Gunner', '');
            await expect(it.act()).toBeDisabled();
            await it.fill('', 'WR');
            await expect(it.act()).toBeDisabled();
        });
        test('bad: a position no row takes goes to the Cut Panel and says why', { tag: ['@SPECS:add-players', '@GUIDE:add-players', '@SPECS:chart-rows', '@GUIDE:chart-rows', '@SPECS:udfa', '@GUIDE:udfa'] }, async ({ browser }) => {
            const it = await form(browser);
            await it.fill('Gary Gunner', 'GUNNER');
            await it.act().click();
            await expect(it.page.locator('.roster-cuts')).toContainText('Gunner');
            await expect(it.page.getByText(/no depth-chart row takes GUNNER/)).toBeVisible();
            await expect.poll(() => it.places('Gary Gunner'), { timeout: 30_000 }).toBe(1);
        });
       
        /* The user decided: one player is never signed twice. */
        test('bad: signed a second time, they stand on the chart once', { tag: ['@SPECS:add-players', '@GUIDE:add-players', '@SPECS:udfa', '@GUIDE:udfa'] }, async ({ browser }) => {
            const it = await form(browser);
            await it.fill('Gary Gunner', 'WR');
            await it.act().click();
            await expect.poll(() => it.places('Gary Gunner'), { timeout: 30_000 }).toBe(1);
            await it.page.locator('button', { hasText: opener }).first().click();
            await it.fill('Gary Gunner', 'WR');
            const known = it.page.getByRole('listbox', { name: 'Who is this' }).getByRole('option', { name: /Gary Gunner/ });
            if (await known.count()) await known.first().click();
            await expect(it.act()).toBeDisabled();
            await expect(it.modal).toContainText('Already on this chart');
            await it.page.waitForTimeout(3000);
            expect({ people: (await it.called('Gary Gunner')).length, places: await it.places('Gary Gunner') }).toEqual({ people: 1, places: 1 });
        });
        test('bad: closed without pressing it, nobody is added', { tag: ['@SPECS:add-players', '@GUIDE:add-players', '@SPECS:udfa', '@GUIDE:udfa'] }, async ({ browser }) => {
            const it = await form(browser);
            await it.fill('Gary Gunner', 'WR');
            await it.page.keyboard.press('Escape');
            await expect(it.modal).toHaveCount(0);
            await it.page.waitForTimeout(3000);
            expect(await it.called('Gary Gunner')).toEqual([]);
        });
    });
}
