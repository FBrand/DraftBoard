import { test, expect } from '@playwright/test';
import { openWarm } from './helpers';
import {
    addPlayers, expectRound, expectTagged, draft, place, reload, renamesOnlyOwn, rollOver, row,
    seasonRows, tab, tag,
} from '../support/viewer';

// The user: "No login backend -> everyone is treated as a viewer and can do
// everything a viewer can do. No further restrictions!" The local build.
test.skip(({ viewport }) => viewport.width < 1000, 'the board and its card need the desktop layout');

test('a visitor starts a season: free agency holds the roster, the board takes work, it survives a reload', async ({ page }) => {
    await openWarm(page, 'roster');
    const year = await rollOver(page);
    expect((await seasonRows(page)).find(r => r.startsWith(String(year)))).toMatch(/yours/i);
    await tab(page, 'fa');
    await expect(page.locator('.rv-slot.filled', { hasText: 'Patrick Mahomes' })).toBeVisible();
    await tab(page, 'roster');
    await expect(page.locator('.rv-slot.filled')).toHaveCount(0);

    await tab(page, 'scouting');
    await addPlayers(page, ['Viewer Alpha', 'Viewer Beta', 'Viewer Gamma']);
    await tag(page, 'Viewer Alpha');
    await place(page, 'Viewer Beta', 2);
    await tab(page, 'draft');
    await expect(page.locator('.pick-section'), '"treated as a viewer": "Draft on your own" is not needed in a season only theirs').toContainText('#1');
    await tab(page, 'scouting');
    await place(page, 'Viewer Gamma', 3);
    await tab(page, 'draft');
    await draft(page, 'Viewer Gamma');
    await expect(page.locator('.pick-section')).toContainText('#2');

    await reload(page);
    await expect(page.locator('.pick-section')).toContainText('#2');
    await tab(page, 'scouting');
    await expectTagged(page, 'Viewer Alpha');
    await expectRound(page, 'Viewer Beta', 2);
    await expect(row(page, 'Viewer Alpha')).toBeVisible();
});

test('a visitor renames their own board and no published one', async ({ page }) => {
    await openWarm(page, 'scouting');
    await renamesOnlyOwn(page);
});
