import { collection, patch } from './emulator.mjs';
import { test, expect, signIn } from './harness';
import { boardOption } from '../support/header';

/** What only a signed-in page shows. What reaches the database: tests/rules/appWrites.test.js. */
test.describe('the shared backend', () => {
    /**
     * Signing in is enough. Nobody reloads a page mid-broadcast.
     *
     * The app boots its React tree outside the auth chain, so the first reads
     * happen before the session is known. If nothing re-reads when the
     * session arrives, an expert who signs in is still looking at a viewer's
     * app — his own board missing from the switcher — until he thinks to
     * refresh.
     */
    // X (L): stays until there is a backend with a sign-in and no database.
    test('an expert who signs in sees his board without reloading', async ({ page }) => {
        // Only experts may see it, for this test: the shipped board is public.
        const [danId] = Object.entries(await collection('boards')).find(([, b]) => b.g === 'dan');
        await patch(`boards/${danId}`, { v: 'expert' });
        await page.goto('/', { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('.view-tabbar', { timeout: 60_000 });
        await page.getByRole('button', { name: /Scouting/i }).click();
        await expect(boardOption(page, 'Consensus')).toHaveCount(1, { timeout: 30_000 });
        await expect(boardOption(page, 'Dan')).toHaveCount(0);

        await signIn(page, 'noreload@example.com');

        // No reload. The app has to notice on its own.
        await expect(boardOption(page, 'Dan')).toHaveCount(1, { timeout: 30_000 });
    });
});
