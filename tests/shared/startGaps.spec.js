import { collection, put, putAll, remove } from './emulator.mjs';
import { test, expect, open, loaded, signIn } from './harness';

const DB = /127\.0\.0\.1:808\d/;
const missing = page => page.locator('.season-banner', { hasText: 'Could not load' });
const available = page => page.locator('.left-panel .player-card');
const sameLoad = page => page.evaluate(() => window.__sameLoad === true);
const mark = page => page.evaluate(() => { window.__sameLoad = true; });

test('the board\x27s entries fail at the start: the players arrive with the connection, without a reload', async ({ browser }) => {
    test.setTimeout(240_000);
    /* The seeded draft is over: nobody would be left to show. */
    await putAll(Object.entries(await collection('players')).filter(([, p]) => p.y === 2026)
        .map(([id, p]) => [`players/${id}`,
            Object.fromEntries(Object.entries(p).filter(([k]) => !['y', 'k', 't', 'u', 'd'].includes(k)))]));
    const season = Object.entries(await collection('seasons')).find(([, x]) => x.y === 2026)[0];
    await put(`draft_state/${season}`, { value: { currentPick: 1, ourPicksLeft: [9, 29], remotePicks: [] } });
    const { page } = await open(browser);
    await expect(available(page).first()).toBeVisible({ timeout: 45_000 });
    const all = await available(page).count();
    /* Only what asks for a board's entries goes unanswered. */
    await page.route(DB, route => (/entries/.test(route.request().postData() ?? '') ? route.abort() : route.continue()));
    await page.reload({ waitUntil: 'commit' });
    await expect(missing(page)).toBeVisible({ timeout: 90_000 });
    await mark(page);
    await page.unroute(DB);
    await page.context().setOffline(true);
    await page.context().setOffline(false);
    await expect(missing(page)).toHaveCount(0, { timeout: 120_000 });
    await expect(available(page)).toHaveCount(all, { timeout: 60_000 });
    expect(await sameLoad(page), 'no page load').toBe(true);
});

test('a project without any season is not a draft that could not be read', async ({ browser }) => {
    for (const id of Object.keys(await collection('seasons'))) await remove(`seasons/${id}`);
    await remove('settings/show');
    const { page } = await open(browser);
    const said = [];
    page.on('console', m => said.push(m.text()));
    await page.reload();
    await loaded(page);
    await page.waitForTimeout(8000);
    expect(said.filter(line => line.includes('Could not read the draft'))).toEqual([]);
});

test('signing in to another season on an open Roster starts the page there', async ({ browser }) => {
    test.setTimeout(240_000);
    const ME = 'seasoned@example.com';
    const first = await open(browser, { email: ME });
    await put('seasons/s_2027', { y: 2027, t: 'open' });
    await put('settings/show', { s: 's_2027' });
    const record = (await collection('authors'))[first.uid];
    await put(`authors/${first.uid}`, { ...record, w: 's_2027', v: 's_2026' });
    await first.page.context().close();

    const { page } = await open(browser, { view: 'roster' });
    await expect(page.locator('.roster-view')).toBeVisible({ timeout: 45_000 });
    await mark(page);
    await signIn(page, ME);
    await expect(page.locator('.season-banner', { hasText: '2026 is here to look at' })).toBeVisible({ timeout: 90_000 });
    expect(await sameLoad(page), 'the open Roster was read for another season').toBe(false);
});
