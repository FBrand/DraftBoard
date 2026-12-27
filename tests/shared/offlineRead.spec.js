import { test, expect, open } from './harness';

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
