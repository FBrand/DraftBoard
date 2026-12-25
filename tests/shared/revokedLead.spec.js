import { collection, doc, put } from './emulator.mjs';
import { test, expect, open } from './harness';

/** A removed lead cannot release the draft, so another expert takes it. */
test('a lead who has lost his access can be replaced', async ({ browser }) => {
    const [season] = Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026);
    await put('settings/show', { s: season });
    // An author with no invite: somebody who was removed.
    await put('authors/gone-uid', { n: 'Gone Lead', e: 'gone@example.com' });
    await put(`draft_state/${season}`, { o: 'gone-uid', value: { currentPick: 1, ourPicksLeft: [], remotePicks: [] } });

    const { page, uid } = await open(browser, { email: 'next@example.com' });
    await expect(page.locator('.lead-control')).toContainText('Gone Lead no longer has access', { timeout: 30_000 });
    await page.getByRole('button', { name: 'Take the lead' }).click();

    await expect(page.locator('.lead-control')).toContainText('You are leading', { timeout: 30_000 });
    await expect.poll(async () => (await doc(`draft_state/${season}`)).o).toBe(uid);
});
