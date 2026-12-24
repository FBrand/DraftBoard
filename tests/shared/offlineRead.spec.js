import { test, expect } from './harness';

/**
 * A read made with the connection down is not an answer. Firestore does not
 * fail it: getDocs returns what is cached, which on a first visit is nothing.
 * Taken for an answer, the whole app is empty and says so with a straight face.
 */
test('a page that started without a connection fills in, or says so, once it is back', async ({ browser }) => {
    test.setTimeout(240_000);
    const page = await (await browser.newContext()).newPage();
    await page.route(/127\.0\.0\.1:8081/, route => route.abort());
    await page.goto('/?view=roster', { waitUntil: 'commit' });
    await page.waitForSelector('.view-tabbar', { timeout: 60_000 });
    // Firestore gives up waiting after ten seconds.
    await page.waitForTimeout(14_000);
    await page.unroute(/127\.0\.0\.1:8081/);

    const filled = async () => await page.locator('.rv-slot-name').count() > 0;
    const told = async () => await page.getByText(/could not (read|load|reach)|no connection|offline/i).count() > 0;
    await expect.poll(async () => await filled() || await told(), {
        timeout: 40_000, message: 'an empty roster, and nothing to say it was never read',
    }).toBe(true);
});
