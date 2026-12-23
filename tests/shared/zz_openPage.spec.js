import { test, expect } from '@playwright/test';
import { collection, doc, put, putAll, signInAsExpert, emulatorUp } from './emulator.mjs';

/**
 * A page that is only being watched. Whatever arrives from the show is shown,
 * and none of it is written back as this person's own, where it would hide
 * everything the show does afterwards.
 */
const PICK = ['y', 'k', 't', 'u', 'd'];
let before;
let pages = [];

const open = async (browser, email) => {
    const context = await browser.newContext();
    pages.push(context);
    const page = await context.newPage();
    // Never the real project, whatever the build was pointed at.
    await page.route(/^https:\/\/(firestore|identitytoolkit|securetoken)\.googleapis\.com/, r => r.abort());
    await page.goto('/?view=draft', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.view-tabbar', { timeout: 60_000 });
    if (email) {
        const who = await signInAsExpert(page, email);
        await expect.poll(async () => (await collection('authors'))[who.uid]?.e, { timeout: 30_000 }).toBeTruthy();
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForSelector('.view-tabbar', { timeout: 60_000 });
    }
    await page.waitForTimeout(8000);
    return page;
};
/** What this browser holds as its own work on the draft. */
const ownPicks = page => page.evaluate(() => {
    const mine = JSON.parse(localStorage.getItem('db_own_firebase_v1') ?? '{}').mine ?? {};
    return { players: Object.keys(mine.players ?? {}).length, turns: Object.keys(mine.draft_state ?? {}).length };
});
const onTheClock = page => page.getByText('NOW DRAFTING').locator('..');

test.beforeEach(async () => {
    test.setTimeout(300_000);
    test.skip(!await emulatorUp(), 'Firestore emulator not running — npm run emulator');
    const [season] = Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026);
    before = {
        season, show: await doc('settings/show'), turn: await doc(`draft_state/${season}`),
        picks: Object.entries(await collection('players')).filter(([, p]) => p.y === 2026),
    };
    await put('settings/show', { s: season });
});
test.afterEach(async () => {
    await Promise.all(pages.map(context => context.close()));
    pages = [];
    if (!before) return;
    await putAll(before.picks.map(([id, p]) => [`players/${id}`, p]));
    await put(`draft_state/${before.season}`, before.turn ?? {});
    await put('settings/show', before.show ?? { s: before.season });
});

for (const [name, turn] of [
    ['that was set up', { value: { currentPick: 1, ourPicksLeft: [9, 29], remotePicks: [] } }],
    ['nobody has opened yet', { o: null }],
]) {
    test(`a viewer keeps up with the lead's picks, in a draft ${name}`, async ({ browser }) => {
        await putAll(before.picks.map(([id, p]) => [`players/${id}`,
            Object.fromEntries(Object.entries(p).filter(([k]) => !PICK.includes(k)))]));
        await put(`draft_state/${before.season}`, turn);
        const viewer = await open(browser);
        const lead = await open(browser, 'lead@example.com');
        await lead.getByRole('button', { name: 'Claim the lead' }).click();

        for (let next = 2; next <= 4; next += 1) {
            await lead.locator('.left-panel .player-card').nth(1).click();
            await expect(onTheClock(lead)).toContainText(`#${next}`);
            await expect.soft(onTheClock(viewer)).toContainText(`#${next}`);
            await expect.poll(async () => (await doc(`draft_state/${before.season}`)).value.currentPick).toBe(next);
        }
        expect(await ownPicks(viewer)).toEqual({ players: 0, turns: 0 });
    });
}

for (const email of [null, 'watching@example.com']) {
    test(`the show moving on copies no picks into the new season, for ${email ? 'an expert' : 'a viewer'}`, async ({ browser }) => {
        await put('seasons/s_2033', { y: 2033, t: 'open', d: false });
        const page = await open(browser, email);
        // There is a finished draft on screen to copy.
        await expect(page.getByText('DRAFT COMPLETE')).toBeVisible({ timeout: 30_000 });
        const already = await ownPicks(page);

        await put('settings/show', { s: 's_2033' });
        await expect(page.getByText(/The show moved to 2033/)).toBeVisible({ timeout: 30_000 });
        // Anybody corrects any player.
        const [id, p] = before.picks[0];
        await put(`players/${id}`, { ...p, s: 'Somewhere Else' });
        await page.waitForTimeout(6000);

        expect(await ownPicks(page)).toEqual(already);
        const marked = Object.values(await collection('players')).filter(x => x.z?.includes('s_2033'));
        expect(marked).toHaveLength(0);
        await put('seasons/s_2033', { y: 2033, t: 'scrapped', d: false });
    });
}

test("a new season does not start with last year's picks", async ({ browser }) => {
    await put('seasons/s_2034', { y: 2034, t: 'open', d: false });
    await put('settings/show', { s: 's_2034' });
    const page = await open(browser);
    await expect(onTheClock(page)).toContainText('#1', { timeout: 60_000 });
    await expect.soft(page.getByText('OUR PICKS LEFT').locator('..')).toContainText('none left');
    await put('seasons/s_2034', { y: 2034, t: 'scrapped', d: false });
});

test('signing in on an open page shows the draft of the season you work in', async ({ browser }) => {
    await put('seasons/s_2035', { y: 2035, t: 'open', d: false });
    await open(browser, 'elsewhere@example.com');
    const [uid, author] = Object.entries(await collection('authors')).find(([, a]) => a.e === 'elsewhere@example.com');
    await put(`authors/${uid}`, { ...author, w: 's_2035' });

    const page = await open(browser);
    await expect(page.getByText('DRAFT COMPLETE')).toBeVisible({ timeout: 30_000 });
    await signInAsExpert(page, 'elsewhere@example.com');
    // 2035's, which nobody has started. The lead button is already for 2035.
    await expect.soft(onTheClock(page)).toContainText('#1', { timeout: 20_000 });
    await put('seasons/s_2035', { y: 2035, t: 'scrapped', d: false });
});
