import { test, expect, open } from './harness';
import { pickBoard } from '../support/header';

for (const email of ['calm@example.com']) {
    // X (L): stays until there is a backend with a sign-in and no database.
    test(`an ordinary visit raises no alarm, for an expert`, async ({ browser }) => {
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
