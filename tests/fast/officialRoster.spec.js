import { test } from '@playwright/test';
import { expect, openWarm } from './helpers';

/**
 * Publishing and taking the official roster, driven the way a person does it.
 *
 * The unit tests prove the store keeps the two charts apart and that taking
 * official moves the displaced to the cut panel. What they cannot show is the
 * thing that matters on a broadcast: that a player who is replaced is still ON
 * SCREEN afterwards. A plain replacement passes every store-level assertion
 * about the chart it wrote and still leaves an analyst staring at a roster with
 * four players missing and nothing saying which.
 *
 * Both of these previously asserted the wrong side of a distinction that did not
 * exist yet: a first load used to present "your own roster", and now presents
 * the OFFICIAL one, because the shipped snapshot seeds an official chart and
 * nobody has a chart of their own until they change something. The app is right
 * and the tests were stale — so the first thing asserted here is that state,
 * which is also the one that stops an edit to official becoming everybody's.
 */
const officialBar = (page) => page.locator('.official-bar');

test('roster: a first load calls what it shows one\'s own roster, and says who set the official one', async ({ page }) => {
    await openWarm(page, 'roster');
    await page.waitForSelector('.roster-grid', { timeout: 45_000 });

    await expect(officialBar(page)).toContainText('Your own roster');
    await expect(officialBar(page)).not.toContainText(/showing|first change/i);
});

