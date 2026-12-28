import { collection, doc, inviteExpert, put } from './emulator.mjs';
import { test, expect, open } from './harness';
import { more, openMore, moreItem } from '../support/header';

/** A removed lead cannot release the draft, so another expert takes it. */
// X (L): stays until there is a backend with a sign-in and no database.
test('a lead who has lost his access can be replaced', async ({ browser }) => {
    const [season] = Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026);
    await put('settings/show', { s: season });
    // An author with no invite: somebody who was removed.
    await put('authors/gone-uid', { n: 'Gone Lead', e: 'gone@example.com' });
    await put(`draft_state/${season}`, { o: 'gone-uid', value: { currentPick: 1, ourPicksLeft: [], remotePicks: [] } });

    const { page, uid } = await open(browser, { email: 'next@example.com' });
    await expect(page.locator('.lead-control')).toContainText('Gone Lead no longer has access', { timeout: 30_000 });
    await more(page, 'Take the lead');

    await expect(page.locator('.lead-control')).toContainText('You are leading', { timeout: 30_000 });
    await expect.poll(async () => (await doc(`draft_state/${season}`)).o).toBe(uid);
});

/** The list of invites was read before this one was written. */
// X (L): stays until there is a backend with a sign-in and no database.
test('a lead who was invited while the page was open is not called removed', async ({ browser }) => {
    const [season] = Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026);
    await put('settings/show', { s: season });
    const draft = { currentPick: 1, ourPicksLeft: [], remotePicks: [] };
    await inviteExpert('first@example.com');
    await put('authors/first-uid', { n: 'First Lead', e: 'first@example.com' });
    await put(`draft_state/${season}`, { o: 'first-uid', value: draft });
    const { page } = await open(browser, { email: 'watching@example.com' });
    const control = page.locator('.lead-control');
    await expect(control).toContainText('Following First Lead', { timeout: 30_000 });

    await inviteExpert('late@example.com');
    await put('authors/late-uid', { n: 'Late Lead', e: 'late@example.com' });
    await put(`draft_state/${season}`, { o: 'late-uid', value: draft });

    await expect(control).toContainText('Late Lead', { timeout: 30_000 });
    await page.waitForTimeout(2000);
    await expect(control).toContainText('Following Late Lead');
    await openMore(page);
    await expect(moreItem(page, 'Take the lead')).toHaveCount(0);
});
