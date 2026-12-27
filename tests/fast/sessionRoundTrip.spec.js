import { readFileSync } from 'node:fs';
import { test } from '@playwright/test';
import { expect, openWarm, slotNames, dragTo, gotoTab } from './helpers';
import { inStore } from '../support/kept';

/**
 * A session file is somebody's whole offseason. What the app writes it has to
 * take back, and a damaged one must cost nothing.
 */
const menu = page => page.locator('.view-tabbar-actions .app-menu-trigger').click();
const bring = async (page, name, text) => {
    await menu(page);
    await page.locator('.app-menu-list input[type="file"]').first()
        .setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text) });
    await page.locator('.modal-overlay button, [role="dialog"] button').filter({ hasText: /Restore|Replace|Import/i }).last().click();
};
const stored = page => inStore(page, () => Object.fromEntries(Object.keys(localStorage)
    .filter(k => k.startsWith('db_')).map(k => [k, localStorage.getItem(k)])));

// Until the new backup format is in.
test.fixme('a session file brings everything back, and a damaged one changes nothing', async ({ page, isMobile }) => {
    test.skip(isMobile, 'drags with a mouse, which a phone has not; touchDrag.spec covers a finger');
    await openWarm(page, 'roster');
    await page.waitForSelector('.roster-grid', { timeout: 45_000 });
    await dragTo(page, page.locator('.rv-slot-name').nth(0), page.locator('.rv-slot-name').nth(2));
    await page.waitForTimeout(600);
    const mine = await slotNames(page);

    const download = page.waitForEvent('download');
    await menu(page);
    await page.getByRole('menuitem', { name: /Export Full Session/i }).click();
    const file = readFileSync(await (await download).path(), 'utf8');

    // Something else since.
    await dragTo(page, page.locator('.rv-slot-name').nth(1), page.locator('.rv-slot-name').nth(3));
    await page.waitForTimeout(600);
    expect(await slotNames(page)).not.toEqual(mine);

    // One record of one collection is not a record.
    const broken = JSON.parse(file);
    const players = JSON.parse(broken.data.db_players);
    players[Object.keys(players)[0]] = 'nobody';
    broken.data.db_players = JSON.stringify(players);
    const before = await stored(page);
    await bring(page, 'damaged.json', JSON.stringify(broken));
    await expect(page.getByText(/Nothing was changed/i)).toBeVisible({ timeout: 15_000 });
    expect(await stored(page)).toEqual(before);

    await page.evaluate(() => { window.__sameLoad = true; });
    await bring(page, 'session.json', file);
    await expect.poll(() => page.evaluate(() => !window.__sameLoad).catch(() => false), { timeout: 45_000 }).toBe(true);
    await page.waitForSelector('.view-tabbar', { timeout: 45_000 });
    await gotoTab(page, 'roster');
    await page.waitForSelector('.roster-grid', { timeout: 45_000 });
    await expect.poll(() => slotNames(page), { timeout: 20_000 }).toEqual(mine);
    const kept = JSON.parse(file).data;
    const after = await stored(page);
    expect(Object.keys(after).sort()).toEqual(Object.keys(kept).filter(k => k.startsWith('db_')).sort());
    expect(after.db_players).toBe(kept.db_players);
});
