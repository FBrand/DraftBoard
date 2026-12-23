/**
 * Boots the app once for the whole run and snapshots the state it settles on.
 *
 * The old suite paid this per test. A cold start fetches three rankings files,
 * a 91-slot roster, the facts seed and the draft, resolves ~700 players into
 * the registry and writes the lot — roughly 20 seconds, times 87 tests, on two
 * workers. That bootstrap is the same every time and is itself covered by the
 * unit tests, so paying for it repeatedly bought nothing.
 *
 * Every test then injects this snapshot before page scripts run, and opens on
 * an app that is already warm. Tests that need a cold or wiped app clear
 * storage themselves — see `openCold` in helpers.
 */
import { chromium } from '@playwright/test';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { smallClass } from '../support/smallClass.js';

export const SNAPSHOT_PATH = 'test-results/.state-snapshot.json';
export const SMALL_PATH = 'test-results/.state-small.json';

/** The project's own store and nothing else: a font server is not under test. */
export const offline = context => context.route(
    url => !/(^|\.)localhost$|^127\.0\.0\.1$/.test(url.hostname),
    route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }),
);

/** Storage holds one collection per `db_` key. */
function shrink(state) {
    const stored = Object.keys(state).filter(k => k.startsWith('db_') && !k.startsWith('db_own_'));
    const small = smallClass(Object.fromEntries(stored.map(k => [k.slice(3), JSON.parse(state[k])])));
    return { ...state, ...Object.fromEntries(Object.entries(small).map(([p, docs]) => [`db_${p}`, JSON.stringify(docs)])) };
}

export default async function globalSetup(config) {
    const local = config.projects.find(p => p.name === 'local') ?? config.projects[0];
    const baseURL = local?.use?.baseURL ?? 'http://localhost:4173';
    const browser = await chromium.launch();
    const context = await browser.newContext({ baseURL });
    await offline(context);
    const page = await context.newPage();

    await page.goto(baseURL, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.view-tabbar', { timeout: 60_000 });

    // Visit the two tabs that bootstrap their own state, so the snapshot
    // contains a loaded roster and free-agency board rather than just the
    // draft. Roster is the slow one and the reason this file exists.
    await page.getByRole('button', { name: '🏈 Roster', exact: true }).click();
    await page.waitForSelector('.roster-grid', { timeout: 60_000 });
    await page.getByRole('button', { name: '💰 Free Agency', exact: true }).click();
    await page.waitForSelector('.rv-slot-name', { timeout: 60_000 });
    await page.getByRole('button', { name: '🔎 Scouting', exact: true }).click();
    await page.waitForSelector('.sg-row', { timeout: 60_000 });

    const state = await page.evaluate(() => Object.fromEntries(
        Object.keys(localStorage).map(k => [k, localStorage.getItem(k)]),
    ));

    mkdirSync(dirname(SNAPSHOT_PATH), { recursive: true });
    writeFileSync(SNAPSHOT_PATH, JSON.stringify(state));
    const small = shrink(state);
    writeFileSync(SMALL_PATH, JSON.stringify(small));
    const count = s => Object.keys(JSON.parse(s.db_players)).length;
    console.log(`[globalSetup] players: ${count(state)} full, ${count(small)} small`);
    console.log(`[globalSetup] snapshot: ${Object.keys(state).length} keys`);

    await browser.close();
}
