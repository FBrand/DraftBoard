import { test as base, expect } from '@playwright/test';
import { collection, emulatorUp, reseed, signInAsExpert } from './emulator.mjs';

/** A test with a freshly seeded project of its own. */
export const test = base.extend({
    seeded: [async ({}, use, testInfo) => { // eslint-disable-line no-empty-pattern
        testInfo.skip(!await emulatorUp(), 'Firestore emulator not running: npm run emulator');
        await reseed();
        await use();
    }, { auto: true }],
});
export { expect };

/** Everything the page has loaded is on screen, and it knows who is there. */
export async function loaded(page, email) {
    await page.waitForSelector('.view-tabbar', { timeout: 60_000 });
    await expect(page.locator('.loading')).toHaveCount(0, { timeout: 60_000 });
    if (email) await expect(page.locator('.session-user-name')).toHaveText(email, { timeout: 60_000 });
}

/** The project's own servers and nothing else, whatever the build was pointed at. */
export const offline = context => context.route(
    url => !/(^|\.)localhost$|^127\.0\.0\.1$/.test(url.hostname),
    route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }),
);

/**
 * Signs in on the page as it stands, without a reload. Returns the uid.
 *
 * Once the app has given the visitor its anonymous session, as somebody
 * clicking the button would: it replaces a session that arrives before that.
 */
export async function signIn(page, email) {
    await page.waitForFunction(() => new Promise((resolve) => {
        const ask = indexedDB.open('firebaseLocalStorageDb');
        ask.onerror = () => resolve(false);
        ask.onsuccess = () => {
            const db = ask.result;
            const done = (answer) => { db.close(); resolve(answer); };
            if (!db.objectStoreNames.contains('firebaseLocalStorage')) { done(false); return; }
            const count = db.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage').count();
            count.onsuccess = () => done(count.result > 0);
            count.onerror = () => done(false);
        };
    }), null, { timeout: 60_000, polling: 250 });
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
    await offline(context);
    const page = await context.newPage();
    const traces = [];
    page.on('console', m => traces.push(m.text()));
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
