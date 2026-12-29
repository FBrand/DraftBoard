import { collection, doc, put, putAll } from './emulator.mjs';
import { test, expect, open, loaded, pick } from './harness';
import { more } from '../support/header';

/** The lead has the board open twice, a laptop and a tablet. No pick may be lost or taken back by the other page. */
// X (R): stays until unit tests can draw components; its fault sits in the drawing.
test('picks made on one page of the lead stand while a second, slower one is open', async ({ browser }) => {
    test.setTimeout(240_000);
    const [season] = Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026);
    await put('settings/show', { s: season });
    await putAll(Object.entries(await collection('players')).filter(([, p]) => p.y === 2026)
        .map(([id, p]) => [`players/${id}`,
            Object.fromEntries(Object.entries(p).filter(([k]) => !['y', 'k', 't', 'u', 'd'].includes(k)))]));
    await put(`draft_state/${season}`, { value: { currentPick: 1, ourPicksLeft: [9, 29], remotePicks: [] } });
    const clock = page => page.locator('.pick-info');
    const taken = async () => Object.values(await collection('players')).filter(p => p.y === 2026 && p.k != null).map(p => p.k).sort((a, b) => a - b);
    const stored = async () => (await doc(`draft_state/${season}`)).value.currentPick;

    const { page: laptop } = await open(browser, { email: 'lead@example.com' });
    await more(laptop, 'Run official Draft');
    await pick(laptop);
    await expect(clock(laptop)).toContainText('#2');
    const tablet = await laptop.context().newPage();
    await tablet.goto('/?view=draft', { waitUntil: 'commit' });
    await loaded(tablet, 'lead@example.com');
    await expect(clock(tablet)).toContainText('#2', { timeout: 30_000 });
    // The tablet has acted too, so it has something of its own to write.
    await pick(tablet);
    await expect(clock(laptop)).toContainText('#3', { timeout: 30_000 });
    await tablet.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(clock(laptop)).toContainText('#2', { timeout: 30_000 });
    const cdp = await laptop.context().newCDPSession(tablet);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 12 });

    for (let n = 3; n <= 12; n += 1) {
        await pick(laptop);
        await expect(clock(laptop)).toContainText(`#${n}`);
    }
    // Late is fine on a busy machine, lost is not: measured 8 s behind under load.
    await expect.poll(stored, { timeout: 90_000 }).toBe(12);
    await expect(clock(tablet)).toContainText('#12', { timeout: 60_000 });
    await laptop.waitForTimeout(3000);
    expect(await stored()).toBe(12);
    expect(await taken()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
});
