import { test as base, expect } from '@playwright/test';
import { collection, emulatorUp, reseed, signInAsExpert } from './emulator.mjs';

/** A test with a freshly seeded project of its own. */
export const test = base.extend({
    seeded: [async ({ browser }, use, testInfo) => {
        // The full suite starts the emulator, so there a slow answer must not pass as "nothing to test".
        testInfo.skip(!process.env.EMULATOR_HOST && !await emulatorUp(), 'Firestore emulator not running: npm run emulator');
        await reseed();
        await use();
        // A worker keeps one browser. Pages left open go on listening, and those of one
        // person go on leading, until the machine is out of memory and writes stall.
        await Promise.all(browser.contexts().map(context => context.close().catch(() => {})));
    }, { auto: true }],
});
export { expect };

/** Everything the page has loaded is on screen, and it knows who is there. */
export async function loaded(page, email) {
    await page.waitForSelector('.view-tabbar', { timeout: 60_000 });
    await expect(page.locator('.loading')).toHaveCount(0, { timeout: 60_000 });
    if (email) await expect(page.locator('.session-user-name')).toHaveText(email.split('@')[0], { timeout: 60_000 });
}

/** Runs in the page: whether Firebase has put down who is there. */
export const sessionKept = async () => {
    const request = r => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    if (!(await indexedDB.databases()).some(d => d.name === 'firebaseLocalStorageDb')) return false;
    const db = await request(indexedDB.open('firebaseLocalStorageDb'));
    const keys = await request(db.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage').getAllKeys());
    db.close();
    return keys.some(k => String(k).startsWith('firebase:authUser:'));
};

/**
 * Signs in on the page as it stands, without a reload. Returns the uid.
 *
 * Once the page is up and a session is there, as somebody clicking the button
 * would: until then the app is still opening a visitor's, which replaces this one.
 */
export async function signIn(page, email) {
    await loaded(page);
    await expect.poll(() => page.evaluate(sessionKept), { timeout: 30_000 }).toBe(true);
    const { uid } = await signInAsExpert(page, email);
    await expect.poll(async () => (await collection('authors'))[uid]?.e, { timeout: 30_000 }).toBeTruthy();
    return uid;
}

/**
 * A browser of one's own on the app. With an email, an expert who comes back:
 * the session is in the browser and the page comes up with it.
 */
export async function open(browser, { view = 'draft', email = null } = {}) {
    const context = await browser.newContext();
    const page = await context.newPage();
    const traces = [];
    page.on('console', (m) => {
        traces.push(m.text());
        // A reload nobody clicked breaks whatever a test was doing: say why.
        if (m.text().startsWith('[trace] reload')) console.log(email, m.text());
    });
    await page.addInitScript(() => { window.__DB_TRACE = true; });
    await page.goto(`/?view=${view}`, { waitUntil: 'commit' });
    let uid = null;
    if (email) {
        uid = await signIn(page, email);
        await page.reload({ waitUntil: 'commit' });
    }
    await loaded(page, email);
    return { page, uid, traces, close: () => context.close() };
}

/** Drafts somebody from the list. A player just taken stays in it for a moment and cannot be clicked. */
export const pick = page => page.locator('.left-panel .player-card:not(.drafted)').nth(1).click();

/** Does something that makes the app reload itself, and waits for it to be back. */
export async function reloads(page, email, act) {
    await page.evaluate(() => { window.__sameLoad = true; });
    await act();
    await expect.poll(() => page.evaluate(() => !window.__sameLoad).catch(() => false), { timeout: 60_000 }).toBe(true);
    await loaded(page, email);
}

export async function openSeasons(page) {
    await page.locator('.view-tabbar-actions .app-menu-trigger').click();
    // Appears once the session is known, and shifts the entries under it.
    await expect(page.getByRole('menuitem', { name: /Manage Experts/i })).toBeVisible({ timeout: 30_000 });
    await page.getByRole('menuitem', { name: /Seasons/i }).click();
    await page.waitForSelector('.season-modal', { timeout: 20_000 });
}

/** Rolls over into a year from the Seasons screen. */
export async function rollOver(page, email, year) {
    await openSeasons(page);
    await page.locator('#season-year').fill(String(year));
    await reloads(page, email, () => page.getByRole('button', { name: /Roll over/i }).click());
}

/** Waits until this page has been sent the players again since `since`. */
export const heardOfPlayers = (traces, since) => expect.poll(
    () => traces.slice(since).filter(l => /\[trace\] snapshot players /.test(l)).length, { timeout: 30_000 },
).toBeGreaterThan(0);
