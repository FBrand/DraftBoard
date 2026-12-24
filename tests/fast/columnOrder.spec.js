import { test } from '@playwright/test';
import { expect, openWarm, gotoTab } from './helpers';

test('settings: the draft board\'s columns stand in the order given, and the rest follow', async ({ page }) => {
    await openWarm(page, 'draft');
    const heads = async () => (await page.locator('.center-board-container .column-header, .center-board-container .header-cell')
        .allInnerTexts()).map(t => t.trim()).filter(t => t && t !== 'RD');
    await expect.poll(async () => (await heads()).slice(0, 4), { timeout: 30_000 }).toEqual(['QB', 'RB', 'WR', 'TE']);
    const all = await heads();

    await gotoTab(page, 'scouting');
    await page.locator('.top-panel .app-menu-trigger').click();
    await page.getByRole('menuitem', { name: /Settings/i }).click();
    const field = page.locator('.settings-field', { hasText: 'Draft board columns' }).locator('input');
    await field.fill('edge, CB, QB');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('.app-settings')).toBeHidden();

    await gotoTab(page, 'draft');
    await expect.poll(async () => (await heads()).slice(0, 3)).toEqual(['EDGE', 'CB', 'QB']);
    expect((await heads()).sort()).toEqual([...all].sort());

    await page.reload();
    await expect.poll(async () => (await heads()).slice(0, 3), { timeout: 30_000 }).toEqual(['EDGE', 'CB', 'QB']);
});
