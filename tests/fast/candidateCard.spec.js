import { test } from '@playwright/test';
import { expect, openWarm } from './helpers';

/** Checking who is meant must not cost what was typed. */
test('a candidate card opens over the form and closing it leaves the form', async ({ page }) => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await openWarm(page, 'fa');
    await page.locator('button').filter({ hasText: /Add Candidate/i }).first().click();
    const form = page.locator('.modal-content').filter({ hasText: 'Add Candidate' });
    await form.getByLabel('Player Name').fill('Fernando Mendoza');
    const open = () => form.locator('.review-candidate').first().getByRole('button', { name: 'Card' }).click();
    const card = page.locator('.scouting-modal-box');

    await open();
    await expect(card).toContainText('Fernando Mendoza');
    await page.keyboard.press('Escape');
    await expect(card).toBeHidden();

    await open();
    await card.locator('.close-btn').click();
    await expect(card).toBeHidden();
    await expect(form.getByLabel('Player Name')).toHaveValue('Fernando Mendoza');
    expect(errors).toEqual([]);
});
