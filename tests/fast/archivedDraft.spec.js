import { test } from '@playwright/test';
import { expect, openWarm, gotoTab } from './helpers';
import { draftAlone, ownPicks } from '../support/ownDraft';
import { inStore } from '../support/kept';

/**
 * A finished draft is a record. Once you work in the next season it is there to
 * look at, and nothing on the screen may take a pick off it.
 */
const picks = page => inStore(page, () => Object.values(JSON.parse(localStorage.getItem('db_players')))
    .filter(p => p.y === 2026 && (p.k != null || p.u === true)).length);

test('last season\'s draft cannot be undone, added to or reset from the next one', async ({ page }) => {
    await openWarm(page, 'draft');
    const settle = async () => {
        await page.waitForLoadState('load');
        await page.waitForSelector('.view-tabbar', { timeout: 45_000 });
    };
    const openSeasons = async () => {
        await page.locator('.view-tabbar-actions .app-menu-trigger').click();
        await page.getByRole('menuitem', { name: /Seasons/i }).click();
        await page.waitForSelector('.season-modal', { timeout: 10_000 });
    };
    const before = await picks(page);
    expect(before).toBeGreaterThan(20);

    await openSeasons();
    await page.locator('#season-year').fill('2027');
    await page.getByRole('button', { name: /Roll over/i }).click();
    await settle();
    await openSeasons();
    await page.locator('.season-open').filter({ hasText: '2026' }).click();
    await settle();
    await expect(page.locator('.season-banner')).toContainText('2026');
    await gotoTab(page, 'draft');
    await expect(page.locator('.pick-info:visible').first()).toContainText('DRAFT COMPLETE', { timeout: 30_000 });

    const undo = page.getByRole('button', { name: /^Undo/ }).first();
    if (await undo.isVisible() && await undo.isEnabled()) await undo.click();
    await page.waitForTimeout(800);
    expect.soft(await picks(page), 'Undo took a pick off the finished draft').toBe(before);

    await page.locator('button').filter({ hasText: /^More/ }).first().click();
    const reset = page.locator('[role="menuitem"], .app-menu-item').filter({ hasText: /Reset Draft/ });
    if (await reset.count() && await reset.first().isEnabled()) {
        await reset.first().click();
        const confirm = page.getByRole('button', { name: 'Reset draft', exact: true });
        if (await confirm.count()) await confirm.click();
    }
    await page.waitForTimeout(1200);
    expect(await picks(page), 'Reset cleared the finished draft').toBe(before);

    // Rolling back makes it the season you work in again (SPEC §5).
    await openSeasons();
    await page.getByRole('button', { name: 'Roll back to 2026' }).click();
    await page.getByRole('button', { name: 'Leave 2027' }).click();
    await settle();
    await gotoTab(page, 'draft');
    await draftAlone(page);
    const own = (await ownPicks(page)).length;
    await page.locator('.undo-pill:visible').first().click();
    await expect.poll(async () => (await ownPicks(page)).length).toBe(own - 1);
});
