import { collection, doc, patch, put, putAll } from './emulator.mjs';
import { test, expect, open, pick, signIn, heardOfPlayers } from './harness';
import { more } from '../support/header';
import { inStore } from '../support/kept';

/**
 * A page that is only being watched. Whatever arrives from the show is shown,
 * and none of it is written back as this person's own, where it would hide
 * everything the show does afterwards.
 */
const PICK = ['y', 'k', 't', 'u', 'd'];

/** What this browser holds as its own work on the draft. */
const ownPicks = page => inStore(page, () => {
    const mine = JSON.parse(localStorage.getItem('db_own_firebase_v1') ?? '{}').mine ?? {};
    return { players: Object.keys(mine.players ?? {}).length, turns: Object.keys(mine.draft_state ?? {}).length };
});
const onTheClock = page => page.locator('.pick-info');
const picked = async () => Object.entries(await collection('players')).filter(([, p]) => p.y === 2026);
/** Saving what is on screen follows the render that put it there. */
const settled = page => page.waitForTimeout(1500);

let season;
test.beforeEach(async () => {
    [season] = Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026);
    await put('settings/show', { s: season });
});

for (const [name, turn] of [
    ['that was set up', { value: { currentPick: 1, ourPicksLeft: [9, 29], remotePicks: [] } }],
    ['nobody has opened yet', { o: null }],
]) {
    test(`a viewer keeps up with the lead's picks, in a draft ${name}`, async ({ browser }) => {
        await putAll((await picked()).map(([id, p]) => [`players/${id}`,
            Object.fromEntries(Object.entries(p).filter(([k]) => !PICK.includes(k)))]));
        await put(`draft_state/${season}`, turn);
        const [{ page: viewer }, { page: lead }] = await Promise.all([
            open(browser), open(browser, { email: 'lead@example.com' }),
        ]);
        await settled(viewer);
        await more(lead, 'Claim the lead');

        for (let next = 2; next <= 4; next += 1) {
            await pick(lead);
            await expect(onTheClock(lead)).toContainText(`#${next}`);
            await expect.soft(onTheClock(viewer)).toContainText(`#${next}`);
            await expect.poll(async () => (await doc(`draft_state/${season}`)).value?.currentPick).toBe(next);
        }
        expect(await ownPicks(viewer)).toEqual({ players: 0, turns: 0 });
    });
}

for (const email of [null, 'watching@example.com']) {
    test(`the show moving on copies no picks into the new season, for ${email ? 'an expert' : 'a viewer'}`, async ({ browser }) => {
        await put('seasons/s_2033', { y: 2033, t: 'open', d: false });
        const { page, traces } = await open(browser, { email });
        // There is a finished draft on screen to copy.
        await expect(onTheClock(page)).toContainText('DRAFT COMPLETE');
        await settled(page);
        const already = await ownPicks(page);

        await put('settings/show', { s: 's_2033' });
        await expect(page.getByText(/The show moved to 2033/)).toBeVisible({ timeout: 30_000 });
        // Anybody corrects any player.
        const since = traces.length;
        await patch(`players/${(await picked())[0][0]}`, { s: 'Somewhere Else' });
        await heardOfPlayers(traces, since);
        await settled(page);

        expect(await ownPicks(page)).toEqual(already);
        expect(Object.values(await collection('players')).filter(x => x.z?.includes('s_2033'))).toHaveLength(0);
    });
}

test("a new season does not start with last year's picks", async ({ browser }) => {
    await put('seasons/s_2034', { y: 2034, t: 'open', d: false });
    await put('settings/show', { s: 's_2034' });
    const { page } = await open(browser);
    await expect(onTheClock(page)).toContainText('#1');
    await expect(page.locator('.our-picks-tracker')).toContainText('none left');
});

test('signing in on an open page shows the draft of the season you work in', async ({ browser }) => {
    const email = 'elsewhere@example.com';
    await put('seasons/s_2035', { y: 2035, t: 'open', d: false });
    const first = await open(browser, { email });
    await patch(`authors/${first.uid}`, { w: 's_2035' });
    await first.close();

    const { page } = await open(browser);
    await expect(onTheClock(page)).toContainText('DRAFT COMPLETE');
    await signIn(page, email);
    // 2035's, which nobody has started. The lead button is already for 2035.
    await expect(onTheClock(page)).toContainText('#1', { timeout: 30_000 });
});
