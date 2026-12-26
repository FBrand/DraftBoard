import { collection } from './emulator.mjs';
import { test, expect, open, rollOver } from './harness';
import { tab } from '../support/viewer';

/** "fa to automatically be created on first creation of new season." "fa is not to be initialized empty, roster is!" */
const rows = (season, stage) => collection(`seasons/${season}/charts/${stage}/scopes/official/rows`);
const standing = async (season, stage) => Object.values(await rows(season, stage))
    .flatMap(row => row.s ?? []).filter(Boolean).map(slot => JSON.stringify(slot)).sort();
const holders = async () => Object.entries(await collection('maintainers'))
    .filter(([id, role]) => id.startsWith('s_2027') && role.o);

test('the rollover that creates a season fills official free agency and empties the official roster', async ({ browser }) => {
    test.setTimeout(240_000);
    const [from] = Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026);
    const roster = await standing(from, 'rosterState');
    expect(roster.length).toBeGreaterThan(0);

    const { page } = await open(browser, { view: 'roster', email: 'lead@example.com' });
    await rollOver(page, 'lead@example.com', 2027);

    expect(await standing('s_2027', 'fa_state_v1')).toEqual(roster);
    expect(Object.keys(await rows('s_2027', 'rosterState')).sort()).toEqual(Object.keys(await rows(from, 'rosterState')).sort());
    expect(await standing('s_2027', 'rosterState')).toEqual([]);
    expect(await holders(), 'nobody is left maintaining').toEqual([]);
    await expect(page.locator('.sync-status'), 'no write is refused').toHaveCount(0);
    await tab(page, 'fa');
    await expect(page.getByRole('group', { name: 'Whose free agency', exact: true })
        .getByRole('button', { name: 'Official', exact: true })).toBeVisible({ timeout: 30_000 });

    const before = [await rows('s_2027', 'fa_state_v1'), await rows('s_2027', 'rosterState')];
    const { page: second } = await open(browser, { view: 'roster', email: 'second@example.com' });
    await rollOver(second, 'second@example.com', 2027);
    expect([await rows('s_2027', 'fa_state_v1'), await rows('s_2027', 'rosterState')]).toEqual(before);
});
