import { test, expect } from '@playwright/test';
import { openWarm, gotoTab } from './helpers';
import { inStore } from '../support/kept';

test('loading the app and walking its stages creates no player record', async ({ page }) => {
    await page.addInitScript(() => {
        const set = Storage.prototype.setItem;
        window.writtenPlayers = [];
        Storage.prototype.setItem = function (key, value) {
            if (key === 'db_players') window.writtenPlayers.push(Object.keys(JSON.parse(value)).length);
            return set.call(this, key, value);
        };
    });
    await openWarm(page, 'scouting');
    await page.waitForSelector('.sg-row', { timeout: 30_000 });
    const count = () => inStore(page, () => Object.keys(JSON.parse(localStorage.getItem('db_players'))).length);
    const before = await count();

    for (const tab of ['draft', 'udfa', 'roster', 'fa', 'scouting']) {
        await gotoTab(page, tab);
        await page.waitForTimeout(400);
    }
    await page.reload();
    await page.waitForSelector('.view-tabbar', { timeout: 45_000 });
    await page.waitForTimeout(1500);

    expect(await count()).toBe(before);
    const written = await page.evaluate(() => window.writtenPlayers);
    expect(written.every(n => n === before), `player counts written: ${written}`).toBe(true);
});
