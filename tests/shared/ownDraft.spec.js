import { collection, doc, put, putAll } from './emulator.mjs';
import { test, expect, open, pick } from './harness';
import { more } from '../support/header';

const onTheClock = page => page.locator('.pick-info');
const takenIn2026 = async () => Object.values(await collection('players')).filter(p => p.y === 2026 && p.k != null).length;

// X (L), a viewer's live view: stays until there is a backend with live data and no database.
test('a follower drafts only after going their own way, and both drafts are kept', async ({ browser }) => {
    test.setTimeout(240_000);
    const [season] = Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026);
    await put('settings/show', { s: season });
    await putAll(Object.entries(await collection('players')).filter(([, p]) => p.y === 2026)
        .map(([id, p]) => [`players/${id}`,
            Object.fromEntries(Object.entries(p).filter(([k]) => !['y', 'k', 't', 'u', 'd'].includes(k)))]));
    await put(`draft_state/${season}`, { value: { currentPick: 1, ourPicksLeft: [9, 29], remotePicks: [] } });

    const { page: viewer } = await open(browser);
    const { page: lead } = await open(browser, { email: 'lead@example.com' });
    await more(lead, 'Run official Draft');
    await pick(lead);
    await expect(onTheClock(viewer)).toContainText('#2');

    // Switching between the two drafts happens on the page as it is.
    await viewer.evaluate(() => { window.__sameLoad = true; });
    await pick(viewer);
    await viewer.waitForTimeout(1000);
    await expect(onTheClock(viewer)).toContainText('#2');

    await more(viewer, 'Run private Draft');
    await expect(onTheClock(viewer)).toContainText('#2');
    await pick(viewer);
    await expect(onTheClock(viewer)).toContainText('#3');

    await pick(lead);
    await expect(onTheClock(lead)).toContainText('#3');
    await pick(lead);
    await expect(onTheClock(lead)).toContainText('#4');
    await expect.poll(async () => (await doc(`draft_state/${season}`)).value.currentPick).toBe(4);
    await expect(onTheClock(viewer)).toContainText('#3');
    expect(await takenIn2026()).toBe(3);

    await more(viewer, 'Follow the official draft');
    await expect(onTheClock(viewer)).toContainText('#4');
    await more(viewer, 'Run private Draft');
    await expect(onTheClock(viewer)).toContainText('#3');

    // Or start it again from where the lead is now.
    await more(viewer, 'Follow the official draft');
    await more(viewer, 'Continue official Draft as private');
    await viewer.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(onTheClock(viewer)).toContainText('#4');
    await pick(viewer);
    await expect(onTheClock(viewer)).toContainText('#5');
    expect(await viewer.evaluate(() => window.__sameLoad)).toBe(true);
});
