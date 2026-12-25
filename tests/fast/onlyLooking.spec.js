import { test } from '@playwright/test';
import { expect, openCold, gotoTab, TABS } from './helpers';

/** The first start copies the shipped data in. After that, looking around stores nothing. */
test('looking at every stage writes no data', async ({ page }) => {
    await page.addInitScript(() => {
        window.wrote = [];
        for (const name of ['setItem', 'removeItem']) {
            const real = Storage.prototype[name];
            Storage.prototype[name] = function (key, ...rest) {
                if (this === localStorage && /^(db_|own_draft_)/.test(key)
                    && !(name === 'setItem' && this.getItem(key) === String(rest[0]))) window.wrote.push(`${name} ${key}`);
                return real.call(this, key, ...rest);
            };
        }
    });
    await openCold(page, 'roster');
    await page.waitForSelector('.rv-slot-name', { timeout: 45_000 });
    await page.waitForTimeout(1500);
    await page.evaluate(() => { window.wrote = []; });

    for (const tab of Object.keys(TABS)) { await gotoTab(page, tab); await page.waitForTimeout(700); }
    expect(await page.evaluate(() => window.wrote), 'while walking the stages').toEqual([]);

    // And coming back later.
    await page.reload();
    for (const tab of Object.keys(TABS)) { await gotoTab(page, tab); await page.waitForTimeout(700); }
    expect(await page.evaluate(() => window.wrote), 'on a second visit').toEqual([]);
});
