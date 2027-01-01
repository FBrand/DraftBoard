import { collection, put, putAll } from './emulator.mjs';
import { test, expect, open, pick } from './harness';
import { more } from '../support/header';

const LEAD = 'lead@example.com';
/** The database alone cannot be reached; the app's own files still can. */
const DB = /127\.0\.0\.1:808\d/;
const taken = async () => Object.values(await collection('players')).filter(p => p.y === 2026 && p.k != null).length;
const bar = page => page.locator('.sync-status');

/** The 2026 draft before its first pick, led. */
async function lead(browser) {
    const s = Object.entries(await collection('seasons')).find(([, x]) => x.y === 2026)[0];
    await put('settings/show', { s });
    await putAll(Object.entries(await collection('players')).filter(([, p]) => p.y === 2026)
        .map(([id, p]) => [`players/${id}`,
            Object.fromEntries(Object.entries(p).filter(([k]) => !['y', 'k', 't', 'u', 'd'].includes(k)))]));
    await put(`draft_state/${s}`, { value: { currentPick: 1, ourPicksLeft: [9, 29], remotePicks: [] } });
    const it = await open(browser, { email: LEAD });
    await more(it.page, 'Run official Draft');
    await expect(it.page.locator('.lead-control')).toHaveText('You are leading', { timeout: 30_000 });
    return it;
}

test('a pick made without a connection is called unsaved, and sent after a reload without a click', async ({ browser }) => {
    test.setTimeout(240_000);
    const { page } = await lead(browser);
    await page.route(DB, route => route.abort());
    await page.context().setOffline(true);
    await pick(page);
    await expect(bar(page)).toContainText('DB connection lost, ');
    await expect(bar(page)).toContainText('unsaved change');
    await expect(bar(page).getByRole('button', { name: 'Save to a file' })).toBeVisible();

    // The app's own files are back, the database not yet: the page starts without its access checked.
    await page.context().setOffline(false);
    await page.reload({ waitUntil: 'commit' });
    await expect(bar(page)).toContainText('unsaved', { timeout: 60_000 });
    expect(await taken()).toBe(0);

    await page.unroute(DB);
    await page.context().setOffline(true);
    await page.context().setOffline(false);
    await expect.poll(taken, { timeout: 90_000 }).toBe(1);
});
