/** A pick of the lead's own carries the lead's team, not the app's. */
import { collection, doc, patch, put, putAll } from './emulator.mjs';
import { test, expect, open, loaded, pick } from './harness';
import { more } from '../support/header';
import { inStore } from '../support/kept';

// X (L): stays until there is a backend with a sign-in and no database.
test('a pick on one of the lead\'s numbers gets the lead\'s team', async ({ browser }) => {
    test.setTimeout(240_000);
    const [season] = Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026);
    await put('settings/show', { s: season });
    await put('settings/app', { session_team_v1: 'KC' });
    await putAll(Object.entries(await collection('players')).filter(([, p]) => p.y === 2026)
        .map(([id, p]) => [`players/${id}`, Object.fromEntries(Object.entries(p).filter(([k]) => !['y', 'k', 't', 'u', 'd'].includes(k)))]));
    await put(`draft_state/${season}`, { value: { currentPick: 1, ourPicksLeft: [1], remotePicks: [] } });
    const email = 'lead@example.com';
    const { page, uid } = await open(browser, { email });
    // The first load copies the app's team into the record: only then is it theirs to change.
    await expect.poll(async () => (await doc(`authors/${uid}`)).t).toBe('KC');
    // A write not yet acknowledged is sent again after a reload, over the change made here.
    await expect.poll(() => inStore(page, () => JSON.parse(localStorage.getItem('pending_writes_v1') ?? '[]').length)).toBe(0);
    await patch(`authors/${uid}`, { t: 'LV' });
    await page.reload();
    await loaded(page, email);
    await more(page, 'Run official Draft');
    await pick(page);

    const taken = async () => Object.values(await collection('players')).filter(p => p.y === 2026 && p.k === 1);
    await expect.poll(async () => (await taken()).map(p => p.t)).toEqual(['LV']);
    await expect.poll(async () => (await doc(`draft_state/${season}`)).value.currentPick).toBe(2);
});
