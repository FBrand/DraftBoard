import { collection, doc, patch, put, putAll } from './emulator.mjs';
import { test, expect, open, loaded, reloads } from './harness';

/** Following and drafting alone, where the two could get mixed up. */
const PICK = ['y', 'k', 't', 'u', 'd'];
const onTheClock = page => page.locator('.pick-info');
const pick = page => page.locator('.left-panel .player-card').nth(1).click();
const alone = (page, email) => reloads(page, email, () => page.getByRole('button', { name: 'Draft on your own' }).click());

let season;
test.beforeEach(async () => {
    [season] = Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026);
    await put('settings/show', { s: season });
    await putAll(Object.entries(await collection('players')).filter(([, p]) => p.y === 2026)
        .map(([id, p]) => [`players/${id}`, Object.fromEntries(Object.entries(p).filter(([k]) => !PICK.includes(k)))]));
    await put(`draft_state/${season}`, { value: { currentPick: 1, ourPicksLeft: [9, 29], remotePicks: [] } });
});

test('picks an older version kept privately do not hide the lead\'s', async ({ browser }) => {
    const { page } = await open(browser);
    const [[id, him]] = Object.entries(await collection('players')).filter(([, p]) => p.n === 'Fernando Mendoza');
    // How a viewer's own pick used to be stored: a private copy of the player,
    // and of whose turn it is.
    await page.evaluate(({ id, copy, season }) => {
        const mine = { players: { [id]: copy }, draft_state: { [season]: { value: { currentPick: 41, ourPicksLeft: [], remotePicks: [] } } } };
        localStorage.setItem('db_own_firebase_v1', JSON.stringify({ mine, unsent: [], stranded: [], v: 3 }));
    }, { season, id, copy: { ...him, y: 2026, k: 40, t: 'KC', u: false } });
    await patch(`players/${id}`, { y: 2026, k: 1, t: 'LV', u: false });
    await put(`draft_state/${season}`, { value: { currentPick: 2, ourPicksLeft: [9, 29], remotePicks: [] } });
    await page.reload();
    await loaded(page);
    await expect.soft(onTheClock(page)).toContainText('#2');
    const taken = page.locator('.right-panel .player-card', { hasText: 'Mendoza' });
    await expect(taken).toContainText('PK 1');
    await expect(taken).toContainText('LV');
});

test('an expert\'s own picks reach nobody, and the lead\'s do not reach them', async ({ browser }) => {
    test.setTimeout(240_000);
    const email = 'own@example.com';
    const { page: me } = await open(browser, { email });
    const { page: lead } = await open(browser, { email: 'lead@example.com' });
    await alone(me, email);
    await pick(me);
    await expect(onTheClock(me)).toContainText('#2');
    await expect(me.locator('.sync-status')).toHaveCount(0);
    expect((await doc(`draft_state/${season}`)).value.currentPick).toBe(1);
    expect(Object.values(await collection('players')).filter(p => p.y === 2026)).toHaveLength(0);

    await lead.getByRole('button', { name: 'Claim the lead' }).click();
    for (const next of [2, 3]) { await pick(lead); await expect(onTheClock(lead)).toContainText(`#${next}`); }
    await expect.poll(async () => (await doc(`draft_state/${season}`)).value.currentPick).toBe(3);
    await expect(onTheClock(me)).toContainText('#2');
    await me.reload();
    await loaded(me, email);
    await expect(onTheClock(me)).toContainText('#2');
});

test('whoever holds the lead leads after a reload, whatever they did alone before', async ({ browser }) => {
    const email = 'both@example.com';
    const { page, uid } = await open(browser, { email });
    await alone(page, email);
    // The lead claimed on another device.
    await patch(`draft_state/${season}`, { o: uid });
    await page.reload();
    await loaded(page, email);
    await expect(page.locator('.lead-control')).toContainText('You are leading');
    await pick(page);
    await expect.poll(async () => (await doc(`draft_state/${season}`)).value.currentPick).toBe(2);
});
