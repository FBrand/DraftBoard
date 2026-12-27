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

// X (L), a viewer's live view: stays until there is a backend with live data and no database.
test('a board first opened while the connection was down is there once it is back', async ({ browser }) => {
    test.setTimeout(240_000);
    // The roster needs one board; the others are first read in Scouting.
    const { page, traces } = await open(browser, { view: 'roster' });
    await page.waitForSelector('.rv-slot-name', { timeout: 40_000 });
    const said = pattern => expect.poll(() => traces.some(line => pattern.test(line)), { timeout: 60_000 }).toBe(true);
    await said(/\[trace\] (read|snapshot) boards\/b_consensus\S*\/entries/);

    await page.context().setOffline(true);
    await page.getByRole('button', { name: '🔎 Scouting', exact: true }).click();
    // Dan's rankings have been asked for: not got, or wrongly taken to be empty.
    await said(/Could not read boards\/b_2026_dan\/entries|boards\/b_2026_dan\/entries x0/);
    await page.context().setOffline(false);

    await pickBoard(page, 'Dan');
    const him = page.locator('.sg-row', { hasText: 'Fernando Mendoza' }).first();
    await expect(him).toBeVisible({ timeout: 30_000 });
    await expect(him, 'Dan ranked him, and the board says nobody did').not.toContainText('???', { timeout: 45_000 });
});
