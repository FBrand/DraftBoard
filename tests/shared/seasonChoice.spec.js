import { collection } from './emulator.mjs';
import { test, expect, open, rollOver, openSeasons, reloads } from './harness';

const ME = 'chooser@example.com';

/** The database takes a write a moment longer; reads are as quick as ever. */
const slowWrites = page => page.route(/(Write|commit)/i, async (route) => {
    await new Promise(r => setTimeout(r, 1500));
    await route.continue().catch(() => {});
});

test('a slow write: the season chosen opens, and so does the one rolled over into', async ({ browser }) => {
    test.setTimeout(240_000);
    const { page, uid } = await open(browser, { email: ME });
    const record = async () => (await collection('authors'))[uid];
    const banner = page.locator('.season-banner', { hasText: 'is here to look at' });
    await rollOver(page, ME, 2031);
    // Everything of the roll over is written before anything is held back.
    await page.waitForTimeout(3000);
    await slowWrites(page);

    await openSeasons(page);
    await reloads(page, ME, () => page.locator('.season-row', { hasText: '2026' }).locator('.season-open').click());
    await expect(banner).toContainText('2026 is here to look at');

    await reloads(page, ME, () => page.getByRole('button', { name: 'Back to 2031' }).click());
    await expect(banner).toHaveCount(0);

    // The record now says which season is looked at, which a new one must change with it.
    expect((await record()).v).toBe('s_2031');
    await rollOver(page, ME, 2032);
    await expect(banner).toHaveCount(0);
    await expect.poll(async () => (await record()).v).toBe('s_2032');
});
