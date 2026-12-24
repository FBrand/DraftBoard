import { test } from '@playwright/test';
import { expect, openWarm } from './helpers';

/** Drafting him again would overwrite when he really came into the league. */
test('draft: somebody already in the league cannot be picked, and keeps his own draft', async ({ page }) => {
    await openWarm(page, 'draft');
    const headline = page.locator('.pick-info:visible').first();
    await expect(headline).toContainText('DRAFT COMPLETE', { timeout: 30_000 });
    const record = () => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('db_players'))).find(p => p.n === 'Trey Smith'));
    const before = await record();
    expect(before.y, 'the seed has him in the 2021 draft').toBe(2021);

    await page.locator('button').filter({ hasText: /^More/ }).first().click();
    await page.locator('[role="menuitem"], .app-menu-item').filter({ hasText: /Reset Draft/ }).first().click();
    await page.getByRole('button', { name: 'Reset draft', exact: true }).click();
    await expect(headline).toContainText('#1');

    await page.getByRole('button', { name: '+ Draft Unranked Player' }).first().click();
    const form = page.locator('.modal-content');
    await form.locator('input').first().fill('Trey Smith');
    await form.locator('.up-match', { hasText: 'Trey Smith' }).first().click();
    // The roster file he came from gives no position.
    await form.getByPlaceholder('e.g. LB').fill('IOL');
    await form.getByRole('button', { name: /^Draft/ }).last().click();

    await expect(page.getByText(/entered the league in 2021/)).toBeVisible();
    await expect(headline).toContainText('#1');
    expect(await record()).toEqual(before);
});
