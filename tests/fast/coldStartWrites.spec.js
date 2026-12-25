import { test } from '@playwright/test';
import { expect, openCold } from './helpers';

/** A first load stores the seed and nothing else: the app writes no defaults of its own. */
test('a cold start writes each seeded collection once', async ({ page }) => {
    await page.addInitScript(() => {
        window.__writes = [];
        const set = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
            if (this === localStorage && key.startsWith('db_')) window.__writes.push(key);
            return set.call(this, key, value);
        };
    });
    await openCold(page);
    await page.waitForSelector('.center-board-container .player-card', { state: 'attached', timeout: 45_000 });
    // Late writes are the point, so give one the time to happen.
    await page.waitForTimeout(3_000);

    const writes = await page.evaluate(() => window.__writes);
    expect(writes).toContain('db_players');
    expect(writes.filter((key, i) => writes.indexOf(key) !== i)).toEqual([]);
});
