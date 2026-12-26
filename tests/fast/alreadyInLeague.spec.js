import { test } from '@playwright/test';
import { expect, openWarm } from './helpers';
import { draftAlone } from '../support/ownDraft';
import { inStore } from '../support/kept';

/** Drafting him again would overwrite when he really came into the league. */
test('draft: somebody long in the league is not offered, and a namesake leaves his draft alone', async ({ page }) => {
    await openWarm(page, 'draft');
    await draftAlone(page);
    const headline = page.locator('.pick-info:visible').first();
    await expect(headline).toContainText('DRAFT COMPLETE', { timeout: 30_000 });
    const veterans = () => inStore(page, () => Object.entries(JSON.parse(localStorage.getItem('db_players')))
        .filter(([, p]) => p.n === 'Trey Smith'));
    const before = await veterans();
    expect(before.map(([, p]) => p.y), 'the seed has him in the 2021 draft').toEqual([2021]);

    await page.locator('button').filter({ hasText: /^More/ }).first().click();
    await page.locator('[role="menuitem"], .app-menu-item').filter({ hasText: /Reset Draft/ }).first().click();
    await page.getByRole('button', { name: 'Reset draft', exact: true }).click();
    await expect(headline).toContainText('#1');

    await page.getByRole('button', { name: '+ Draft Unranked Player' }).first().click();
    const form = page.locator('.modal-content');
    await form.locator('input').first().fill('Trey Smith');
    await expect(form.locator('.up-match', { hasText: 'Trey Smith' })).toHaveCount(0);
    await form.getByPlaceholder('e.g. LB').fill('IOL');
    await form.getByRole('option', { name: 'New player' }).click();
    await form.getByRole('button', { name: /^Draft/ }).last().click();

    await expect(headline).toContainText('#2');
    await expect.poll(async () => (await veterans()).length).toBe(2);
    expect((await veterans()).find(([id]) => id === before[0][0])).toEqual(before[0]);
});
