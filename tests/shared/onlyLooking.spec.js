import { collection, collectionGroup } from './emulator.mjs';
import { inStore } from '../support/kept';
import { test, expect, open, loaded } from './harness';

/** Everything stored that a visit could touch, as it stands. */
const everything = async () => {
    const out = {};
    for (const name of ['players', 'boards', 'seasons', 'settings', 'draft_state']) out[name] = await collection(name);
    for (const group of ['entries', 'rows', 'bands', 'remarks', 'prospect_hidden', 'setup', 'stages']) {
        out[group] = Object.fromEntries((await collectionGroup(group)).map(d => [d.path, d.fields]));
    }
    return out;
};

for (const email of ['around@example.com']) {
    // X (R): stays until unit tests can draw components; its fault sits in the drawing.
    test(`an expert who looks at every stage changes nothing`, async ({ browser }) => {
        const before = await everything();
        const { page } = await open(browser, { email });
        // Opened directly, one by one: a stage does the most when it loads with the page.
        for (const view of ['fa', 'scouting', 'udfa', 'roster', 'draft']) {
            await page.goto(`/?view=${view}`, { waitUntil: 'commit' });
            await loaded(page, email);
            await page.waitForTimeout(1500);
        }
        expect(await everything()).toEqual(before);
        const kept = await inStore(page, () => JSON.parse(localStorage.getItem('db_own_firebase_v1') ?? '{}'));
        expect(Object.keys(kept.mine ?? {}), 'kept as this person\'s own').toEqual([]);
        expect(await inStore(page, () => JSON.parse(localStorage.getItem('pending_writes_v1') ?? '[]')), 'still to be sent').toEqual([]);
    });
}
