import { collection, doc, patch, put, putAll } from './emulator.mjs';
import { test, expect, open, loaded, pick, signIn } from './harness';
import { more } from '../support/header';

/** Following and drafting alone, where the two could get mixed up. */
const PICK = ['y', 'k', 't', 'u', 'd'];
const onTheClock = page => page.locator('.pick-info');
const alone = page => more(page, 'Run private Draft');

let season;
test.beforeEach(async () => {
    [season] = Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026);
    await put('settings/show', { s: season });
    await putAll(Object.entries(await collection('players')).filter(([, p]) => p.y === 2026)
        .map(([id, p]) => [`players/${id}`, Object.fromEntries(Object.entries(p).filter(([k]) => !PICK.includes(k)))]));
    await put(`draft_state/${season}`, { value: { currentPick: 1, ourPicksLeft: [9, 29], remotePicks: [] } });
});

// X (L): stays until there is a backend with a sign-in and no database.
test('an expert\'s own picks reach nobody, and the lead\'s do not reach them', async ({ browser }) => {
    test.setTimeout(240_000);
    const email = 'own@example.com';
    const { page: me } = await open(browser, { email });
    const { page: lead } = await open(browser, { email: 'lead@example.com' });
    await alone(me);
    await pick(me);
    await expect(onTheClock(me)).toContainText('#2');
    await expect(me.locator('.sync-status')).toHaveCount(0);
    expect((await doc(`draft_state/${season}`)).value.currentPick).toBe(1);
    expect(Object.values(await collection('players')).filter(p => p.y === 2026)).toHaveLength(0);

    await more(lead, 'Run official Draft');
    for (const next of [2, 3]) { await pick(lead); await expect(onTheClock(lead)).toContainText(`#${next}`); }
    await expect.poll(async () => (await doc(`draft_state/${season}`)).value.currentPick).toBe(3);
    await expect(onTheClock(me)).toContainText('#2');
    await me.reload();
    await loaded(me, email);
    await expect(onTheClock(me)).toContainText('#2');
});

// X (L): stays until there is a backend with a sign-in and no database.
test('whoever holds the lead leads after a reload, whatever they did alone before', async ({ browser }) => {
    const email = 'both@example.com';
    const { page, uid } = await open(browser, { email });
    await alone(page);
    // The lead claimed on another device.
    await patch(`draft_state/${season}`, { o: uid });
    await page.reload();
    await loaded(page, email);
    await expect(page.locator('.lead-control')).toContainText('You are leading');
    await pick(page);
    await expect.poll(async () => (await doc(`draft_state/${season}`)).value.currentPick).toBe(2);
});

// X (L): stays until there is a backend with a sign-in and no database.
test('an expert\'s own draft is there in a second browser, and two open pages keep both picks', async ({ browser }) => {
    test.setTimeout(240_000);
    const email = 'two@example.com';
    const { page: laptop, uid } = await open(browser, { email });
    await alone(laptop);
    await pick(laptop);
    await expect(onTheClock(laptop)).toContainText('#2');
    const stored = async () => (await doc(`authors/${uid}/drafts/${season}`))?.draftedPlayers?.map(p => p.pickNumber);
    await expect.poll(stored).toEqual([1]);

    const { page: tablet } = await open(browser, { email });
    await expect(onTheClock(tablet)).toContainText('#2');
    await pick(tablet);
    await expect(onTheClock(laptop)).toContainText('#3', { timeout: 30_000 });
    await pick(laptop);
    await expect(onTheClock(tablet)).toContainText('#4', { timeout: 30_000 });
    await expect.poll(stored).toEqual([1, 2, 3]);
});

// X (L): stays until there is a backend with a sign-in and no database.
test('an old copy of the own draft in the browser cannot be picked on before the session is back', async ({ browser }) => {
    test.setTimeout(240_000);
    const email = 'late@example.com';
    const { page } = await open(browser);
    await alone(page);
    await pick(page);
    await expect(onTheClock(page)).toContainText('#2');
    const uid = await signIn(page, email);
    const stored = `authors/${uid}/drafts/${season}`;
    await expect.poll(async () => (await doc(stored))?.currentPick).toBe(2);
    // Drafted on elsewhere since: the browser's copy is the old one now.
    await patch(stored, { currentPick: 5 });
    // Something for the sign-in to write: it writes only what differs.
    await patch(`author_names/${uid}`, { n: 'Stale' });

    // The sign-inx27s own write is held back before it starts: until it answers, the check has not ended.
    let held = 0, release;
    const released = new Promise(done => { release = done; });
    await page.route(/documents:batchGet/, async (route) => {
        held += 1;
        if (held === 1) await released;
        await route.continue();
    });
    await page.reload();
    await loaded(page);
    await expect.poll(() => held).toBeGreaterThan(0);
    await page.waitForTimeout(1000);
    const shown = await onTheClock(page).innerText();
    await pick(page);
    await page.waitForTimeout(1000);
    expect(await onTheClock(page).innerText()).toBe(shown);
    expect((await doc(stored)).currentPick).toBe(5);
    release();

    await loaded(page, email);
    await expect(onTheClock(page)).toContainText('#5');
    expect((await doc(stored)).currentPick).toBe(5);
});
