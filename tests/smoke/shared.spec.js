import { collection, put, putAll } from '../shared/emulator.mjs';
import { test, expect, open, loaded, pick } from '../shared/harness';
import { more } from '../support/header';
import { dragTo } from '../fast/helpers';

const EXPERT = 'second@example.com';
const LEAD = 'lead@example.com';

/** The show: one records the picks, everybody else watches. */
test('a pick of the lead reaches a viewer who is not signed in, and the database', async ({ browser }) => {
    const [season] = Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026);
    await put('settings/show', { s: season });
    // Back to before the draft: nobody has been picked.
    await putAll(Object.entries(await collection('players')).filter(([, p]) => p.y === 2026)
        .map(([id, p]) => [`players/${id}`,
            Object.fromEntries(Object.entries(p).filter(([k]) => !['y', 'k', 't', 'u', 'd'].includes(k)))]));
    await put(`draft_state/${season}`, { value: { currentPick: 1, ourPicksLeft: [9, 29], remotePicks: [] } });

    const [{ page: viewer }, { page: lead }] = await Promise.all([open(browser), open(browser, { email: LEAD })]);
    await expect(viewer.locator('.pick-info').first()).toContainText('#1');
    await more(lead, 'Run official Draft');
    const name = (await lead.locator('.left-panel .player-card:not(.drafted) .player-name').nth(1).innerText()).trim();
    await pick(lead);
    await expect(viewer.locator('.pick-info').first()).toContainText('#2', { timeout: 20_000 });
    await expect.poll(async () => Object.values(await collection('players')).filter(p => p.k === 1).map(p => p.n)).toEqual([name]);
});

test('an expert\x27s roster is stored in the database and there after a reload', async ({ browser }) => {
    const { page, uid } = await open(browser, { view: 'roster', email: EXPERT });
    const slot = page.locator('.roster-grid .rv-slot.filled').first();
    await expect(slot).toBeVisible();
    const hurt = (await slot.locator('.rv-slot-name').innerText()).trim();
    await dragTo(page, slot, page.locator('.roster-ir').first());
    await expect(page.locator('.roster-ir')).toContainText(hurt);

    const bands = () => collection(`seasons/s_2026/charts/rosterState/scopes/${uid}/bands`);
    await expect.poll(async () => JSON.stringify(await bands())).toContain(hurt);
    await page.reload();
    await loaded(page, EXPERT);
    await expect(page.locator('.roster-ir')).toContainText(hurt);
});
