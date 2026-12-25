import { collection, doc, put, putAll } from './emulator.mjs';
import { test, expect, open, pick, reloads } from './harness';

const onTheClock = page => page.locator('.pick-info');
const takenIn2026 = async () => Object.values(await collection('players')).filter(p => p.y === 2026 && p.k != null).length;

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
    await lead.getByRole('button', { name: 'Claim the lead' }).click();
    await pick(lead);
    await expect(onTheClock(viewer)).toContainText('#2');

    await pick(viewer);
    await viewer.waitForTimeout(1000);
    await expect(onTheClock(viewer)).toContainText('#2');

    await reloads(viewer, null, () => viewer.getByRole('button', { name: 'Draft on your own' }).click());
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

    await reloads(viewer, null, () => viewer.getByRole('button', { name: 'Follow the live draft' }).click());
    await expect(onTheClock(viewer)).toContainText('#4');
    await reloads(viewer, null, () => viewer.getByRole('button', { name: 'Draft on your own' }).click());
    await expect(onTheClock(viewer)).toContainText('#3');

    // Or start it again from where the lead is now.
    await reloads(viewer, null, () => viewer.getByRole('button', { name: 'Follow the live draft' }).click());
    await viewer.getByRole('button', { name: 'Start yours again from here' }).click();
    await reloads(viewer, null, () => viewer.getByRole('button', { name: 'Start again', exact: true }).click());
    await expect(onTheClock(viewer)).toContainText('#4');
    await pick(viewer);
    await expect(onTheClock(viewer)).toContainText('#5');
});
