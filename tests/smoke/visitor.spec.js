import { test, expect } from '@playwright/test';
import { TABS, gotoTab, openWarm, trackErrors } from '../fast/helpers';
import { serveSmall } from '../support/smallFolder.js';
import { exported, imported, shows, work } from '../support/files';
import { reload, settled, tab } from '../support/viewer';

test('every tab opens with its players on it, without an error', async ({ page }) => {
    const errors = trackErrors(page);
    await openWarm(page);
    const filled = { fa: '.rv-slot.filled', scouting: '.sg-row', draft: '.center-board-container .player-card', udfa: '.player-card', roster: '.rv-slot.filled' };
    for (const name of Object.keys(TABS)) {
        await gotoTab(page, name);
        await expect(page.locator(filled[name]).first(), name).toBeVisible();
    }
    expect(errors, errors.join('\n')).toEqual([]);
});

test('a board, a tag, a roster move and a draft survive a reload, and come back from a file', async ({ page, browser }) => {
    await serveSmall(page);
    await page.goto('/?view=scouting');
    await settled(page);
    const hurt = await work(page);
    await reload(page);
    await shows(page, hurt);
    const file = await exported(page, 'mine');

    const other = await (await browser.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
    await serveSmall(other);
    await other.goto('/?view=roster');
    await settled(other);
    await expect(other.locator('.roster-ir')).not.toContainText(hurt);
    await imported(other, file);
    await tab(other, 'roster');
    await shows(other, hurt);
});
