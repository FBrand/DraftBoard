import { test, expect, open } from './harness';
import { pickBoard } from '../support/header';

/**
 * A read made with the connection down is not an answer. Firestore does not
 * fail it: getDocs returns what is cached, which on a first visit is nothing.
 * Taken for an answer, the whole app is empty and says so with a straight face.
 */
test('a page that started without a connection fills in, or says so, once it is back', async ({ browser }) => {
    test.setTimeout(240_000);
    const page = await (await browser.newContext()).newPage();
    // Kept as they appear: they are gone again before anything here looks.
    await page.addInitScript(() => {
        window.said = new Set();
        setInterval(() => { const said = document.querySelector('.app-toast')?.innerText; if (said) window.said.add(said); }, 200);
    });
    await page.route(/127\.0\.0\.1:8081/, route => route.abort());
    await page.goto('/?view=roster', { waitUntil: 'commit' });
    await page.waitForSelector('.view-tabbar', { timeout: 60_000 });
    // Firestore gives up waiting after ten seconds.
    await page.waitForTimeout(14_000);
    await page.unroute(/127\.0\.0\.1:8081/);

    // Long enough for a message that only passes through to be gone again:
    // somebody who looked away must not find an empty app that says nothing.
    await page.waitForTimeout(25_000);
    const said = (await page.evaluate(() => [...window.said])).join(' | ');
    expect.soft(said, 'nobody moved the show, it had not been read').not.toContain('The show moved');
    const filled = async () => await page.locator('.rv-slot-name').count() > 0;
    const told = async () => await page.getByText(/could not (read|load|reach)|no connection|offline/i).count() > 0;
    await expect.poll(async () => await filled() || await told(), {
        timeout: 10_000, message: 'an empty roster, and nothing to say it was never read',
    }).toBe(true);
});

for (const email of [null, 'calm@example.com']) {
    test(`an ordinary visit raises no alarm, for ${email ? 'an expert' : 'a viewer'}`, async ({ browser }) => {
        const { page } = await open(browser, { email });
        // Kept, because a toast that came and went is still an alarm.
        await page.evaluate(() => {
            window.alarms = [];
            const look = () => { const t = document.body.innerText.match(/Could not [^\n]{0,80}/); if (t && !window.alarms.includes(t[0])) window.alarms.push(t[0]); };
            look();
            new MutationObserver(look).observe(document.body, { childList: true, subtree: true, characterData: true });
        });
        for (const tab of ['💰 Free Agency', '🔎 Scouting', '🪧 UDFA', '🏈 Roster', '📋 Draft Board']) {
            await page.getByRole('button', { name: tab, exact: true }).click();
            await page.waitForTimeout(2000);
        }
        expect(await page.evaluate(() => window.alarms)).toEqual([]);
    });
}

test('a board first opened while the connection was down is there once it is back', async ({ browser }) => {
    test.setTimeout(240_000);
    // The roster needs one board; the others are first read in Scouting.
    const { page } = await open(browser, { view: 'roster' });
    await page.waitForSelector('.rv-slot-name', { timeout: 40_000 });
    await page.waitForTimeout(3000);

    await page.context().setOffline(true);
    await page.getByRole('button', { name: '🔎 Scouting', exact: true }).click();
    await page.waitForTimeout(15_000);
    await page.context().setOffline(false);
    await page.waitForTimeout(15_000);

    await pickBoard(page, 'Dan');
    const him = page.locator('.sg-row', { hasText: 'Fernando Mendoza' }).first();
    await expect(him).toBeVisible({ timeout: 30_000 });
    await expect(him, 'Dan ranked him, and the board says nobody did').not.toContainText('???', { timeout: 20_000 });
});
