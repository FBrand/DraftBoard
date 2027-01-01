import { collection, put } from './emulator.mjs';
import { test, expect, loaded } from './harness';
import { freshDraft, lead } from './draftSetup';

const LEAD = 'lead@example.com';

test('a pick two players hold shows both, and one is kept', async ({ browser }) => {
    test.setTimeout(180_000);
    const s = await freshDraft();
    const players = Object.entries(await collection('players')).filter(([, p]) => p.z?.includes(s));
    const [[one, a], [two, b]] = players;
    await put(`players/${one}`, { ...a, y: 2026, k: 1, t: 'LV' });
    await put(`players/${two}`, { ...b, y: 2026, k: 1, t: 'NYJ' });
    await put(`draft_state/${s}`, { value: { currentPick: 2, ourPicksLeft: [9, 29], remotePicks: [] } });

    const { page } = await lead(browser, LEAD);
    const twice = page.locator('.tracker-twice');
    await expect(page.locator('.season-banner', { hasText: 'Pick 1 is held twice.' })).toBeVisible();
    await expect(twice.locator('.tracker-pick')).toHaveCount(2);
    await expect(page.locator('.pick-swap')).toHaveCount(0);

    await twice.locator('.tracker-pick', { hasText: b.n }).getByRole('button', { name: 'Keep this one' }).click();
    const held = async () => Object.values(await collection('players')).filter(p => p.y === 2026 && p.k != null).map(p => p.n);
    await expect.poll(held, { timeout: 30_000 }).toEqual([b.n]);
    await expect(twice).toHaveCount(0);

    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect.poll(async () => (await held()).length, { timeout: 30_000 }).toBe(2);
    await page.reload();
    await loaded(page, LEAD);
    await expect(twice.locator('.tracker-pick')).toHaveCount(2);
});
