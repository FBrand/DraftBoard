import { put } from './emulator.mjs';
import { test, expect, open, signIn, openSeasons } from './harness';

/** Only an admin is offered to move the show, however they came to be signed in. */
const admin = 'boss@example.com';
const offer = page => page.getByRole('button', { name: /Make it the show/i });
const secondSeason = () => put('seasons/s_second', { y: 2027, t: 'open' });

// X (L): stays until there is a backend with a sign-in and no database.
test('an admin moves the show: coming back signed in, and signing in on an open page', async ({ browser }) => {
    await put(`admins/${admin}`, { addedBy: 'test-harness' });
    await secondSeason();

    const { page: back } = await open(browser, { email: admin });
    await openSeasons(back);
    await expect.soft(offer(back), 'signed in when the page loaded').toHaveCount(1, { timeout: 15_000 });

    const { page: fresh } = await open(browser);
    await signIn(fresh, admin);
    await openSeasons(fresh);
    await expect(offer(fresh), 'signed in on the open page').toHaveCount(1, { timeout: 15_000 });
});
