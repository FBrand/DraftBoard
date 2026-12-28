import { collection } from './emulator.mjs';
import { test, expect, open, loaded, rollOver, openSeasons, reloads } from './harness';

/**
 * The Seasons dialog for the second expert, once somebody else started a year.
 * What happens to the season and its boards: tests/unit/seasonModel.test.js.
 */
// X (L): stays until there is a backend with a sign-in and no database.
test('a year another expert started is read-only until you work in it', async ({ browser }) => {
    test.setTimeout(240_000);
    const [DAN, RYAN] = ['dan-two@example.com', 'ryan-two@example.com'];
    const [dan, ryan] = await Promise.all([open(browser, { email: DAN }), open(browser, { email: RYAN })]);
    await rollOver(dan.page, DAN, 2031);

    await ryan.page.reload();
    await loaded(ryan.page, RYAN);
    await openSeasons(ryan.page);
    await expect(ryan.page.locator('.season-row', { hasText: '2031' })).toContainText('read-only');
    await reloads(ryan.page, RYAN, () => ryan.page.getByRole('button', { name: 'Work in 2031' }).click());
    await expect.poll(async () => (await collection('authors'))[ryan.uid].w, { timeout: 30_000 }).toBe('s_2031');
});
